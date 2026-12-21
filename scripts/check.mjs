#!/usr/bin/env node
import { spawnSync } from "node:child_process";

const steps = [
  ["Rust workspace tests", "cargo", ["test", "--workspace", "--offline"]],
  [
    "WASM release build",
    "cargo",
    ["build", "--target", "wasm32-unknown-unknown", "--release", "-p", "temple8-wasm", "--offline"],
  ],
  ["TypeScript typecheck", "npm", ["run", "typecheck"]],
  ["PWA production build", "npm", ["run", "build"]],
  ["Embedded server UI build", "npm", ["run", "build:server"]],
  ["Native CLI binary build", "cargo", ["build", "-p", "temple8-cli", "--offline"]],
];

let failures = 0;
for (const [label, cmd, args] of steps) {
  console.log(`\n==> ${label}: ${cmd} ${args.join(" ")}`);
  const res = spawnSync(cmd, args, { stdio: "inherit" });
  if (res.status !== 0) {
    console.error(`FAIL: ${label} (exit ${res.status})`);
    failures++;
  } else {
    console.log(`PASS: ${label}`);
  }
}

if (failures > 0) {
  console.error(`\n${failures} check(s) failed.`);
  process.exit(1);
}
console.log("\nAll Temple8 checks passed.");
