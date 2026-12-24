export type LogLevel = "silent" | "error" | "warn" | "info" | "debug";

const LEVEL_RANK: Record<LogLevel, number> = {
  silent: 0,
  error: 1,
  warn: 2,
  info: 3,
  debug: 4,
};

const STORAGE_KEY = "temple8-log-level";
const MAX_RING_ENTRIES = 250;
const SECRET_KEY_RE = /(api[_-]?key|token|secret|password|auth|bearer|cookie)/i;

export interface LogEntry {
  ts: string;
  level: Exclude<LogLevel, "silent">;
  scope: string;
  message: string;
  data?: unknown;
}

const ringBuffer: LogEntry[] = [];
const listeners = new Set<(level: LogLevel) => void>();

function isValidLevel(v: unknown): v is LogLevel {
  return (
    v === "silent" ||
    v === "error" ||
    v === "warn" ||
    v === "info" ||
    v === "debug"
  );
}

function resolveInitialLevel(): LogLevel {
  if (typeof window !== "undefined") {
    try {
      const params = new URLSearchParams(window.location.search);
      const q = params.get("log");
      if (isValidLevel(q)) return q;
      if (params.has("debug")) return "debug";
    } catch {
      // ignore URL parsing errors
    }
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (isValidLevel(saved)) return saved;
    } catch {
      // ignore storage errors
    }
  }
  return import.meta.env?.DEV ? "debug" : "info";
}

let currentLevel: LogLevel = resolveInitialLevel();

export function getLogLevel(): LogLevel {
  return currentLevel;
}

export function setLogLevel(level: LogLevel): void {
  currentLevel = level;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STORAGE_KEY, level);
    } catch {
      // ignore storage errors
    }
  }
  for (const fn of listeners) fn(level);
}

export function onLogLevelChange(fn: (level: LogLevel) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function summarizeValue(val: unknown, depth = 0): unknown {
  if (val === null || val === undefined) return val;
  if (typeof val === "string") {
    return val.length > 300 ? `${val.slice(0, 300)}…(${val.length} chars)` : val;
  }
  if (typeof val === "number" || typeof val === "boolean") return val;
  if (val instanceof Uint8Array) return `Uint8Array(${val.byteLength})`;
  if (val instanceof Error) return { name: val.name, message: val.message };
  if (depth >= 3) return "[max depth]";
  if (Array.isArray(val)) {
    const items = val.slice(0, 20).map((v) => summarizeValue(v, depth + 1));
    if (val.length > 20) items.push(`…(${val.length - 20} more)`);
    return items;
  }
  if (typeof val === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>).slice(0, 25)) {
      out[k] = SECRET_KEY_RE.test(k) ? "[REDACTED]" : summarizeValue(v, depth + 1);
    }
    return out;
  }
  return String(val);
}

export function getRecentLogs(): readonly LogEntry[] {
  return ringBuffer;
}

export function clearLogs(): void {
  ringBuffer.length = 0;
}

function record(
  level: Exclude<LogLevel, "silent">,
  scope: string,
  message: string,
  data?: unknown,
): void {
  if (LEVEL_RANK[currentLevel] < LEVEL_RANK[level]) return;
  const entry: LogEntry = {
    ts: new Date().toISOString(),
    level,
    scope,
    message,
    ...(data !== undefined ? { data: summarizeValue(data) } : {}),
  };
  ringBuffer.push(entry);
  if (ringBuffer.length > MAX_RING_ENTRIES) {
    ringBuffer.splice(0, ringBuffer.length - MAX_RING_ENTRIES);
  }
  const prefix = `[temple8:${scope}]`;
  const args = data !== undefined ? [prefix, message, entry.data] : [prefix, message];
  if (level === "error") console.error(...args);
  else if (level === "warn") console.warn(...args);
  else if (level === "info") console.info(...args);
  else console.debug(...args);
}

export interface ScopedLogger {
  error(message: string, data?: unknown): void;
  warn(message: string, data?: unknown): void;
  info(message: string, data?: unknown): void;
  debug(message: string, data?: unknown): void;
}

export function createLogger(scope: string): ScopedLogger {
  return {
    error: (msg, data) => record("error", scope, msg, data),
    warn: (msg, data) => record("warn", scope, msg, data),
    info: (msg, data) => record("info", scope, msg, data),
    debug: (msg, data) => record("debug", scope, msg, data),
  };
}

export function buildDiagnosticsReport(extra: Record<string, unknown> = {}): string {
  const payload = {
    app: "Temple8",
    version: typeof __APP_VERSION__ !== "undefined" ? __APP_VERSION__ : "0.1.0",
    mode: import.meta.env?.VITE_TEMPLE8_MODE ?? "pwa",
    logLevel: currentLevel,
    timestamp: new Date().toISOString(),
    userAgent: typeof navigator !== "undefined" ? navigator.userAgent : "node",
    online: typeof navigator !== "undefined" ? navigator.onLine : true,
    ...(summarizeValue(extra) as Record<string, unknown>),
    recentLogs: ringBuffer.slice(-50),
  };
  return JSON.stringify(payload, null, 2);
}
