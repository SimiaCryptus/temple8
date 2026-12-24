# Temple8 — CLI & HTTP/SSE API Reference

This document is the complete reference for the single-binary `temple8` CLI (`crates/temple8-cli`) and its embedded local HTTP/SSE studio server (`temple8 serve`).

---

## 1. Conventions & Exit Codes

- **`stdout`**: Machine-readable command output (rendered report, transformed data, JSON diagnostics, schema report). Written to `--out <path>` when specified.
- **`stderr`**: Human-readable progress messages, diagnostic notices, and `tracing` logs (controlled via `RUST_LOG`, e.g. `RUST_LOG=debug`).
- **Multi-Source Data Binding**: Every command accepting data files supports repeated `--data <spec>` (or positional `data` for `infer`), where `<spec>` is either:
  - `path/to/sales.csv` → bound to sanitized filename stem `sales`
  - `custom_name=path/to/sales.csv` → bound explicitly to `custom_name`

| Exit Code | Meaning |
| :--- | :--- |
| `0` | Success (valid render, transform, transpile, or zero `error`-severity diagnostics) |
| `1` | Domain/validation failure (`validate` found errors, `--strict` aborted, runtime error, or I/O failure) |
| `2` | CLI argument / usage parse error (`clap`) |

---

## 2. CLI Subcommands

### `temple8 infer`

Infer a JSON Schema Draft 2020-12 and `x-temple8` statistical profile from one or more data files.

```sh
temple8 infer <DATA>... [--format <FORMAT>] [--out <PATH>]
```

| Flag | Default | Description |
| :--- | :--- | :--- |
| `<DATA>...` | _(required)_ | One or more data file specs (`path` or `name=path`). Supports `.json`, `.ndjson`, `.yaml`, `.yml`, `.csv`, `.tsv`, `.html`, `.toml`. |
| `--format <FORMAT>` | `report-md` | Output format: `report-md` (compact Markdown table), `json-schema` (Draft 2020-12 JSON Schema with `x-temple8`), or `full-json` (complete `SchemaReport` including sample rows). |
| `-o, --out <PATH>` | stdout | Write output to file instead of stdout. |

**Examples:**
```sh
temple8 infer sales.csv --format report-md
temple8 infer sales=q4.csv targets=targets.yaml --format json-schema --out schema.json
```

---

### `temple8 render`

Render a template (`jinja`, `handlebars`, `liquid`, `mustache`, or `transform`) against one or more data inputs.

```sh
temple8 render --template <FILE> --data <SPEC>... \
  [--dialect <DIALECT>] [--output-format <FMT>] \
  [--standalone-html] [--strict] [--out <PATH>]
```

| Flag | Default | Description |
| :--- | :--- | :--- |
| `-t, --template <FILE>` | _(required)_ | Path to the template file. |
| `-d, --data <SPEC>` | _(required, repeatable)_ | Data input file (`path` or `name=path`). |
| `--dialect <DIALECT>` | `jinja` | `jinja`, `handlebars`, `liquid`, `mustache`, or `transform`. |
| `--output-format <FMT>` | `markdown2` | `markdown2`, `html`, `text`, `json`, `ndjson`, `yaml`, `csv`, or `toml`. |
| `--standalone-html` | `false` | Wrap rendered HTML output in a print-friendly standalone `<!doctype html>` document. |
| `--strict` | `false` | Run static schema validation prior to rendering; abort with exit `1` on any `error` diagnostic. |
| `-o, --out <PATH>` | stdout | Write rendered output to file. |

**Example:**
```sh
temple8 render -t report.j2 -d sales.csv --dialect jinja --output-format markdown2 --strict -o report.md
```

---

### `temple8 transform`

Execute a typed **Data Transformation DSL (`.t8x`)** script against one or more data inputs and serialize the result as JSON, YAML, CSV, NDJSON, or TOML.

```sh
temple8 transform --script <FILE> --data <SPEC>... \
  [--output-format <FMT>] [--strict] [--out <PATH>]
```

| Flag | Default | Description |
| :--- | :--- | :--- |
| `-s, --script <FILE>` | _(required)_ | Path to the `.t8x` transform script. |
| `-d, --data <SPEC>` | _(required, repeatable)_ | Data input file (`path` or `name=path`). |
| `--output-format <FMT>` | `json` | `json`, `ndjson`, `yaml`, `csv`, `toml` (or document formats). |
| `--strict` | `false` | Abort with exit `1` if static schema validation reports any `error`. |
| `-o, --out <PATH>` | stdout | Write serialized data output to file. |

**Example:**
```sh
temple8 transform -s rollup.t8x -d sales.csv --output-format yaml --strict -o rollup.yaml
```

---

### `temple8 validate`

Statically validate a template or `.t8x` script against the inferred schema of the provided data inputs.

```sh
temple8 validate <TEMPLATE> --data <SPEC>... [--dialect <DIALECT>]
```

| Flag | Default | Description |
| :--- | :--- | :--- |
| `<TEMPLATE>` | _(required)_ | Path to the template or `.t8x` file. |
| `-d, --data <SPEC>` | _(required, repeatable)_ | Data input file (`path` or `name=path`). |
| `--dialect <DIALECT>` | `jinja` | Template dialect (`jinja`, `handlebars`, `liquid`, `mustache`, `transform`). |

Emits a pretty-printed JSON array of `Diagnostic` objects to `stdout` and exits `1` if any diagnostic has `severity: "error"`.

---

### `temple8 synthesize`

Deterministically synthesize an idiomatic starter template or `.t8x` transform script offline from the inferred schema (zero LLM calls required).

```sh
temple8 synthesize --data <SPEC>... [--dialect <DIALECT>] [--output-format <FMT>] [--out <PATH>]
```

| Flag | Default | Description |
| :--- | :--- | :--- |
| `-d, --data <SPEC>` | _(required, repeatable)_ | Data input file (`path` or `name=path`). |
| `--dialect <DIALECT>` | `jinja` | Target dialect (`jinja`, `handlebars`, `liquid`, `mustache`, `transform`). |
| `--output-format <FMT>` | `markdown2` | Target output format (`markdown2`, `html`, `text`, `json`, `ndjson`, `yaml`, `csv`, `toml`). |
| `-o, --out <PATH>` | stdout | Write synthesized template/script to file. |

---

### `temple8 convert`

Transpile a document template between dialects (`jinja`, `handlebars`, `liquid`, `mustache`) via Temple8 Portable IR (`t8ir`). Portability notes are printed to `stderr`.

```sh
temple8 convert <INPUT> --from <DIALECT> --to <DIALECT> [--out <PATH>]
```

| Flag | Default | Description |
| :--- | :--- | :--- |
| `<INPUT>` | _(required)_ | Source template file. |
| `--from <DIALECT>` | _(required)_ | Source dialect (`jinja`, `handlebars`, `liquid`, `mustache`). |
| `--to <DIALECT>` | _(required)_ | Target dialect (`jinja`, `handlebars`, `liquid`, `mustache`). |
| `-o, --out <PATH>` | stdout | Write transpiled template to file. |

---

### `temple8 agent`

Run the multi-provider `genai` agentic co-author loop (up to 5 self-repairing iterations using `validate_template` and `test_render` tools) to draft a validated template or `.t8x` script.

```sh
temple8 agent --data <SPEC>... --prompt <TEXT> \
  [--model <MODEL>] [--dialect <DIALECT>] [--output-format <FMT>] \
  [--schema-only] [--out <PATH>]
```

| Flag | Default | Description |
| :--- | :--- | :--- |
| `-d, --data <SPEC>` | _(required, repeatable)_ | Data input file (`path` or `name=path`). |
| `-p, --prompt <TEXT>` | _(required)_ | Natural-language goal for the report or transformation. |
| `--model <MODEL>` | `gemini-2.5-flash` | Any `genai`-supported model ID (e.g. `gpt-4o-mini`, `claude-3-5-sonnet-latest`, `llama3.2`). |
| `--dialect <DIALECT>` | `jinja` | Target dialect (`jinja`, `handlebars`, `liquid`, `mustache`, `transform`). |
| `--output-format <FMT>` | `markdown2` | Target output format. |
| `--schema-only` | `false` | Privacy mode: omit sample data rows from the LLM prompt, sending only schema structure & aggregate stats. |
| `-o, --out <PATH>` | stdout | Write final template/script to file. |

**Provider Environment Variables:** `GEMINI_API_KEY`, `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GROQ_API_KEY`, `DEEPSEEK_API_KEY`, `XAI_API_KEY`, `OLLAMA_HOST`.

---

### `temple8 serve`

Launch the local Temple8 studio server with the embedded Web UI, CORS-enabled JSON REST API, and SSE agent streaming.

```sh
temple8 serve [--host <ADDR>] [--port <PORT>]
```

| Flag | Default | Description |
| :--- | :--- | :--- |
| `--host <ADDR>` | `127.0.0.1` | Bind address (loopback by default for security). |
| `--port <PORT>` | `7890` | HTTP listen port. |

---

## 3. Local HTTP & SSE API (`temple8 serve`)

When `temple8 serve` is running (default `http://127.0.0.1:7890`), it exposes the following endpoints alongside the embedded Web UI and linkable documentation (`/onboarding.html`, `/onboarding.md`, `/cli.html`, `/cli.md`, etc.):

| Method | Path | Request Body / Params | Response |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | — | `{ status: "ok", version, mode: "local-rust", embedded_ui, capabilities }` |
| `GET` | `/api/filters` | — | `FilterSpec[]` (all 42 portable filters) |
| `GET` | `/api/agent/providers` | — | `ProviderStatus[]` (detected `genai` providers & default models) |
| `POST` | `/api/ingest` | `{ content, source_label?, options? }` | `Dataset` JSON (or `400` `{ error }`) |
| `POST` | `/api/ingest/sqlite` | `{ db_path, query, name? }` | `Dataset` JSON from read-only SQLite query (or `400` `{ error }`) |
| `POST` | `/api/schema/infer` | `DataContext` (`{ datasets, title? }`) | `SchemaReport` JSON (`json_schema`, `markdown_summary`, `root`, `sample_rows`) |
| `POST` | `/api/template/validate` | `{ template, dialect, context }` | `{ diagnostics: Diagnostic[], ir }` |
| `POST` | `/api/template/convert` | `{ template, from, to }` | `{ source, diagnostics }` |
| `POST` | `/api/template/synthesize` | `{ context, dialect, output_format }` | `{ template }` |
| `POST` | `/api/render` | `{ template, context, options }` | `RenderResult` JSON (`output_content`, `output_format`, `diagnostics`, `render_ms`) |
| `POST` | `/api/agent/stream` | `AgentRequest` | `text/event-stream` SSE of `AgentEvent` (`status`, `tool_call`, `tool_result`, `proposal`, `error`, `done`) |

### Example: Render via `curl`

```sh
curl -sS -X POST http://127.0.0.1:7890/api/render \
  -H 'Content-Type: application/json' \
  -d '{
    "template": "Total: {{ sales | sum(\"revenue\") | currency(\"$\") }}",
    "context": {
      "datasets": [{ "name": "sales", "format": "json", "row_count": 2, "value": [{"revenue": 100}, {"revenue": 250}] }]
    },
    "options": { "dialect": "jinja", "output_format": "text" }
  }'
```
