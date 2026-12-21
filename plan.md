# Temple8 (`temple8`) — Architecture & Implementation Plan

## 1. Vision & Product Framing

**Temple8** (CLI binary `temple8`, web studio `https://temple8.cognotik.com`) is a **local-first, agent-assisted data report authoring studio** that turns raw structured data into polished, repeatable **Markdown2** and **HTML** reports.

Rather than forcing users to hand-code fragile report scripts or lock themselves into a single templating dialect or cloud BI tool, Temple8 models report creation as a transparent, inspectable five-stage pipeline:

```text
Data Input  ──▶  Schema Inference  ──▶  Template Authoring  ──▶  Data Binding & Render  ──▶  Output Creation
(Pluggable)      (JSON Schema +        (Monaco + Portable       (MiniJinja / Handlebars /   (Markdown2 / HTML /
                  Data Profile)         IR + Optional Agent)     Liquid / Mustache)          Extensible)
```

### Core Design Principles

1. **Agents Are Central, Never Required**: Temple8 is 100% usable offline and without an LLM—offering instant schema-driven Monaco IntelliSense, static template validation, and deterministic starter-template synthesis. When an AI provider is configured (via the Rust `genai` crate locally, or optional BYOK in the PWA), an agentic co-author inspects the compact **Schema Report** (never dumping raw datasets indiscriminately), drafts templates from natural-language requirements, validates them statically against the schema, test-renders them on sample data, and self-repairs errors before proposing a diff.
2. **Dialect Freedom via a Portable Template IR (`t8ir`)**: Users should be able to author a report in **Jinja2/MiniJinja**, **Handlebars**, **Liquid**, or **Mustache**, and switch dialects at will. Temple8 defines a clean intermediate representation (`t8ir`) covering the pragmatic 90% intersection of templating constructs (interpolation, paths, portable filters, conditionals, loops, `let` bindings, comments, raw blocks) plus a lossless `opaque` escape hatch for engine-specific features—surfacing an explicit **Portability Report** whenever a swap encounters non-portable syntax.
3. **Inspectable Intermediate Artifacts**: Every pipeline stage produces a versioned, serializable artifact (`Dataset`, `SchemaReport`, `TemplateIR`, `RenderedDocument`, `OutputArtifact`) that can be inspected in the UI, saved into a `.t8proj.json` project bundle, diffed in Git, and executed headlessly in CI/CD via `temple8 render`.
4. **Rich, Fail-Closed Output via Markdown2**: Because Temple8 targets **Markdown2** (`Tools/tools/Markdown2`) as its primary rich-document format alongside raw HTML, templates can emit not only prose and GFM tables, but also typed opaque blocks (`<<<TOKEN ... TOKEN`) for **Plotly**, **Vega-Lite**, **Mermaid**, **Graphviz**, **MathJax**, **DataCalculator** tables, and scoped CSS—rendered safely in the studio preview with zero implicit authority.
5. **Dual-Mode Distribution (Native Rust Binary + Standalone PWA)**: One Rust core and one React/TypeScript/Monaco web UI power both a single self-contained native binary (`temple8 serve` with embedded UI) and an offline-capable static PWA (`temple8.cognotik.com`) powered by `temple8-wasm`.

---

## 2. Dual-Mode Architecture: Local Rust Host + Standalone PWA

Following the proven dual-mode pattern in `Tools/tools/site-doctor/` and `Tools/tools/git-tools/gitscope/`, Temple8 ships a single React + TypeScript + Vite + Monaco web application compiled in two modes:

| Mode                                                | Distribution                                                                                                                                                                      | Engine & Capabilities                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| :-------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Local Rust Host (`temple8`)**                     | Single native Rust binary (`temple8 serve`, `temple8 render`, `temple8 infer`, `temple8 convert`, `temple8 agent`) embedding `web/dist-server/` via `build.rs` `include_bytes!()` | Full native file-system & stdin ingestion (JSON, NDJSON, YAML, CSV/TSV, HTML tables, SQLite/PostgreSQL/MySQL SQL queries), `genai` multi-provider agentic loop (OpenAI, Anthropic, Gemini, Ollama, Groq, xAI, DeepSeek, Mistral, Bedrock, Vertex) with SSE streaming and zero CORS friction, optional `fast-genson` SIMD acceleration for huge NDJSON streams, batch CLI rendering, file watching, and direct disk export.                                                                                                                                                                                      |
| **Standalone PWA (`https://temple8.cognotik.com`)** | Static S3 + CloudFront PWA (`dist/`) with Service Worker offline caching + `temple8-wasm` (`wasm32-unknown-unknown`)                                                              | 100% client-side execution of `temple8-core` in WASM: drag-and-drop/paste JSON, NDJSON, YAML, CSV/TSV, HTML tables, and uploaded `.sqlite`/`.db` files (queried via `sql.js` WASM); full `temple8-schema` inference & profiling; `t8ir` parsing, dialect transpilation, and schema validation; MiniJinja, Handlebars, Mustache, and IR-backed Liquid rendering; Monaco Editor with schema IntelliSense; live Markdown2 preview; offline heuristic template generator; optional BYOK browser-direct LLM calls; and automatic pairing with a local `temple8 serve` daemon on `http://127.0.0.1:7890` if detected. |

### High-Level System Data Flow

```text
     Data Sources (JSON, NDJSON, YAML, CSV/TSV, HTML Tables, SQL Queries)
                                     │
                                     ▼
┌─────────────────────────────────────────────────────────────────────────┐
│  Stage 1: Pluggable Ingestion (temple8-ingest)                          │
│  • DataSourcePlugin trait → normalized named Dataset(s)                 │
│  • Multi-source context binding (e.g., { sales: [...], meta: {...} })   │
│  • Type coercion for tabular sources (CSV/HTML) + encoding detection    │
└────────────────────────────────────┬────────────────────────────────────┘
                                     │
                                     ▼
┌─────────────────────────────────────────────────────────────────────────┐
│  Stage 2: Schema Inference & Statistical Profiling (temple8-schema)     │
│  • JSON Schema (Draft 2020-12) + x-temple8 statistical profile          │
│  • Null rates, cardinality, min/max/mean, top-K enums, semantic types   │
│    (ISO-8601 date, currency, percent, URL, email), sample rows          │
│  • Compact LLM-ready SchemaReport (Markdown + JSON)                     │
└──────────────┬───────────────────────────────────────────┬──────────────┘
               │                                           │
               ▼                                           ▼
┌─────────────────────────────────────────┐   ┌───────────────────────────┐
│  Stage 3A: Interactive Authoring UI     │   │ Stage 3B: Optional Agent  │
│  • Monaco Editor (offline Vite workers) │◄─►│ (temple8-agent / genai)   │
│  • Schema-driven autocomplete & hover   │   │ • Prompt + SchemaReport   │
│  • Live t8ir schema-validation markers  │   │ • Tool-calling loop:      │
│  • One-click dialect swap via t8ir      │   │   inspect → draft →       │
│  • Offline heuristic starter templates  │   │   validate → test-render  │
└────────────────────┬────────────────────┘   │   → self-repair           │
                     │                        └───────────────────────────┘
                     ▼
┌─────────────────────────────────────────────────────────────────────────┐
│  Stage 4: Template IR, Binding & Execution (temple8-ir + temple8-render)│
│  • Parse dialect ──▶ t8ir AST ──▶ Static Schema Check ──▶ Emit dialect  │
│  • Execute via MiniJinja / Handlebars / Mustache / Liquid / IR-Eval     │
│  • Portable filter stdlib (currency, date, escape_md, group_by, etc.)   │
└────────────────────────────────────┬────────────────────────────────────┘
                                     │
                                     ▼
┌─────────────────────────────────────────────────────────────────────────┐
│  Stage 5: Output Renderers & Export (temple8-output + Markdown2)        │
│  • Markdown2: live @markdown2/marked mount() preview + m2 validation    │
│  • HTML: sandboxed iframe preview + standalone themed HTML export       │
│  • Extensible OutputRenderer trait (Plain Text, PDF/Print, LaTeX, etc.) │
└─────────────────────────────────────────────────────────────────────────┘
```

---

## 3. Research Findings & Key Technical Decisions

### 3.1 Schema Inference: `genson-rs` vs. Pure-Rust `temple8-schema`

`idea.md` specifically asks: _"use genson-rs for schema inference?"_

**Research findings:**

- **`genson-rs`** (and its continuation **`genson-core`**) is a high-speed Rust port of Python's `GenSON` that relies on **`simd-json`** (and typically `mimalloc`) to scan JSON tapes at 25x–75x Python speed.
- **Limitations for Temple8:**
  1. **WASM friction:** `simd-json` depends on platform-specific SIMD intrinsics and allocator behavior that do not cleanly target `wasm32-unknown-unknown` for the standalone PWA.
  2. **Structural-only output:** `genson-rs` produces structural JSON Schema (types, properties, required fields, `anyOf`), but does **not** compute statistical or semantic profiling (null rates, cardinality, min/max/mean, top-K categorical values, semantic format detection like ISO-8601 timestamps, currency strings, percentages, URLs, or representative sample rows). For an LLM agent generating a high-quality data report—and for Monaco hover tooltips—those statistics are often more valuable than raw structural types alone.
  3. **Multi-format input:** Temple8 normalizes CSV, YAML, SQL rows, and HTML tables into a shared `DataValue` / `serde_json::Value` tree anyway, so inference does not only operate on raw JSON byte slices.

**Decision:**

- Implement **`temple8-schema`** as a **pure-Rust, zero-SIMD, 100% WASM-compatible** streaming schema-inference and profiling engine operating over `serde_json::Value` (with `preserve_order` enabled on `serde_json` so column/property order is preserved).
- Emit standard **JSON Schema Draft 2020-12** enriched with a namespaced `x-temple8` profiling extension (count, null count, distinct count/HyperLogLog estimate, numeric summary stats, semantic format hints, and bounded sample values).
- Optionally expose **`genson-rs` / `genson-core`** behind a native-only Cargo feature (`fast-genson`) in `temple8-cli` as a structural fast-path when inferring schemas on massive (>100 MB) native NDJSON streams, then layer bounded reservoir sampling on top for profiling.

### 3.2 Template Engine WASM Compatibility & Portable IR Strategy

**Research findings on Rust template crates targeting `wasm32-unknown-unknown`:**

| Engine / Crate                       | Syntax Family                        | WASM Readiness                                                        | Role in Temple8                                                                                                                                            |
| :----------------------------------- | :----------------------------------- | :-------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **`minijinja`**                      | Jinja2 / Nunjucks / Twig / Tera-like | ⭐⭐⭐⭐⭐ First-class (string-based, official WASM support)          | Default engine & primary Jinja2-family executor (native + WASM).                                                                                           |
| **`handlebars`** (`handlebars-rust`) | Handlebars / Mustache                | ⭐⭐⭐⭐ Good (pure in-memory `register_template_string`)             | Primary Handlebars executor (native + WASM); also powers Mustache-strict mode.                                                                             |
| **`liquid`** (`liquid-rust`)         | Shopify / Jekyll Liquid              | ⭐⭐ Moderate (requires careful feature trimming to avoid OS/FS deps) | Native executor via `liquid` crate; WASM falls back cleanly to `temple8-ir`'s built-in evaluator (or trimmed `liquid-core` if verified clean on `wasm32`). |
| **`tera`**                           | Jinja2-like SSR                      | ⭐ Poor (`std::fs` / globbing assumptions)                            | Supported as a **syntax dialect export/import** mapped through `t8ir` (executed via `minijinja` in WASM; optional native `tera` verification feature).     |

**Decision:**

- Build **`temple8-ir`** (`t8ir`) as the canonical portable AST, with bidirectional codecs (`parse` + `emit`) for **Jinja2 (`minijinja`)**, **Handlebars**, **Mustache**, and **Liquid**.
- Register an identical **Temple8 Portable Filter Standard Library** across every enabled engine (and the `t8ir` reference evaluator) so swapping dialects preserves rendered output bit-for-bit for portable templates.

### 3.3 YAML Parsing in Rust (2026 Ecosystem)

- The legacy `serde_yaml` crate is archived, and `serde_yml` is now a deprecated compatibility shim after `libyaml` C-FFI soundness advisories.
- **Decision:** Use **`serde-saphyr`** (pure-Rust YAML 1.2 with Serde integration, configurable alias/anchor parse budgets to prevent YAML bombs, and clean `wasm32-unknown-unknown` compilation).

### 3.4 Agentic Runtime: `genai` Crate + Dual-Mode Transport

- **`genai` (`0.7.x`)** by Jeremy Chone provides a unified native-protocol async Rust client across OpenAI, Anthropic, Gemini, Ollama, Groq, xAI, DeepSeek, Mistral, Cohere, Bedrock, and Vertex—with first-class **streaming (`ChatStream`)** and **multi-provider tool calling (`Tool`)**.
- Because `genai` relies on native Tokio + `reqwest` TLS, it runs inside **`temple8-agent`** (native Rust host / CLI).
- In **Standalone PWA mode**, the UI adapts gracefully across three tiers:
  1. **Local Host Pairing (Preferred):** Auto-detects `http://127.0.0.1:7890/api/health` and delegates agent runs to the local `temple8` binary (`genai`), unlocking all providers including local Ollama and native SQL databases.
  2. **Browser BYOK (Optional):** Direct browser `fetch` adapter for CORS-compatible endpoints (OpenAI, Gemini, Anthropic with opt-in browser header, OpenRouter, or CORS-enabled Ollama) using keys stored only in `sessionStorage` / opt-in `localStorage`.
  3. **Zero-LLM Offline Mode (Always Available):** Deterministic heuristic template synthesizer that generates clean Markdown2/HTML reports directly from the inferred `SchemaReport` (KPI summary cards, executive table, grouped breakdown, and Markdown2 Vega-Lite chart scaffolding for detected numeric + categorical columns).

### 3.5 Markdown2 & Monaco Editor Integration

- **Markdown2 (`Tools/tools/Markdown2`)**: Temple8 consumes `@markdown2/marked` (`apps/lib` — `mount()`, `<markdown2-view>`, `defaultCss`) in the web UI for live, fail-closed, permission-controlled previewing of rendered reports, and `@markdown2/core` (`m2 validate`) for structural validation of generated Markdown2 documents.
- **Monaco Editor (`monaco-editor`)**: Bundled 100% offline using Vite's native `?worker` imports (`editor.worker?worker`, `json.worker?worker`, `html.worker?worker`)—zero CDN dependencies, works inside both the embedded Rust binary and the offline PWA Service Worker.

---

## 4. Workspace Layout & Crate Architecture

Following `Tools/docs/standards.md` and sibling hybrid Rust/Web tools (`Tools/tools/site-doctor/`, `Tools/tools/img-pgp/`):

```text
Tools/tools/Temple8/
├── Cargo.toml                        # Rust workspace manifest (edition 2021, resolver = "2")
├── build.rs                          # Embeds web/dist-server/ into temple8-cli binary
├── package.json                      # Web UI + TypeScript scripts (build, build:server, test, lint)
├── vite.config.ts                    # Dual-mode Vite config (standalone PWA vs. embedded server)
├── tsconfig.json
├── theme.themecad.js                 # ThemeCAD OKLab/OKLCH palette (13 standard Cognotik themes)
├── entry.json                        # Cognotik Tools portal manifest sidecar
├── logo.svg                          # 512x512 Temple8 emblem
├── README.md                         # Developer/GitHub documentation (install, CLI, architecture)
├── COGNOTIK.md                       # Portal end-user overview for tools.cognotik.com
├── LICENSE                           # MIT OR Apache-2.0
├── idea.md                           # Original concept notes
├── plan.md                           # This architecture & implementation plan
├── deploy.sh                         # Idempotent S3 + CloudFront deploy for temple8.cognotik.com
├── install.sh                        # Prebuilt / local installer for `temple8` CLI binary
├── terraform/                        # S3, CloudFront, ACM, Route53 IaC for temple8.cognotik.com
├── docs/
│   ├── model.md                      # 5-stage pipeline model, SchemaReport spec, t8ir formal grammar
│   ├── format.md                     # .t8proj.json project bundle, portable filter spec, dialect matrix
│   ├── architecture.md               # Crate boundaries, dual-mode UI, agent tool-calling protocol
│   ├── embedding.md                  # CLI/CI usage, WASM library embedding, Markdown2 integration
│   └── onboarding.md                 # Machine-readable quickstart for AI agents
├── crates/
│   ├── temple8-core/                 # Shared domain types: Dataset, Project, Diagnostic, PipelineConfig
│   │   ├── Cargo.toml
│   │   └── src/
│   │       ├── lib.rs
│   │       ├── dataset.rs            # Named multi-source Dataset & DataContext model
│   │       ├── project.rs            # .t8proj.json serializable project definition
│   │       └── diagnostic.rs         # Span-aware Warning/Error/Portability diagnostic types
│   ├── temple8-ingest/               # Pluggable data source adapters (pure-Rust WASM-safe + native SQL)
│   │   ├── Cargo.toml
│   │   └── src/
│   │       ├── lib.rs                # DataSourcePlugin trait & InputRegistry
│   │       ├── json.rs               # JSON & NDJSON streaming parser
│   │       ├── yaml.rs               # YAML 1.2 via serde-saphyr (with parse budgets)
│   │       ├── csv.rs                # CSV/TSV via csv crate + delimiter & type sniffer
│   │       ├── html_table.rs         # HTML <table> extractor via scraper (thead/tbody/caption/colspan)
│   │       ├── toml_src.rs           # TOML config/data ingestion
│   │       └── sql_native.rs         # #[cfg(feature = "sql-sqlite")] rusqlite (+ optional sqlx)
│   ├── temple8-schema/               # Pure-Rust JSON Schema Draft 2020-12 inference & statistical profiler
│   │   ├── Cargo.toml
│   │   └── src/
│   │       ├── lib.rs
│   │       ├── infer.rs              # Structural schema merger (types, properties, required, anyOf)
│   │       ├── profile.rs            # Cardinality, nulls, numeric stats, top-K, reservoir samples
│   │       ├── semantic.rs           # Heuristic format detector (date, datetime, currency, %, url, email)
│   │       ├── report.rs             # Compact LLM-ready SchemaReport (Markdown + JSON) & starter-template hints
│   │       └── genson_fast.rs        # #[cfg(feature = "fast-genson")] optional native genson-rs fast path
│   ├── temple8-ir/                   # Portable Template IR (t8ir), dialect parsers/emitters & static checker
│   │   ├── Cargo.toml
│   │   └── src/
│   │       ├── lib.rs
│   │       ├── ast.rs                # t8ir AST nodes, expressions, filter calls, spans, Opaque escape hatch
│   │       ├── filters.rs            # Portable filter registry & signatures
│   │       ├── dialects/
│   │       │   ├── mod.rs            # DialectCodec trait + transpile(src, from, to) -> TranspileResult
│   │       │   ├── jinja.rs          # Jinja2 / MiniJinja parser & emitter
│   │       │   ├── handlebars.rs     # Handlebars parser & emitter
│   │       │   ├── mustache.rs       # Mustache strict-subset parser & emitter
│   │       │   └── liquid.rs         # Liquid parser & emitter
│   │       ├── validate.rs           # Static type & path checker against SchemaReport
│   │       └── synthesize.rs         # Deterministic offline heuristic template generator from SchemaReport
│   ├── temple8-render/               # Pluggable template execution & output renderer pipeline
│   │   ├── Cargo.toml
│   │   └── src/
│   │       ├── lib.rs
│   │       ├── engines/
│   │       │   ├── mod.rs            # TemplateEngine trait
│   │       │   ├── minijinja_eng.rs  # MiniJinja engine + portable filter bindings
│   │       │   ├── handlebars_eng.rs # Handlebars engine + portable helper bindings
│   │       │   ├── liquid_eng.rs     # Native liquid engine (cfg-gated) + t8ir fallback evaluator
│   │       │   └── ir_eval.rs        # Reference t8ir direct evaluator (100% WASM-safe fallback)
│   │       └── outputs/
│   │           ├── mod.rs            # OutputRenderer trait (Markdown2, HTML, PlainText)
│   │           ├── markdown2.rs      # Markdown2 wrapper, frontmatter, and fence-safety helpers
│   │           └── html.rs           # HTML document wrapper (with ThemeCAD CSS & print styles)
│   ├── temple8-agent/                # Native-only agentic report co-author powered by `genai` 0.7
│   │   ├── Cargo.toml
│   │   └── src/
│   │       ├── lib.rs
│   │       ├── client.rs             # genai::Client setup, provider/model discovery, API key resolution
│   │       ├── prompt.rs             # System prompts, SchemaReport budgeting, dialect & Markdown2 guides
│   │       ├── tools.rs              # Agent tools: inspect_schema, sample_rows, validate_template, test_render
│   │       └── loop_runner.rs        # Streaming generate → validate → test-render → self-repair orchestrator
│   ├── temple8-wasm/                 # wasm32-unknown-unknown cdylib exposing ingest/schema/ir/render to PWA
│   │   ├── Cargo.toml
│   │   └── src/lib.rs
│   └── temple8-cli/                  # Main binary `temple8`: CLI + Axum local server + embedded UI
│       ├── Cargo.toml
│       └── src/
│           ├── main.rs               # clap CLI: serve, infer, render, convert, validate, agent, init
│           ├── server.rs             # Axum HTTP API + SSE agent stream + embedded static UI
│           └── api.rs                # REST/SSE endpoints for ingestion, schema, IR, render, agent, export
├── src/                              # React 19 + TypeScript + Vite + Tailwind v4 + ThemeCAD Web UI
│   ├── main.tsx
│   ├── App.tsx
│   ├── pwa-noop.ts                   # Server-mode stub for virtual:pwa-register
│   ├── engine/                       # Unified Temple8Client (LocalRustClient vs. WasmStandaloneClient)
│   │   ├── client.ts
│   │   ├── wasm_client.ts            # Wraps temple8-wasm + sql.js (WASM SQLite) + optional BYOK fetch
│   │   └── local_client.ts           # Talks to Axum REST/SSE API on 127.0.0.1:7890
│   ├── editor/                       # Monaco Editor integration (100% offline workers)
│   │   ├── monacoSetup.ts            # Vite ?worker wiring + ThemeCAD <-> Monaco theme sync
│   │   ├── languages.ts              # Monarch tokenizers for Jinja2, Handlebars, Liquid, Mustache
│   │   ├── completionProvider.ts     # SchemaReport-driven autocomplete & snippet provider
│   │   └── hoverProvider.ts          # Inline schema type/stats/sample hover cards
│   ├── components/
│   │   ├── TopBar.tsx                # Standard Cognotik topbar, dialect selector, output format, local-agent badge
│   │   ├── AboutModal.tsx            # Standard Cognotik About dialog + log level + Copy Diagnostics
│   │   ├── DataSourcePanel.tsx       # File dropzone, paste, SQL query runner, HTML table picker, multi-source bindings
│   │   ├── SchemaExplorer.tsx        # Interactive tree of inferred JSON Schema + statistical sparklines/samples
│   │   ├── TemplateWorkspace.tsx     # Monaco Editor + portability warnings + schema diagnostic bar
│   │   ├── AgentDrawer.tsx           # Conversational agent co-author, streaming diff preview, accept/reject
│   │   ├── PreviewPane.tsx           # Live Markdown2 (mount()) / sandboxed HTML preview + raw source toggle
│   │   └── ExportModal.tsx           # Save .md / .html / .t8proj.json / copy CLI command
├── scripts/
│   └── check.mjs                     # Unified fail-at-end local + CI quality gate
├── e2e/                              # Playwright E2E + @cognotik/e2e-demo-kit narrated demo series
└── .github/workflows/ci.yml
```

---

## 5. Detailed Specification of the Five Pipeline Stages

### Stage 1: Pluggable Data Ingestion (`temple8-ingest`)

All input formats implement a single trait:

```rust
pub trait DataSourcePlugin: Send + Sync {
    fn id(&self) -> &'static str;                  // e.g. "csv", "json", "yaml", "html-table", "sqlite"
    fn display_name(&self) -> &'static str;
    fn file_extensions(&self) -> &'static [&'static str];
    fn ingest(&self, input: IngestInput, options: &IngestOptions) -> Result<Dataset, IngestError>;
}
```

**Supported Built-In Plugins:**

1. **JSON & NDJSON (`json`)**: Single JSON document (object or array) or newline-delimited JSON (`*.ndjson` / `*.jsonl`) automatically wrapped into a top-level array. Uses `serde_json` with `preserve_order`.
2. **YAML (`yaml`)**: Multi-document or single-document YAML 1.2 via `serde-saphyr` with configurable depth/alias limits. Multi-document streams (`---`) bind as an array of documents.
3. **CSV / TSV (`csv`)**: Auto-detects delimiter (`,`, `\t`, `;`, `|`), header presence, and BOM. Performs safe per-column type sniffing (`int`, `float`, `bool`, `null`, `string`) with an opt-out `raw_strings: true` toggle so identifiers like `"00421"` aren't corrupted.
4. **HTML Tables (`html-table`)**: Uses `scraper` to discover all `<table>` elements in pasted/uploaded HTML (or fetched URLs in native mode). Handles `<caption>`, `<thead>`/`<th>` headers, `colspan`/`rowspan` normalization, and lets the user pick a specific table index or ingest all tables as named datasets.
5. **SQL Query (`sql`)**:
   - **Native (`temple8`)**: Bundled `rusqlite` for local `.sqlite`/`.db` files (read-only by default via `SQLITE_OPEN_READ_ONLY` for safety), plus optional feature-gated `sqlx` connectors for PostgreSQL/MySQL and an in-memory SQLite mode that can even load CSV/JSON into temp tables for SQL pre-aggregation.
   - **WASM / PWA**: Uses `sql.js` (SQLite compiled to WASM) in the browser to execute read-only `SELECT` queries against dropped `.sqlite`/`.db` files, returning JSON row arrays into `temple8-wasm` with the exact same `Dataset` contract.
6. **TOML (`toml`)**: Trivial pure-Rust addition via the `toml` crate for config/manifest reporting.

**Multi-Source Data Binding (`DataContext`):**

- A report often combines multiple inputs (e.g., `sales.csv` bound as `sales`, `targets.yaml` bound as `targets`, and a SQL query bound as `summary`).
- Each ingested source gets a sanitized identifier (`[a-zA-Z_][a-zA-Z0-9_]*`) in the root `DataContext` object, alongside a built-in `_meta` namespace (`_meta.generated_at`, `_meta.sources`, `_meta.dialect`, `_meta.title`).
- Single-source quick mode automatically aliases the primary dataset at both its name and `data` (or `rows` for tabular arrays) so templates stay concise.

---

### Stage 2: Schema Inference & Statistical Profiling (`temple8-schema`)

Given a `DataContext`, `temple8-schema` produces a **`SchemaReport`**:

1. **Structural JSON Schema (Draft 2020-12)**:
   - Infers `type` (`object`, `array`, `string`, `integer`, `number`, `boolean`, `null`), union types (`["string", "null"]` or `anyOf` for heterogeneous arrays), `properties` (order-preserved), `required` (keys present in 100% of observed objects), and `items` (merged schema across array elements).
2. **Statistical & Semantic Profile (`x-temple8`)**:
   - **Tabular / Array nodes**: `row_count`, `is_uniform_table` (boolean indicating whether all items are flat objects suitable for Markdown tables/charts).
   - **Numeric fields**: `min`, `max`, `mean`, `sum`, `null_count`, `is_monotonic`.
   - **String fields**: `min_len`, `max_len`, `distinct_count` (exact up to 1,000, approximate beyond), `top_values` (up to 8 most frequent values with counts when low-cardinality — ideal for categorical grouping & charts), and `semantic_format` (`date`, `date-time`, `email`, `uri`, `currency`, `percent`, `uuid`, `markdown`).
   - **Privacy-Safe Sample Rows**: Bounded sample (default 3 representative rows, with optional PII redaction toggle before sending to an external LLM).
3. **Compact LLM-Ready `SchemaReport` Formatter**:
   - Serializes the inferred schema + stats + sample rows into a token-efficient Markdown summary (~300–1,200 tokens even for a 50,000-row CSV) that gives the agent exact field paths, types, nullability, and value ranges without overflowing context windows.

---

### Stage 3: Portable Template IR (`temple8-ir`) & Dialect Swapping

To allow swapping template languages at will without needing every engine's exotic features, `temple8-ir` defines a clean, strictly typed AST for the portable common subset:

#### `t8ir` Node Model

```rust
pub enum Node {
    Text(String),
    Print { expr: Expr, span: Span },
    If {
        branches: Vec<(Expr, Vec<Node>)>, // if / else-if pairs
        else_body: Option<Vec<Node>>,
        span: Span,
    },
    For {
        item: String,
        index: Option<String>,            // portable 0-based / 1-based loop index
        iter: Expr,
        body: Vec<Node>,
        empty_body: Option<Vec<Node>>,    // rendered when collection is empty
        span: Span,
    },
    Let { name: String, expr: Expr, span: Span },
    Comment(String),
    Raw(String),                          // pass-through literal (critical for Markdown2 blocks)
    Opaque {                              // lossless escape hatch for non-portable engine features
        dialect: Dialect,
        raw: String,
        reason: String,
        span: Span,
    },
}
```

#### Portable Expression & Filter Standard Library

- **Expressions**: Dotted/indexed paths (`sales.items[0].revenue`), literals (`string`, `int`, `float`, `bool`, `null`), unary (`not`, `-`), binary (`==`, `!=`, `<`, `<=`, `>`, `>=`, `and`, `or`, `+`, `-`, `*`, `/`), and chained filter pipes (`value | filter(arg1, arg2)`).
- **Portable Filters** (implemented identically in MiniJinja, Handlebars helpers, Liquid filters, and the `t8ir` evaluator):
  - **Text**: `upper`, `lower`, `title`, `trim`, `truncate(n)`, `replace(a, b)`, `default(fallback)`, `escape_md`, `escape_html`
  - **Numbers & Formatting**: `round(digits)`, `number(decimals)`, `currency(symbol)`, `percent(decimals)`
  - **Collections & Aggregation**: `length`, `first`, `last`, `join(sep)`, `sort_by(field)`, `reverse`, `take(n)`, `where(field, value)`, `pluck(field)`, `sum(field?)`, `avg(field?)`, `min(field?)`, `max(field?)`, `group_by(field)`
  - **Data & Markdown2**: `json` (compact JSON — essential for embedding data inside Markdown2 `<<<PLOTLY` / `<<<VEGA` blocks!), `json_pretty`, `date(fmt)`

#### Dialect Translation Matrix

| Construct     | Jinja2 / MiniJinja                          | Handlebars                                | Liquid                                      | Mustache (Strict)                                           |
| :------------ | :------------------------------------------ | :---------------------------------------- | :------------------------------------------ | :---------------------------------------------------------- |
| Interpolation | `{{ row.name }}`                            | `{{row.name}}`                            | `{{ row.name }}`                            | `{{row.name}}`                                              |
| Filter pipe   | `{{ row.total \| currency("$") }}`          | `{{currency row.total "$"}}`              | `{{ row.total \| currency: "$" }}`          | _(Warn: filters unsupported; pre-compute or keep `Opaque`)_ |
| Conditional   | `{% if x > 0 %}...{% else %}...{% endif %}` | `{{#if (gt x 0)}}...{{else}}...{{/if}}`   | `{% if x > 0 %}...{% else %}...{% endif %}` | `{{#x}}...{{/x}}` _(truthy only; complex expr flagged)_     |
| Loop          | `{% for r in rows %}...{% endfor %}`        | `{{#each rows as \|r\|}}...{{/each}}`     | `{% for r in rows %}...{% endfor %}`        | `{{#rows}}...{{/rows}}`                                     |
| Empty loop    | `{% else %}No rows{% endfor %}`             | `{{else}}No rows{{/each}}`                | `{% else %}No rows{% endfor %}`             | `{{^rows}}No rows{{/rows}}`                                 |
| Raw block     | `{% raw %}...{% endraw %}`                  | `\{{...}}` / `{{{{raw}}}}...{{{{/raw}}}}` | `{% raw %}...{% endraw %}`                  | _(No native raw; delimiter escape)_                         |
| Comment       | `{# note #}`                                | `{{! note }}`                             | `{% comment %}note{% endcomment %}`         | `{{! note }}`                                               |

**Non-Portable Feature Handling:**

- When parsing a user-edited template that uses an engine-specific feature (e.g., Jinja macros/inheritance `{% extends %}`, Handlebars partials with dynamic hash params, or Liquid `capture`), the parser wraps it in `Node::Opaque { dialect, raw, reason }` rather than failing or silently dropping code.
- Swapping dialects produces a `TranspileResult { source, diagnostics }` where every `Opaque` node or Mustache limitation is surfaced clearly in the UI's **Portability Drawer** with one-click suggestions.

#### Static Schema Validator (`temple8-ir::validate`)

Before rendering, `validate(&ir, &schema_report)` walks the AST with a lexical scope stack (including loop variables and `let` bindings) and emits span-accurate diagnostics:

- **Error:** Unknown root binding or property path (with Levenshtein "did you mean `revenue`?" quick-fix suggestion).
- **Error:** Iterating (`for`) over a field inferred as non-array/non-object.
- **Warning:** Interpolating a nullable field (`null_count > 0`) without a `default(...)` filter or `if` guard.
- **Warning:** Applying a numeric filter (`currency`, `round`, `sum`) to a string-typed field.
- **Info:** Unused high-signal fields from the dataset (helpful prompt for authors).

---

### Stage 4: Agentic Report Co-Author (`temple8-agent` + `genai`)

Powered natively by **`genai = "0.7"`**, the agent is structured as a bounded, deterministic, tool-using loop rather than a single blind text completion:

1. **Inputs to the Agent**:
   - Compact `SchemaReport` (JSON Schema + stats + bounded sample rows).
   - User requirements (e.g., _"Executive Q4 sales report with KPI callouts, regional revenue bar chart in Markdown2 Vega-Lite, and a top-10 deals table sorted by value"_).
   - Target template dialect (`jinja`, `handlebars`, `liquid`, `mustache`) and target output format (`markdown2`, `html`).
   - Current template source (when refining an existing report).
2. **Agent Toolset (`genai::chat::Tool`)**:
   - `inspect_schema(path)`: Drill into a nested object/array schema and top-K values.
   - `sample_rows(source, limit, offset)`: Fetch a few concrete rows (capped at 10) to verify formatting edge cases.
   - `validate_template(dialect, source)`: Parses into `t8ir` and runs `temple8-ir::validate` against the `SchemaReport`, returning exact line/column diagnostics.
   - `test_render(dialect, source, output_format)`: Executes the template against the active dataset (or bounded sample), checks for runtime render errors, and—when `output_format == "markdown2"`—runs Markdown2 syntax/block-fence validation.
   - `propose_template(dialect, source, summary)`: Emits the final verified template and concise rationale.
3. **Self-Repair Loop**:
   - The orchestrator runs up to `max_iterations` (default `5`) tool rounds. If `validate_template` or `test_render` returns errors, the exact diagnostics are returned to the model so it fixes field typos, null guards, or broken Markdown2 `<<<TOKEN` fences automatically before the user ever sees a broken preview.
4. **Human-in-the-Loop UX**:
   - Agent output streams live via SSE into the **Agent Drawer**.
   - Proposed template edits are shown as a **Monaco side-by-side Diff** with **Accept**, **Reject**, or **Iterate** actions—never silently overwriting manual edits.
5. **Privacy & Safety**:
   - Clear UI indicator showing whether an external LLM provider is active vs. local Ollama vs. Offline mode.
   - Optional **Schema-Only Mode** (sends zero sample data rows—only structural schema and aggregate types—for sensitive datasets).

---

### Stage 5: Output Renderers & Markdown2 Integration (`temple8-render`)

Built behind an extensible `OutputRenderer` trait:

```rust
pub trait OutputRenderer: Send + Sync {
    fn id(&self) -> &'static str;                  // "markdown2", "html", "text"
    fn file_extension(&self) -> &'static str;      // "md", "html", "txt"
    fn mime_type(&self) -> &'static str;
    fn finalize(&self, rendered_body: &str, options: &OutputOptions) -> Result<OutputArtifact, RenderError>;
}
```

1. **Markdown2 (`markdown2` — Primary Focus)**:
   - Templates generate standard CommonMark + GFM + Markdown2 opaque blocks (`<<<VEGA type="application/vnd.vegalite.v5+json" ... VEGA`, `<<<MERMAID ... MERMAID`, `<<<PLOTLY ... PLOTLY`, `<<<CALC ... CALC`, `<<<STYLE type="text/css" ... STYLE`).
   - **Live Preview**: The web UI mounts the rendered output via `@markdown2/marked`'s `mount(container, source, { permissions })`, inheriting Temple8's active ThemeCAD theme and Markdown2's fail-closed permission model.
   - **Export**: Save `.md` (raw Markdown2), standalone `.html` (compiled with embedded Markdown2 styles/viewer), or copy to clipboard.
2. **HTML (`html` — Primary Focus)**:
   - Templates generate HTML fragments or full documents.
   - **Live Preview**: Rendered inside a sandboxed `<iframe sandbox="allow-scripts">` (scripts opt-in toggle, off by default) with optional ThemeCAD stylesheet injection and print-preview mode (`@media print` pagination).
   - **Export**: Standalone `.html` file (with optional inlined CSS) or HTML fragment.
3. **Future Extensibility**:
   - Adding **Plain Text**, **LaTeX**, **PDF** (via browser Print-to-PDF or optional headless Chromium), or **JSON/CSV** requires only implementing `OutputRenderer` and registering it in `OutputRegistry`.

---

## 6. Web UI & Monaco Editor Architecture

The React 19 + TypeScript + Vite + Tailwind v4 + ThemeCAD studio follows `Tools/docs/standards.md` (§2 & §3):

### Workspace Layout (3-Pane Adaptive Studio)

```text
┌──────────────────────────────────────────────────────────────────────────────┐
│ [Logo] Temple8  [Cognotik Tools ↗] │ [Open/Save .t8proj] [Samples ▾]        │
│   [Dialect: Jinja2 ▾] [Output: Markdown2 ▾] │ [Theme ▾] [Docs ▾] [● Local] [?]│
├──────────────────────┬─────────────────────────────┬─────────────────────────┤
│  LEFT: Data & Schema │  CENTER: Template Editor    │  RIGHT: Live Preview    │
│  ┌────────────────┐  │  ┌───────────────────────┐  │  ┌───────────────────┐  │
│  │ Sources (+Add) │  │  │ Monaco Editor         │  │  │ [Rendered] [Raw]  │  │
│  │ • sales.csv    │  │  │  • Syntax highlight   │  │  │                   │  │
│  │ • targets.yaml │  │  │  • Schema IntelliSense│  │  │  Markdown2 Live   │  │
│  │ • query.sql    │  │  │  • Hover stats/types  │  │  │  View (mount())   │  │
│  ├────────────────┤  │  │  • Live error markers │  │  │  or Sandboxed     │  │
│  │ Schema Tree    │  │  ├───────────────────────┤  │  │  HTML iframe      │  │
│  │ ▾ sales (142)  │  │  │ Diagnostics / Swap    │  │  │                   │  │
│  │   region (str) │  │  │ Warnings (0 errors)   │  │  ├───────────────────┤  │
│  │   rev (num)    │  │  ├───────────────────────┤  │  │ [Export .md/.html]│  │
│  │   [+ Insert]   │  │  │ Agent Co-Author Drawer│  │  └───────────────────┘  │
│  └────────────────┘  │  │ "Add a regional chart"│  │                         │
│                      │  └───────────────────────┘  │                         │
└──────────────────────┴─────────────────────────────┴─────────────────────────┘
```

### Monaco Editor Deep Integration

- **100% Offline Bundling**: Configured with Vite `?worker` loaders (`EditorWorker`, `JsonWorker`, `HtmlWorker`) so zero network requests are made at runtime.
- **Custom Monarch Grammars**: Dedicated tokenizers for `temple8-jinja`, `temple8-handlebars`, `temple8-liquid`, and `temple8-mustache` that highlight template tags _on top of_ Markdown/Markdown2 (`<<<TOKEN`) or HTML host syntax.
- **Schema-Driven IntelliSense (`CompletionItemProvider`)**:
  - Triggered on `{{ `, `.`, `|`, and `{% for x in `.
  - Walks the active `SchemaReport` and lexical loop scope to suggest valid field paths, showing inferred type, nullability, and example values in the completion detail pane.
  - Suggests all **Temple8 Portable Filters** with parameter snippets (e.g., `currency("${1:$}")`) and documentation.
- **Inline Hover (`HoverProvider`)**: Hovering over `sales.revenue` displays a rich tooltip with JSON Schema type, min/max/mean, null rate, and 3 sample values.
- **Click-to-Insert**: Clicking any field or table in the **Schema Explorer** inserts a dialect-appropriate expression, table loop, or Markdown2 chart snippet at the Monaco cursor.
- **Theme Synchronization**: Dynamically registers a Monaco theme mapped from the active ThemeCAD CSS tokens (`--color-canvas`, `--color-surface-1`, `--color-text`, `--color-brand`, `--color-accent-2`) whenever the user switches among the 13 Cognotik themes.

---

## 7. Local Rust Server API & CLI Specification

### CLI (`temple8`)

```sh
# Launch local web studio (opens browser, embeds web UI, enables genai + native SQL)
temple8 serve --port 7890 [--open] [--project report.t8proj.json]

# Infer JSON Schema + statistical profile from one or more inputs
temple8 infer sales.csv --format json-schema|report-md --out schema.json

# Headless deterministic render (CI/CD friendly, non-zero exit on schema/render errors)
temple8 render --template report.j2 --dialect jinja \
  --data sales=sales.csv --data targets=targets.yaml \
  --output-format markdown2 --out report.md [--strict]

# Swap template dialect via t8ir with portability report
temple8 convert report.j2 --from jinja --to handlebars --out report.hbs

# Validate a template statically against inferred schema
temple8 validate report.j2 --data sales=sales.csv --dialect jinja

# Agentic template generation from CLI (via genai; respects OPENAI_API_KEY / ANTHROPIC_API_KEY / GEMINI_API_KEY / OLLAMA_HOST)
temple8 agent --data sales=sales.csv --dialect jinja --output-format markdown2 \
  --model gemini-2.5-pro --prompt "Executive summary with KPI table and regional Vega-Lite chart" \
  --out report.j2
```

### Local HTTP + SSE API (`temple8 serve` on `127.0.0.1:7890`)

- `GET /api/health` — Version, capabilities (`genai_providers`, `sql_drivers`, `fast_genson`), and CORS headers restricted to `localhost` / `https://temple8.cognotik.com` (for PWA pairing).
- `POST /api/ingest` — Upload or reference local files / run read-only SQL queries; returns `Dataset` metadata + `SchemaReport`.
- `POST /api/schema/infer` — Re-infer schema & profile for a multi-source `DataContext`.
- `POST /api/template/validate` — Parse to `t8ir` and run static schema validation; returns span-based diagnostics.
- `POST /api/template/convert` — Transpile between dialects via `t8ir`; returns converted source + portability diagnostics.
- `POST /api/template/synthesize` — Offline deterministic starter-template generation from `SchemaReport`.
- `POST /api/render` — Bind `DataContext` + render via selected engine + finalize via `OutputRenderer`; returns rendered document, timing, and diagnostics.
- `POST /api/agent/stream` — SSE stream (`token`, `tool_call`, `tool_result`, `validation`, `proposal`, `error`, `done`) driving the `genai` self-repairing agent loop.
- `GET /api/agent/providers` — Lists configured/available `genai` providers & models without exposing raw API keys.

---

## 8. Key Rust & Web Dependencies

### Rust Workspace Dependencies

- **Serialization & Formats**: `serde`, `serde_json` (`features = ["preserve_order"]`), `serde-saphyr` (YAML 1.2), `csv`, `scraper` (HTML table extraction), `toml`.
- **SQL (Native, feature-gated)**: `rusqlite` (`features = ["bundled"]`), optional `sqlx` (`postgres`, `mysql`).
- **Schema Inference**: Pure-Rust `temple8-schema` (default, WASM-safe); optional native `genson-rs` / `genson-core` behind `fast-genson` feature flag.
- **Template Engines**: `minijinja`, `handlebars`, optional native `liquid`.
- **Agentic AI (Native)**: `genai = "0.7"`, `futures`, `tokio` (`features = ["full"]`).
- **Server & CLI**: `axum = "0.8"`, `tower-http`, `clap = "4.5"`, `tracing`, `tracing-subscriber`, `anyhow`, `thiserror`.
- **WASM Bridge**: `wasm-bindgen`, `serde-wasm-bindgen`, `console_error_panic_hook`.

### Web UI Dependencies

- **Framework & Build**: `react` 19, `react-dom`, `typescript`, `vite`, `vite-plugin-pwa`, `tailwindcss` v4.
- **Editor**: `monaco-editor` (offline `?worker` bundle).
- **Rendering**: `@markdown2/marked` / `@markdown2/core` (from `Tools/tools/Markdown2` or published package).
- **WASM SQLite (PWA)**: `sql.js` (lazy-loaded only when a user opens a `.sqlite`/`.db` file in standalone PWA mode).
- **Theming**: ThemeCAD (`.themecad/themecad.mjs` solving `theme.themecad.js`).

---

## 9. Deployment, Infrastructure & Cognotik Portal Integration

Following `Tools/docs/standards.md` (§1, §3, §9):

- **Portal Metadata**: `entry.json`, `logo.svg` (`512x512`), `favicon.svg` (`64x64`), raster icon quartet (`favicon-32.png`, `apple-touch-icon.png`, `icon-192.png`, `icon-512.png`, `maskable-512.png`), `README.md`, and `COGNOTIK.md`.
- **Standalone PWA Hosting**: `terraform/` provisioning S3 + CloudFront + ACM + Route53 for `https://temple8.cognotik.com` with idempotent `deploy.sh`.
- **Native CLI Distribution**: `install.sh` + GitHub Actions release matrix building static binaries for Linux (`x86_64`, `aarch64`), macOS (`arm64`, `x86_64`), and Windows (`x86_64`).
- **Unified Quality Gate**: `scripts/check.mjs` running `cargo fmt --check`, `cargo clippy --all-targets`, `cargo test`, `wasm-pack build` check, `tsc --noEmit`, `eslint`, `vitest`, and `vite build` (both PWA and server modes).

---

## 10. Phased Implementation Roadmap

### Phase 1: Core Pipeline, Ingestion & Schema Engine (Foundation)

- Scaffold Cargo workspace (`temple8-core`, `temple8-ingest`, `temple8-schema`, `temple8-ir`, `temple8-render`, `temple8-wasm`, `temple8-cli`).
- Implement `DataSourcePlugin` registry with JSON, NDJSON, YAML (`serde-saphyr`), CSV/TSV (with type sniffing), and HTML table (`scraper`) plugins.
- Implement pure-Rust `temple8-schema` (Draft 2020-12 JSON Schema + `x-temple8` statistical & semantic profiler + compact `SchemaReport` formatter).
- Unit & snapshot tests covering messy CSVs, nested JSON, YAML 1.2 edge cases, multi-table HTML, and schema merging.

### Phase 2: Portable Template IR (`t8ir`), Engines & Output Renderers

- Implement `t8ir` AST, portable filter standard library, and bidirectional codecs for **Jinja2/MiniJinja**, **Handlebars**, **Mustache**, and **Liquid**.
- Implement `temple8-ir::validate` static schema checker with span-accurate diagnostics and quick-fix suggestions.
- Implement `temple8-render` engines (`minijinja`, `handlebars`, `ir_eval`, optional native `liquid`) and `OutputRenderer`s (`markdown2`, `html`).
- Implement offline deterministic starter-template synthesizer (`temple8-ir::synthesize`).
- Wire `temple8-cli` subcommands (`infer`, `render`, `convert`, `validate`) and `temple8-wasm` bindings; verify `wasm32-unknown-unknown` compilation and parity tests across all dialects.

### Phase 3: Dual-Mode Web Studio, Monaco Editor & Markdown2 Preview

- Scaffold React 19 + TypeScript + Vite dual-mode app (`dist/` PWA + `dist-server/` embedded in `temple8 serve` via `build.rs` + Axum).
- Integrate offline Monaco Editor with custom Monarch grammars, `SchemaReport`-driven `CompletionItemProvider`, `HoverProvider`, ThemeCAD token sync, and live validation markers.
- Integrate `@markdown2/marked` (`mount()`) for live Markdown2 preview and sandboxed `<iframe>` for HTML preview.
- Build **Data Source Panel** (drag-and-drop, paste, built-in sample datasets, `sql.js` WASM SQLite runner, native `rusqlite` SQL runner), **Schema Explorer**, dialect switcher with **Portability Drawer**, and `.t8proj.json` save/load + export modal.
- Add Cognotik standard `TopBar`, `AboutModal`, ThemeCAD 13-theme switcher, `logo.svg`, and PWA manifest/Service Worker.

### Phase 4: Agentic Co-Author (`temple8-agent` + `genai`)

- Implement `temple8-agent` using `genai = "0.7"` with multi-provider resolution (OpenAI, Anthropic, Gemini, Ollama, Groq, xAI, DeepSeek, etc.).
- Build the tool-calling self-repair loop (`inspect_schema`, `sample_rows`, `validate_template`, `test_render`, `propose_template`) with SSE streaming (`POST /api/agent/stream`) and `temple8 agent` CLI command.
- Build the **Agent Drawer** UI with streaming progress, tool-call trace inspection, Monaco side-by-side diff review (Accept/Reject/Iterate), Schema-Only privacy toggle, and optional PWA BYOK browser-direct fallback + local host auto-pairing.

### Phase 5: Hardening, Documentation, E2E Demos & Deployment

- Optional native `fast-genson` feature flag and benchmarks on large (>100 MB) NDJSON datasets.
- Complete `docs/` suite (`model.md`, `format.md`, `architecture.md`, `embedding.md`, `onboarding.md`), `README.md`, `COGNOTIK.md`, and `entry.json`.
- Author Playwright E2E test suite & `@cognotik/e2e-demo-kit` narrated demo series covering CSV→Schema→Agent→Dialect Swap→Markdown2 Report workflows.
- Configure `.github/workflows/ci.yml`, `scripts/check.mjs`, `terraform/`, `deploy.sh`, and `install.sh`.

---

## 11. Verification & Quality Strategy

- **Cross-Dialect Equivalence Tests (Rust)**: Golden test suite asserting that a canonical `t8ir` template transpiled into Jinja2, Handlebars, and Liquid renders **byte-for-byte identical** output across all engines for the same `DataContext`.
- **Native ↔ WASM Parity Tests**: Run identical ingestion, schema inference, validation, transpilation, and rendering fixtures in both native Rust (`cargo test`) and `wasm-bindgen-test` / Vitest (`temple8-wasm`).
- **Agent Loop Determinism Tests**: Mock `genai` responses in unit tests to verify the self-repair loop catches intentional field typos, missing null guards, and malformed Markdown2 fences and converges within the iteration budget.
- **Security & Fail-Closed Checks**:
  - Verify YAML alias-bomb protection (`serde-saphyr` parse budget).
  - Verify SQL sources default to read-only (`SQLITE_OPEN_READ_ONLY` / query guard).
  - Verify Markdown2 preview enforces zero-implicit-authority (`mount()` permissions) and HTML preview runs in a sandboxed `<iframe>`.
  - Verify Schema-Only privacy mode strips all sample rows before any LLM request.
- **End-to-End Browser Verification (Playwright)**: Automated tests covering offline PWA boot, drag-and-drop CSV/YAML/HTML ingestion, Monaco schema autocomplete, dialect swap with portability warning, live Markdown2 chart rendering, and local-server mode.
