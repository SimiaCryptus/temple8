# Temple8 — System & Crate Architecture

Temple8 follows the Cognotik **Rust + WASM + Dual-Mode PWA + Single-Binary CLI** architecture (Flavor B: Hybrid Studio), writing the entire domain engine once in Rust and compiling it to both a zero-glue WebAssembly module (`temple8.wasm`) and a native CLI binary (`temple8`) with an embedded Web UI.

---

## 1. Eight-Crate Cargo Workspace Topology

Portability between native and `wasm32-unknown-unknown` is enforced strictly at crate boundaries—zero `#[cfg(target_arch = "wasm32")]` gates appear in domain logic:

```text
crates/
├── temple8-core/      # Pure sync types: Dialect, OutputFormat, Dataset, DataContext, Diagnostic, Span
├── temple8-ingest/    # JSON, NDJSON, YAML, CSV/TSV, HTML tables, TOML; optional `sql-sqlite` feature
├── temple8-schema/    # Pure sync JSON Schema Draft 2020-12 inference & x-temple8 statistical profiler
├── temple8-ir/        # Portable IR (t8ir), dialect codecs, Transform DSL (.t8x), 42 filters, validator, synthesizer
├── temple8-render/    # MiniJinja, Handlebars, t8ir/t8x evaluators & document/data output formatters
├── temple8-agent/     # Native-only async LLM co-author loop via `genai` (validate_template + test_render tools)
├── temple8-wasm/      # cdylib + rlib; raw C-ABI linear-memory bridge over pure crates (no native features)
└── temple8-cli/       # Native `temple8` binary: clap CLI + Axum HTTP/SSE server + build.rs embedded UI
```

```mermaid
flowchart TB
    Core[temple8-core]
    Ingest[temple8-ingest]
    Schema[temple8-schema]
    IR[temple8-ir]
    Render[temple8-render]
    Agent[temple8-agent\nNative async + genai]
    Wasm[temple8-wasm\ncdylib -> temple8.wasm]
    Cli[temple8-cli\nclap + axum + build.rs]

    Ingest --> Core
    Schema --> Core
    IR --> Core
    IR --> Schema
    Render --> Core
    Render --> IR
    Agent --> Core
    Agent --> Schema
    Agent --> IR
    Agent --> Render

    Wasm --> Core
    Wasm --> Ingest
    Wasm --> Schema
    Wasm --> IR
    Wasm --> Render

    Cli --> Core
    Cli --> Ingest
    Cli --> Schema
    Cli --> IR
    Cli --> Render
    Cli --> Agent
```

---

## 2. Raw C-ABI WebAssembly Bridge (`temple8-wasm` ↔ `src/engine/wasmClient.ts`)

`temple8-wasm` compiles directly to `wasm32-unknown-unknown` using Cargo's size-optimized `[profile.wasm-release]` (`opt-level = "z"`, `lto = true`, `panic = "abort"`, `strip = true`) plus optional `wasm-opt -Oz`:

- **Exports:** `temple8_alloc`, `temple8_dealloc`, `temple8_last_len`, `temple8_ingest`, `temple8_infer`, `temple8_validate`, `temple8_transpile`, `temple8_synthesize`, `temple8_render`, `temple8_filters`.
- **Browser Loading:** `WasmTemple8Client` prefers `WebAssembly.instantiateStreaming(resp.clone(), imports)` with an `arrayBuffer()` fallback.
- **Node/Vitest Loading:** `WasmTemple8Client.fromBytes(bytes)` enables headless WASM-vs-native parity testing in Vitest without a browser.

---

## 3. Dual-Mode Web UI & Tri-Mode Runtime Client

The React 19 + TypeScript + Tailwind v4 + Monaco Editor studio at the repo root builds into two targets:

| Build Command | Output Dir | Mode | Service Worker | Consumer |
| :--- | :--- | :--- | :--- | :--- |
| `npm run build` | `dist/` | `pwa` | Enabled (`vite-plugin-pwa` Workbox) | CloudFront static PWA (`https://temple8.cognotik.com/`) |
| `npm run build:server` | `dist-server/` | `server` | Disabled (`virtual:pwa-register` → `src/pwa-noop.ts`) | Embedded into `temple8-cli` via `build.rs` |

At runtime, `App.tsx` resolves the active `Temple8Engine` in strict precedence order:
1. **Embedded Server Mode** (`VITE_TEMPLE8_MODE === "server"`): Calls same-origin `/api/*` via `LocalRustTemple8Client("")`.
2. **Paired Local Host Mode** (running on `localhost` / `127.0.0.1` and `http://127.0.0.1:7890/api/health` responds within 900 ms): Pairs automatically with the local Rust CLI daemon.
3. **Standalone Offline WASM Mode** (default on CloudFront and offline): Executes 100% client-side via `WasmTemple8Client("./temple8.wasm")`.

---

## 4. Linkable Documentation Pipeline (`scripts/docs-render.mjs`)

Every Markdown guide under `docs/` is compiled by `scripts/docs-render.mjs` via the `temple8DocsPlugin()` Vite plugin:
- Served live during `vite dev` at `/<slug>.html`, `/<slug>.md`, and `/install.sh`.
- Emitted into both `dist/` (PWA) and `dist-server/` (embedded in `temple8 serve`).
- Uploaded to S3 by `deploy.sh` with explicit `text/markdown; charset=utf-8` (`*.md`) and `text/x-shellscript; charset=utf-8` (`install.sh`) headers.

---

## 5. Build, Validation & Release Pipeline

- **`scripts/build-wasm.mjs`**: Builds `temple8-wasm` (`--profile wasm-release`), copies to `public/temple8.wasm`, runs `wasm-opt` if available.
- **`scripts/check.mjs`** (invoked by `./validate.sh` and `.github/workflows/ci.yml`): Fail-at-end quality gate running `cargo fmt --check`, `cargo clippy -- -D warnings`, `cargo test`, `build-wasm.mjs`, `tsc --noEmit`, Vitest (WASM parity + logger tests), `npm run build`, `npm run build:server`, native `temple8-cli` release build + CLI smoke test, and shell syntax checks.
- **`.github/workflows/release.yml`**: Builds 5 cross-platform release archives with the embedded UI, generates `SHA256SUMS.txt`, and publishes them with `install.sh` and raw `onboarding.md` / `cli.md`.
