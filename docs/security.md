# Temple8 — Security, Sandboxing & Privacy

Temple8 is designed as a **local-first** tool so sensitive operational, financial, or engineering datasets never leave your machine unless you explicitly opt in to an external LLM provider.

---

## 1. Standalone PWA Privacy (Zero Data Exfiltration)

- In Standalone WASM Mode (`https://temple8.cognotik.com/`), all data ingestion, schema inference, template validation, `.t8x` execution, and Markdown2/HTML/data rendering happen **100% inside your browser** via `temple8.wasm`.
- No user files, datasets, or templates are uploaded to any Cognotik server.
- Works completely offline once cached by the Workbox Service Worker.

---

## 2. Template & Transform DSL Sandboxing

- **No Arbitrary Code Execution**: Neither `t8ir`, MiniJinja, Handlebars, nor the `.t8x` Transform DSL can execute shell commands, access environment variables, read arbitrary files, or open network sockets.
- **Pure Functional Filters**: All 42 portable filters operate strictly on in-memory JSON values with deterministic outputs.
- **HTML & Markdown Escaping**: Built-in `escape_html` and `escape_md` filters and sandboxed preview rendering prevent untrusted dataset values from breaking markup structure.

---

## 3. Native CLI & Local Server Boundaries (`temple8 serve`)

- **Loopback-Only by Default**: `temple8 serve` binds to `127.0.0.1:7890` by default. It will not listen on `0.0.0.0` unless you explicitly pass `--host 0.0.0.0`.
- **Read-Only SQLite Ingestion**: Native SQLite queries (`temple8-ingest::sql_native`) open databases with `OpenFlags::SQLITE_OPEN_READ_ONLY` and `PRAGMA query_only = ON`, preventing accidental writes or schema mutations.
- **Zero-Telemetry CLI**: The `temple8` binary makes zero outbound network requests except when you explicitly invoke `temple8 agent` or `POST /api/agent/stream`.

---

## 4. Optional LLM Co-Author Privacy (`--schema-only`)

When you configure an LLM provider (`GEMINI_API_KEY`, `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GROQ_API_KEY`, `DEEPSEEK_API_KEY`, `XAI_API_KEY`, or a local `OLLAMA_HOST`):

- **Schema-Only Mode**: Pass `--schema-only` on the CLI (or toggle **Schema-only mode** in the Agent drawer) to omit sample data rows from LLM prompts. Only field names, types, and aggregate statistics (`min`, `max`, `mean`, `null_count`) are sent.
- **Local-Only AI**: Point `OLLAMA_HOST` at a local Ollama instance to keep even agentic co-authoring 100% offline.
- **Secret Redaction in Diagnostics**: The browser structured logger (`src/logger.ts`) automatically redacts keys matching `api_key`, `token`, `secret`, `password`, `auth`, `bearer`, and `cookie` before storing or exporting diagnostic bundles.

---

## 5. Distribution & Web Security Headers

- **Fail-Closed Checksums**: `install.sh` downloads `SHA256SUMS.txt` from GitHub Releases and verifies the archive SHA-256 digest before extraction, failing closed if the checksum file or entry is missing (unless `--skip-verify` is explicitly passed).
- **Content Security Policy**: Production CloudFront deployments enforce strict security headers including `'wasm-unsafe-eval'` (never broad `'unsafe-eval'`) and `frame-ancestors 'self' https://*.cognotik.com`.
