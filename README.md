# Temple8

[![License: MIT OR Apache-2.0](https://img.shields.io/badge/license-MIT%20OR%20Apache--2.0-blue.svg)](./LICENSE)
[![Live App](https://img.shields.io/badge/web%20app-temple8.cognotik.com-0ea5e9.svg)](https://temple8.cognotik.com/)

**Temple8** is a local-first, agent-assisted data report and transformation studio that turns structured data (JSON, NDJSON, YAML, CSV/TSV, HTML tables, TOML, SQLite queries) into repeatable **Markdown2** / **HTML** / **Plain Text** reports or **structured data outputs** (**JSON**, **YAML**, **CSV**, **NDJSON**, **TOML**) using a portable template IR (`t8ir`) across **Jinja2/MiniJinja**, **Handlebars**, **Liquid**, **Mustache**, and the built-in **Data Transformation DSL (`transform` / `.t8x`)**.

## Documentation

All guides are available in `docs/` and hosted live as both linkable HTML and raw Markdown (for AI agents) on `https://temple8.cognotik.com/`:

- **[Agent & Human Onboarding](docs/onboarding.md)** ([Live HTML](https://temple8.cognotik.com/onboarding.html) · [Raw `.md`](https://temple8.cognotik.com/onboarding.md))
- **[CLI & HTTP/SSE API Reference](docs/cli.md)** ([Live HTML](https://temple8.cognotik.com/cli.html) · [Raw `.md`](https://temple8.cognotik.com/cli.md))
- **[Model & Algorithm Specification](docs/model.md)** ([Live HTML](https://temple8.cognotik.com/model.html) · [Raw `.md`](https://temple8.cognotik.com/model.md))
- **[Formats, `.t8x` DSL & 42 Portable Filters](docs/format.md)** ([Live HTML](https://temple8.cognotik.com/format.html) · [Raw `.md`](https://temple8.cognotik.com/format.md))
- **[System & Crate Architecture](docs/architecture.md)** ([Live HTML](https://temple8.cognotik.com/architecture.html) · [Raw `.md`](https://temple8.cognotik.com/architecture.md))
- **[Security, Sandboxing & Privacy](docs/security.md)** ([Live HTML](https://temple8.cognotik.com/security.html) · [Raw `.md`](https://temple8.cognotik.com/security.md))

## Install CLI

```sh
curl -fsSL https://temple8.cognotik.com/install.sh | sh
temple8 --version
```

## Quickstart (Development)

```sh
# 1. Install web dependencies, build WASM, and build both UI bundles
npm install
npm run build:wasm
npm run build
npm run build:server

# 2. Run the full quality gate (Rust fmt/clippy/test, WASM parity, web builds, CLI smoke)
./validate.sh

# 3. Launch the local studio with embedded Web UI + HTTP/SSE API
cargo run -p temple8-cli -- serve --port 7890
```

## CLI Examples

```sh
# Infer schema & statistical profile
temple8 infer sales.csv --format report-md

# Synthesize an offline starter template or Transform DSL (.t8x) script
temple8 synthesize --data sales.csv --dialect jinja --output-format markdown2 --out report.j2
temple8 synthesize --data sales.csv --dialect transform --output-format yaml --out rollup.t8x

# Validate statically against inferred schema (JSON diagnostics, exit 1 on errors)
temple8 validate report.j2 --dialect jinja --data sales.csv

# Render a report headlessly (CI/CD friendly)
temple8 render --template report.j2 --dialect jinja --data sales.csv --output-format markdown2 --strict --out report.md

# Run a Data Transformation DSL (.t8x) script to emit JSON, YAML, CSV, NDJSON, or TOML
temple8 transform --script rollup.t8x --data sales.csv --output-format yaml --strict --out rollup.yaml

# Swap template dialect via t8ir
temple8 convert report.j2 --from jinja --to handlebars --out report.hbs

# Draft & self-repair a template with genai (set GEMINI_API_KEY / OPENAI_API_KEY / ANTHROPIC_API_KEY / OLLAMA_HOST)
temple8 agent --data sales.csv --model gemini-2.5-flash --prompt "Executive KPI summary with Vega-Lite chart" --out report.j2
```

## Contributing & License

See [CONTRIBUTING.md](./CONTRIBUTING.md). Dual-licensed under [`MIT OR Apache-2.0`](./LICENSE).
