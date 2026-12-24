# Contributing to Temple8

Thank you for contributing to Temple8!

## Prerequisites

- **Rust** (stable toolchain with `wasm32-unknown-unknown` target, `rustfmt`, and `clippy`):
  ```sh
  rustup target add wasm32-unknown-unknown
  rustup component add rustfmt clippy
  ```
- **Node.js `>= 22.0.0`** and `npm`.
- Optional: `wasm-opt` (from Binaryen) for extra `.wasm` size reduction.

## Local Development

```sh
npm install
npm run build:wasm
npm run dev
```

To run the local Rust CLI studio server with the embedded Web UI:

```sh
npm run build:server
cargo run -p temple8-cli -- serve --port 7890
```

## Quality Gate & Auto-Fix

Before opening a pull request, run the unified quality gate:

```sh
./validate.sh
# equivalent to: node scripts/check.mjs
```

To auto-format Rust code and apply Clippy autofixes:

```sh
./fixup.sh
```

## Documentation

Linkable HTML and raw Markdown docs live in `docs/` and are compiled automatically by `scripts/docs-render.mjs` during `vite dev`, `npm run build`, and `npm run build:server`. Update the relevant guide whenever you add CLI flags, filters, dialects, or API endpoints.
