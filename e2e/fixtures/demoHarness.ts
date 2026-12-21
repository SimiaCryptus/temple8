import { existsSync } from "node:fs";
import path from "node:path";
import {
  createDemoHarness,
  demoClick,
  demoFill,
  demoPressKey,
  demoSelect,
  demoType,
  installDemoCursor,
  type EpisodeContext,
} from "@cognotik/e2e-demo-kit";

export {
  demoClick,
  demoFill,
  demoPressKey,
  demoSelect,
  demoType,
  installDemoCursor,
  type EpisodeContext,
};

export const REPO_ROOT = path.resolve(import.meta.dirname, "..", "..");
export const TEMPLE8_RELEASE_DIR = path.join(REPO_ROOT, "target", "release");
export const TEMPLE8_DEBUG_DIR = path.join(REPO_ROOT, "target", "debug");

export function resolveTemple8BinDir(): string {
  if (existsSync(path.join(TEMPLE8_RELEASE_DIR, "temple8"))) {
    return TEMPLE8_RELEASE_DIR;
  }
  if (existsSync(path.join(TEMPLE8_DEBUG_DIR, "temple8"))) {
    return TEMPLE8_DEBUG_DIR;
  }
  throw new Error(
    `temple8 binary not found in ${TEMPLE8_RELEASE_DIR} or ${TEMPLE8_DEBUG_DIR}. Build it with "cargo build -p temple8-cli".`,
  );
}

export const harness = createDemoHarness({
  projectName: "Temple8",
  brandLabel: "Temple8 · Agentic Data Report Studio",
  repoRoot: REPO_ROOT,
  repoUrl: "https://temple8.cognotik.com/",
  installCmd: "cargo build --release -p temple8-cli && temple8 serve --port 7890",
  defaultTheme: "dark",
  server: {
    rootDir: path.join(REPO_ROOT, "dist"),
    mimeTypes: {
      ".wasm": "application/wasm",
      ".webmanifest": "application/manifest+json; charset=utf-8",
      ".svg": "image/svg+xml",
    },
  },
});

export const {
  DEMO_ROOT,
  SERIES_DIR,
  setupEpisode,
  defineEpisode,
  showIntroSplash,
  showOutroSplash,
  buildSeriesIndex,
} = harness;
