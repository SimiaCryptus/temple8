#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const outPath = resolve(root, "public", "temple8.wasm");
const rawWasm = resolve(
  root,
  "target",
  "wasm32-unknown-unknown",
  "wasm-release",
  "temple8_wasm.wasm",
);

execFileSync(
  "cargo",
  [
    "build",
    "--profile",
    "wasm-release",
    "--target",
    "wasm32-unknown-unknown",
    "-p",
    "temple8-wasm",
  ],
  { cwd: root, stdio: "inherit" },
);

mkdirSync(dirname(outPath), { recursive: true });
copyFileSync(rawWasm, outPath);

// Optional wasm-opt size pass if installed.
try {
  execFileSync("wasm-opt", ["-Oz", "--enable-bulk-memory", outPath, "-o", outPath], {
    stdio: "inherit",
  });
} catch {
  // wasm-opt not installed; continue with cargo wasm-release output.
}

const kb = (statSync(outPath).size / 1024).toFixed(1);
console.log(`Built ${outPath} (${kb} KiB)`);
