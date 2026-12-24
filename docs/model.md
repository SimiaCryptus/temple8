# Temple8 — Domain Model & Algorithm Specification

This document specifies the non-code, non-UX domain model, five-stage execution pipeline, statistical schema profiler, portable template IR (`t8ir`), and static validation algorithms of Temple8.

---

## 1. Five-Stage Pipeline

Temple8 models every report or data transformation as a deterministic, inspectable five-stage pipeline:

```mermaid
flowchart LR
    In["1. Data Ingestion\n(CSV, JSON, NDJSON, YAML,\nHTML table, TOML, SQLite)"]
    Schema["2. Schema Inference\n(Draft 2020-12 + x-temple8\nstatistical profile)"]
    IR["3. Template IR (t8ir)\n(Parse, Validate, Transpile,\nSynthesize)"]
    Exec["4. Execution Engine\n(MiniJinja, Handlebars,\nt8ir / Transform DSL)"]
    Out["5. Output Finalization\n(Markdown2, HTML, Text,\nJSON, YAML, CSV, NDJSON, TOML)"]

    In --> Schema --> IR --> Exec --> Out
```

1. **Ingestion**: Normalizes heterogeneous text or tabular inputs into named `Dataset` records inside a `DataContext`.
2. **Schema Inference**: Traverses each `Dataset` in a single pass to produce a JSON Schema Draft 2020-12 tree annotated with `x-temple8` statistical profiles and a compact Markdown `SchemaReport`.
3. **Portable IR (`t8ir`)**: Parses supported template dialects (`jinja`, `handlebars`, `liquid`, `mustache`, `transform`) into an explicit AST (`TemplateIr`), performs static lexical-scope and schema-path validation, and transpiles between document dialects with a lossless Portability Report.
4. **Execution**: Evaluates templates or `.t8x` transforms against the bound `DataContext` using a shared 42-filter portable standard library.
5. **Output Finalization**: Validates and serializes results into document formats (`markdown2`, `html`, `text`) or structured data formats (`json`, `ndjson`, `yaml`, `csv`, `toml`).

---

## 2. Data Context & Binding Semantics

A `DataContext` contains an ordered list of named `Dataset` entries (`{ name, format, source_label?, row_count?, value, warnings }`) and an optional `title`.

### Identifier Sanitization

Arbitrary filenames or labels are deterministically normalized to template-safe ASCII identifiers:
- Strip directory prefixes and file extensions (e.g., `/tmp/Q4 Sales-2026.csv` → `q4_sales_2026`).
- Lowercase ASCII alphanumeric characters and collapse non-alphanumeric runs to `_`.
- Prefix leading digits with `_` (e.g., `123data.json` → `_123data`).
- Fallback to `dataset` if empty.

### Root Binding Object

At evaluation time, `DataContext` constructs a deterministic root JSON object:
- Each dataset is bound at `<dataset.name>`.
- **Single-source convenience aliases**: When `datasets.len() == 1`, `data` is bound to the sole dataset's value, and if that value is a JSON array, `rows` is also bound to it (unless a dataset is already named `data` or `rows`).
- **`_meta` metadata object**: Always bound with:
  - `_meta.title` (string)
  - `_meta.dialect` (string)
  - `_meta.generated_at` (ISO-8601 UTC timestamp injected by the host for determinism)
  - `_meta.sources` (array of `{ name, format, row_count? }`)

---

## 3. Schema Inference & Statistical Profiling

Schema inference walks every `Dataset.value` recursively in `O(N)` time (where `N` is total JSON nodes):

- **Type Lattice**: Tracks observed JSON types (`null`, `boolean`, `integer`, `number`, `string`, `array`, `object`). Mixed `integer` + `number` widens to `number`; nullable fields record `null_count > 0`.
- **Uniform Table Detection (`is_uniform_table`)**: An array of objects where rows share consistent keys is flagged as tabular, enabling automatic Markdown table, Vega-Lite chart, and CSV/NDJSON synthesis.
- **Numeric Statistics**: Online single-pass tracking of `min`, `max`, `sum`, `mean`, and non-null count.
- **Categorical Profiling**: Bounded frequency map tracking `distinct_count` and `top_values` (most frequent values with counts).
- **Semantic Format Sniffing**: Pattern matchers classify string columns as `iso-date`, `iso-datetime`, `email`, `url`, `uuid`, `currency`, or `percentage`.
- **Compact Schema Report**: Emits a token-efficient Markdown summary (bounded nesting depth, optional sample rows) suitable for both human inspection and LLM system prompts.

---

## 4. Portable Template IR (`t8ir`) & Static Validation

### IR Node Model

`t8ir` represents document templates as a structured tree of nodes with 1-based line/column and 0-based byte spans:
- `Text` — literal text segment
- `Print` — expression evaluation with optional filter pipe chain
- `If` — conditional branches (`if` / `else if` / `else`)
- `For` — iteration (`item`, optional `index`, iterable expression, body, optional empty fallback)
- `Let` — lexical variable binding
- `Comment` — non-emitting comment
- `Raw` — unparsed literal passthrough
- `Opaque` — preserved Markdown2 `<<<TOKEN ... TOKEN` block

### Static Schema & Lexical Validation

Before execution, the static validator walks the IR while maintaining a **lexical scope stack**:
1. **Root & Path Resolution**: Checks every identifier and dotted property path (`sales.revenue`, `row.region`) against the active lexical scopes (loop variables, `let` bindings, `_meta`) and the inferred `SchemaReport`.
2. **Fuzzy Typo Suggestions**: When an unknown property or root binding is referenced, computes Levenshtein edit distance against known sibling keys and attaches a `suggestion` (e.g., `Did you mean "revenue"?`).
3. **Filter Arity & Type Checking**: Verifies every filter name against the 42-filter portable registry and warns when numeric filters (`round`, `currency`, `percent`) are applied to non-numeric schema fields, or collection filters (`sum`, `sort_by`, `group_by`) are applied to scalars.
4. **Portability Diagnostics**: When transpiling from dialect $A \to B$ (e.g., Jinja2 to Mustache), any feature not natively representable in $B$ (such as complex filter chains or `{% set %}` in Mustache) emits a structured `T8-PORT-*` diagnostic rather than failing silently.

---

## 5. Transform DSL (`.t8x`) Evaluation Semantics

Unlike text template engines that interpolate strings (and risk broken JSON/YAML/CSV escaping), the **Transform DSL (`transform` / `.t8x`)** evaluates directly to a typed JSON `Value` AST:

- **Pure & Side-Effect-Free**: Expressions cannot perform I/O, mutate external state, or loop unboundedly.
- **Expression-Oriented**: A `.t8x` program consists of zero or more `let name = expr;` bindings followed by a single result expression (object literal, array literal, list comprehension, conditional, or pipe expression).
- **Direct Serialization**: The resulting `Value` is serialized directly by `serde_json`, `serde-saphyr` (YAML), `csv`, `toml`, or line-delimited JSON (`ndjson`), guaranteeing syntactically valid output.

---

## 6. Determinism & Non-Goals

- **Determinism**: Given identical `DataContext`, template/script, options, and injected `generated_at` timestamp, WASM and native CLI execution produce byte-identical output.
- **Non-Goals**: Temple8 is not a general-purpose Turing-complete scripting runtime, does not execute arbitrary shell commands or network fetches during rendering, and does not mutate SQLite databases (SQLite connections are strictly read-only).
