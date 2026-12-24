# Temple8 — Agent & Human Onboarding

> **Machine-Readable Summary:** Temple8 is a local-first, single-binary Rust CLI + WebAssembly PWA for turning structured data (`JSON`, `NDJSON`, `YAML`, `CSV`, `TSV`, `HTML <table>`, `TOML`, read-only `SQLite`) into deterministic **Markdown2**, **HTML**, **Plain Text**, or **structured data** (`JSON`, `NDJSON`, `YAML`, `CSV`, `TOML`) using a portable template IR (`t8ir`) across **Jinja2/MiniJinja**, **Handlebars**, **Liquid**, **Mustache**, and the typed **Data Transformation DSL (`transform` / `.t8x`)**.

- **Web Studio (Offline WASM PWA):** <https://temple8.cognotik.com/>
- **Install Script (curl-able):** `curl -fsSL https://temple8.cognotik.com/install.sh | sh`
- **Raw Markdown Docs (for AI Agents):**
  - Onboarding: `https://temple8.cognotik.com/onboarding.md` ([HTML](./onboarding.html))
  - CLI & HTTP/SSE API: `https://temple8.cognotik.com/cli.md` ([HTML](./cli.html))
  - Formats, Dialects & 42 Portable Filters: `https://temple8.cognotik.com/format.md` ([HTML](./format.html))
  - Domain Model & Algorithm: `https://temple8.cognotik.com/model.md` ([HTML](./model.html))
  - Architecture: `https://temple8.cognotik.com/architecture.md` ([HTML](./architecture.html))
  - Security & Privacy: `https://temple8.cognotik.com/security.md` ([HTML](./security.html))

---

## 1. Install the Native CLI (Once)

```sh
curl -fsSL https://temple8.cognotik.com/install.sh | sh
temple8 --version
```

If you are inside a local checkout of the `Temple8` repository, `./install.sh` automatically detects `Cargo.toml`, builds `temple8.wasm` + `dist-server/`, compiles the single-binary `temple8` CLI with the embedded Web UI, and installs it to `${XDG_BIN_HOME:-$HOME/.local/bin}/temple8`.

---

## 2. The Canonical 4-Step Agent Workflow

When automating report generation or data transformation with Temple8, always follow this deterministic loop:

### Step 1: Infer the Schema First (Never Guess Field Names)

```sh
# Compact Markdown Schema Report (optimized for LLM context windows)
temple8 infer sales.csv --format report-md

# Or machine-readable JSON Schema Draft 2020-12 with x-temple8 stats
temple8 infer sales.csv --format json-schema
temple8 infer sales=sales.csv targets=targets.yaml --format full-json
```

**Data Binding Rules:**
- Every input file is bound to its sanitized filename stem (e.g., `Q4 Sales.csv` → `q4_sales`), or an explicit `name=path` override (e.g., `sales=data/q4.csv`).
- In **single-source mode**, Temple8 automatically adds `data` (the root value) and `rows` (if the root value is an array) as convenience aliases.
- `_meta` is always bound with `_meta.title`, `_meta.dialect`, `_meta.generated_at`, and `_meta.sources`.

### Step 2: Synthesize a Starter Template or Transform Script Offline

```sh
# Document report starter (Jinja2 -> Markdown2)
temple8 synthesize --data sales.csv --dialect jinja --output-format markdown2 --out report.j2

# Structured ETL script starter (Transform DSL .t8x -> YAML/JSON/CSV)
temple8 synthesize --data sales.csv --dialect transform --output-format yaml --out rollup.t8x
```

### Step 3: Validate Statically Against the Inferred Schema

```sh
temple8 validate report.j2 --dialect jinja --data sales.csv
```

- Prints structured JSON diagnostics (`[{ code, severity, message, span, suggestion }]`) to `stdout`.
- Exits `0` if zero `error`-severity diagnostics exist; exits `1` on any schema or syntax error.
- Catches undefined root bindings, typos in object properties (with edit-distance suggestions), unknown filter names, and numeric filters applied to non-numeric fields.

### Step 4: Render or Transform with `--strict`

```sh
# Render a Markdown2 / HTML / Text report
temple8 render --template report.j2 --dialect jinja --data sales.csv --output-format markdown2 --strict --out report.md

# Transform data into JSON, YAML, CSV, NDJSON, or TOML via .t8x
temple8 transform --script rollup.t8x --data sales.csv --output-format yaml --strict --out rollup.yaml
```

With `--strict`, Temple8 runs static schema validation before rendering and aborts with non-zero exit if any `error` diagnostic is found.

---

## 3. Quick Reference: Dialects & Output Formats

### Supported Dialects (`--dialect`)

| Dialect | Aliases | Extension | Best For |
| :--- | :--- | :--- | :--- |
| `jinja` | `jinja2`, `minijinja`, `j2`, `tera` | `.j2` | Full-featured reports with pipes, `{% set %}`, `{% for %}`, `{% if %}` |
| `handlebars` | `hbs` | `.hbs` | Logic-light templates (`{{#each}}`, `{{#if}}`, helper calls) |
| `liquid` | — | `.liquid` | Shopify/Jekyll-style `{{ x \| filter }}` and `{% for %}` templates |
| `mustache` | — | `.mustache` | Logicless `{{#section}}` templates |
| `transform` | `t8x`, `dsl`, `data` | `.t8x` | Typed JSON/YAML/CSV/NDJSON/TOML data transformations (no text escaping bugs) |

Switch between document dialects at any time via `t8ir`:

```sh
temple8 convert report.j2 --from jinja --to handlebars --out report.hbs
```

### Supported Output Formats (`--output-format`)

| Category | Formats | Notes |
| :--- | :--- | :--- |
| **Document** | `markdown2` (`md2`, `md`), `html`, `text` (`txt`) | `markdown2` validates `<<<TOKEN` opaque blocks; `html` supports `--standalone-html`. |
| **Data** | `json`, `ndjson` (`jsonl`), `yaml` (`yml`), `csv`, `toml` | Best paired with `--dialect transform` (`.t8x`). `csv`/`ndjson` expect a flat array of objects. |

---

## 4. Data Transformation DSL (`.t8x`) Cheat Sheet

Use `.t8x` whenever the output is structured data (`json`, `yaml`, `csv`, `ndjson`, `toml`):

```text
// Comments use // or /* ... */
let total = sales | sum("revenue");
let by_region = sales | group_by("region");

{
  title: _meta.title,
  total_revenue: total | round(2),
  regions: [
    for g in by_region => {
      region: g.key,
      deals: g.count,
      revenue: g.items | sum("revenue") | round(2),
      top_rep: (g.items | sort_by("revenue") | reverse | first).rep ?? "n/a"
    }
  ]
}
```

For `csv` or `ndjson`, return a flat list comprehension:

```text
[
  for row in sales | where("revenue", ">=", 1000) | sort_by("revenue") | reverse => {
    region: row.region,
    rep: row.rep,
    revenue: row.revenue,
    formatted: row.revenue | currency("$")
  }
]
```

---

## 5. Local Studio Server & Optional AI Co-Author

Launch the embedded Web UI and local HTTP/SSE API on `http://127.0.0.1:7890`:

```sh
temple8 serve --port 7890
```

When running locally, the standalone PWA on `localhost` automatically pairs with `http://127.0.0.1:7890/api/health`, unlocking:
- Read-only **SQLite** queries (`POST /api/ingest/sqlite`).
- Multi-provider **`genai` agentic co-authoring** (`POST /api/agent/stream` or `temple8 agent ...`), automatically discovering configured keys (`GEMINI_API_KEY`, `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GROQ_API_KEY`, `DEEPSEEK_API_KEY`, `XAI_API_KEY`, `OLLAMA_HOST`).
- Privacy toggle (`--schema-only` / `schema_only: true`) to send only schema structure & aggregate stats to the LLM without raw data rows.

---

## 6. Next Reading

- **[CLI & HTTP/SSE API Reference](./cli.md)** — Every subcommand, flag, exit code, and HTTP/SSE endpoint.
- **[Formats, Dialects & Portable Filters](./format.md)** — Complete EBNF for `.t8x`, all 42 portable filters, and `.t8proj.json` schema.
- **[Model & Algorithm Specification](./model.md)** — Five-stage pipeline, schema profiler, and `t8ir` portability semantics.
- **[Security & Privacy](./security.md)** — Local-first WASM guarantees, SQLite read-only mode, and `--schema-only` LLM boundaries.
