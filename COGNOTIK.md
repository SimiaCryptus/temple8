# Temple8 — Agentic Data Report & Transformation Studio

Turn CSV spreadsheets, JSON/NDJSON/YAML exports, TOML configs, HTML tables, or read-only SQLite queries into polished **Markdown2** reports (with interactive charts and tables), standalone **HTML** documents, or clean **JSON / YAML / CSV / NDJSON / TOML** data feeds—right in your browser or via a single native CLI binary.

## What Makes Temple8 Different

- **Zero Lock-In Templating (`t8ir`)**: Author reports in **Jinja2**, **Handlebars**, **Liquid**, or **Mustache** and transpile between dialects with one click, backed by a 42-filter portable standard library.
- **Typed Data Transformation DSL (`.t8x`)**: When targeting structured data (`JSON`, `YAML`, `CSV`, `NDJSON`, `TOML`), write expression-oriented ETL transforms with `let` bindings, spreads, list comprehensions, and pipe filters—eliminating string-escaping bugs.
- **Schema-Aware Monaco Editor**: Automatically infers a Draft 2020-12 JSON Schema and statistical profile (`min`, `max`, `mean`, `null_count`, top values), autocompleting real dataset columns and catching typos before you render.
- **Works Offline, Supercharged by AI**: Synthesize deterministic starter templates with zero API keys, or pair with `temple8 serve` to use any `genai`-supported LLM (Gemini, Claude, GPT, Groq, DeepSeek, xAI, or local Ollama) with automatic validation and self-repair—plus a `--schema-only` privacy mode that never sends raw rows.
- **Live Markdown2 & Tabular Preview**: Render GFM tables, Markdown2 opaque blocks (`<<<CHART`, `<<<MERMAID`, `<<<STYLE`), and formatted data outputs in real time.

## Who Uses Temple8

- **Data Analysts & Engineers**: Turn recurring CSV/SQLite extracts into repeatable executive Markdown2/HTML briefings or clean ETL feeds.
- **Developers & CI Pipelines**: Run `temple8 validate` and `temple8 render --strict` headlessly in CI with deterministic output.
- **AI Coding Agents**: Fetch raw Markdown onboarding (`https://temple8.cognotik.com/onboarding.md`) and CLI specs (`https://temple8.cognotik.com/cli.md`) to infer schemas, synthesize templates, and validate transformations autonomously.

## Privacy & Local-First Design

The hosted web studio runs **100% locally in your browser** via WebAssembly (`temple8.wasm`) and works offline as an installable PWA. No user data is uploaded unless you explicitly pair with the local CLI and invoke an external LLM provider.

## Links

- **Launch Studio:** <https://temple8.cognotik.com/>
- **Agent Onboarding & Docs:** <https://temple8.cognotik.com/onboarding.html> ([Raw Markdown](https://temple8.cognotik.com/onboarding.md))
- **CLI & HTTP/SSE API Reference:** <https://temple8.cognotik.com/cli.html>
- **Source Code:** <https://github.com/SimiaCryptus/Temple8>
