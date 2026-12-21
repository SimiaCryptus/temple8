# Temple8

**Temple8** is a local-first, agent-assisted data report and transformation studio that turns structured data (JSON, NDJSON, YAML, CSV/TSV, HTML tables, TOML, SQLite queries) into repeatable **Markdown2** / **HTML** reports or **data-formatted outputs** (**JSON**, **YAML**, **CSV**, **NDJSON**, **TOML**) using a portable template IR (`t8ir`) across **Jinja2/MiniJinja**, **Handlebars**, **Liquid**, **Mustache**, and the built-in **Data Transformation DSL (`transform` / `.t8x`)**.

## Features

- **5-Stage Inspectable Pipeline**: `Data Input → Schema Inference → Template / Transform Authoring → Data Binding & Execution → Document or Data Output`.
- **Pluggable Data Ingestion (`temple8-ingest`)**: JSON/NDJSON, YAML 1.2 (`serde-saphyr`), CSV/TSV with safe type sniffing, HTML `<table>` extraction (`scraper`), TOML, and read-only native SQLite (`rusqlite`).
- **Schema Inference & Statistical Profiling (`temple8-schema`)**: Pure-Rust, WASM-safe JSON Schema Draft 2020-12 inference enriched with `x-temple8` profiling (min/max/mean, null counts, top-K categorical values, semantic formats, and compact LLM-ready Schema Reports).
- **Portable Template IR & Data Transformation DSL (`temple8-ir`)**: Bidirectional document dialect codecs (`jinja`, `handlebars`, `liquid`, `mustache`), a typed **Data Transformation DSL (`transform` / `.t8x`)** with `let` bindings, object/array literals, spreads (`...`), list comprehensions (`[for r in rows if ... => { ... }]`), conditionals (`if ... then ... else ...`), null-coalescing (`??`), and ETL pipe filters (`where`, `group_by`, `pick`, `omit`, `pluck`, `unique`, `flatten`, `merge`, etc.), plus static schema validation and offline starter synthesis.
- **Document & Data-Formatted Outputs (`temple8-render`)**: Render to **Markdown2**, **HTML**, **Plain Text**, **JSON**, **YAML**, **CSV**, **NDJSON**, or **TOML** with live tabular/structured preview and format validation diagnostics.
- **Optional Agentic Co-Author (`temple8-agent` + `genai`)**: Multi-provider LLM tool-calling loop (`validate_template` + `test_render` self-repair) via the Rust `genai` crate—central when configured, never required.
- **Dual-Mode Distribution**:
  - **Local Rust Host (`temple8 serve`)**: Single native binary embedding the Monaco + Markdown2 Web UI via `build.rs`.
  - **Standalone PWA (`dist/`)**: 100% client-side offline PWA powered by `temple8-wasm`.

## Quickstart

```sh
# 1. Build WASM module & Web UI (PWA + embedded server bundle)
npm install
npm run build:wasm
npm run build
npm run build:server

# 2. Run Rust test suite & launch local studio with embedded UI
cargo test --workspace
cargo run -p temple8-cli -- serve --port 7890
```

## CLI Examples

```sh
# Infer schema & statistical profile
temple8 infer sales.csv --format report-md

# Synthesize an offline starter template
temple8 synthesize --data sales.csv --dialect jinja --output-format markdown2 --out report.j2

# Render a report headlessly (CI/CD friendly)
temple8 render --template report.j2 --dialect jinja --data sales.csv --output-format markdown2 --strict --out report.md

# Run a Data Transformation DSL (.t8x) script to emit JSON, YAML, CSV, NDJSON, or TOML
temple8 transform --script rollup.t8x --data sales.csv --output-format yaml --strict --out rollup.yaml

# Synthesize a starter Data Transformation DSL script offline
temple8 synthesize --data sales.csv --dialect transform --output-format csv --out export.t8x

# Swap template dialect via t8ir
temple8 convert report.j2 --from jinja --to handlebars --out report.hbs

# Draft & self-repair a template with genai (set GEMINI_API_KEY / OPENAI_API_KEY / ANTHROPIC_API_KEY / OLLAMA_HOST)
temple8 agent --data sales.csv --model gemini-2.5-flash --prompt "Executive KPI summary with Vega-Lite chart" --out report.j2
```

## License

Dual-licensed under `MIT OR Apache-2.0`.
