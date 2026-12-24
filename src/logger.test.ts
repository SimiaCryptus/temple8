import { describe, expect, it } from "vitest";
import {
  buildDiagnosticsReport,
  clearLogs,
  createLogger,
  getRecentLogs,
  setLogLevel,
  summarizeValue,
} from "./logger";

describe("Temple8 structured logger", () => {
  it("redacts sensitive keys and truncates long strings", () => {
    const summarized = summarizeValue({
      api_key: "sk-secret",
      token: "tok-123",
      safe: "ok",
      longText: "x".repeat(400),
    }) as Record<string, unknown>;

    expect(summarized.api_key).toBe("[REDACTED]");
    expect(summarized.token).toBe("[REDACTED]");
    expect(summarized.safe).toBe("ok");
    expect(String(summarized.longText)).toContain("…(400 chars)");
  });

  it("records logs into ring buffer and emits diagnostics JSON", () => {
    clearLogs();
    setLogLevel("debug");
    const log = createLogger("test");
    log.info("hello", { count: 3 });

    const recent = getRecentLogs();
    expect(recent).toHaveLength(1);
    expect(recent[0].scope).toBe("test");
    expect(recent[0].message).toBe("hello");

    const report = JSON.parse(buildDiagnosticsReport({ engineMode: "wasm-pwa" })) as {
      app: string;
      engineMode: string;
      recentLogs: unknown[];
    };
    expect(report.app).toBe("Temple8");
    expect(report.engineMode).toBe("wasm-pwa");
    expect(report.recentLogs).toHaveLength(1);
  });
});
