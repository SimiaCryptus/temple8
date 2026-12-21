# Temple8 — Pipeline Model, Schema Profile & Portable Template IR (`t8ir`)

## 1. Five-Stage Pipeline

1. **Ingestion (`temple8-ingest`)**: Normalizes heterogeneous sources (`json`, `ndjson`, `yaml`, `csv`, `tsv`, `html-table`, `toml`, `sqlite`) into named `Dataset` entries inside a `DataContext`.
2. **Schema Inference (`temple8-schema`)**: Computes a Draft 2020-12 JSON Schema alongside `x-temple8` statistics (`count`, `null_count`, `distinct_count`, `numeric.{min,max,mean,sum}`, `top_values`, `semantic_format`, `is_uniform_table`) and a compact Markdown `SchemaReport`.
3. **Template IR (`temple8-ir`)**: Parses supported dialects into `t8ir` (`Text`, `Print`, `If`, `For`, `Let`, `Comment`, `Raw`, `Opaque`), performs static lexical-scope & schema validation, and emits any target dialect with an explicit Portability Report.
4. **Execution (`temple8-render`)**: Executes via `minijinja` (Jinja2), `handlebars` (Handlebars), or the pure-Rust `t8ir` evaluator (Liquid/Mustache), sharing an identical 25-filter portable standard library.
5. **Output Finalization (`temple8-render::outputs`)**: Validates Markdown2 `<<<TOKEN` block balance, optionally wraps HTML fragments in a print-friendly standalone document, and emits typed `RenderResult` artifacts.
