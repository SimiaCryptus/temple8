#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const failFast = args.includes("--fail-fast");
const cliBin = resolve(
  root,
  "target",
  "release",
  process.platform === "win32" ? "temple8.exe" : "temple8",
);

const steps = [
  { name: "rust-fmt", cmd: "cargo", argv: ["fmt", "--all", "--", "--check"] },
  {
    name: "rust-clippy",
    cmd: "cargo",
    argv: ["clippy", "--workspace", "--all-targets", "--", "-D", "warnings"],
  },
  { name: "rust-test", cmd: "cargo", argv: ["test", "--workspace"] },
  { name: "wasm-build", cmd: "node", argv: ["scripts/build-wasm.mjs"] },
  { name: "docs-render", cmd: "node", argv: ["scripts/docs-render.mjs"] },
  { name: "web-typecheck", cmd: "npm", argv: ["run", "typecheck"] },
  { name: "vitest-unit-and-wasm", cmd: "npm", argv: ["run", "test"] },
  { name: "web-build-pwa", cmd: "npm", argv: ["run", "build"] },
  { name: "web-build-server", cmd: "npm", argv: ["run", "build:server"] },
  {
    name: "cli-release-build",
    cmd: "cargo",
    argv: ["build", "--release", "-p", "temple8-cli"],
    env: { ...process.env, TEMPLE8_DIST_DIR: resolve(root, "dist-server") },
  },
  { name: "cli-smoke", cmd: cliBin, argv: ["--help"] },
  { name: "shell-syntax", cmd: "bash", argv: ["-n", "validate.sh", "fixup.sh", "deploy.sh"] },
  { name: "install-syntax", cmd: "sh", argv: ["-n", "install.sh"] },
];

const results = [];
let failed = false;

for (const step of steps) {
  const t0 = Date.now();
  console.log(`\n==> [${step.name}] ${step.cmd} ${step.argv.join(" ")}`);
  const res = spawnSync(step.cmd, step.argv, {
    cwd: root,
    stdio: "inherit",
    env: step.env ?? process.env,
    shell: process.platform === "win32" && step.cmd === "npm",
  });
  const ok = res.status === 0;
  results.push({ name: step.name, ok, status: res.status, ms: Date.now() - t0 });
  if (!ok) {
    failed = true;
    if (failFast) break;
  }
}

mkdirSync(resolve(root, "reports"), { recursive: true });
writeFileSync(
  resolve(root, "reports", "check-summary.json"),
  JSON.stringify({ ok: !failed, timestamp: new Date().toISOString(), results }, null, 2),
);

console.log("\n=== Temple8 Check Summary ===");
for (const r of results) {
  console.log(`  ${r.ok ? "PASS" : "FAIL"}  ${r.name} (${r.ms}ms)`);
}
process.exit(failed ? 1 : 0);
