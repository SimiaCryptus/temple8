import { useEffect, useState } from "react";
import { Check, Copy, ExternalLink, X } from "lucide-react";
import {
  buildDiagnosticsReport,
  getLogLevel,
  setLogLevel,
  type LogLevel,
} from "../logger";

interface AboutModalProps {
  open: boolean;
  onClose: () => void;
  engineMode: "local-rust" | "wasm-pwa";
  theme: string;
}

const LOG_LEVELS: LogLevel[] = ["silent", "error", "warn", "info", "debug"];

export function AboutModal({ open, onClose, engineMode, theme }: AboutModalProps) {
  const [copied, setCopied] = useState(false);
  const [logLevel, setLogLevelState] = useState<LogLevel>(() => getLogLevel());

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleLogLevelChange = (next: LogLevel) => {
    setLogLevel(next);
    setLogLevelState(next);
  };

  const copyDiagnostics = async () => {
    const report = buildDiagnosticsReport({ engineMode, theme });
    await navigator.clipboard.writeText(report);
    setCopied(true);
    setTimeout(() => setCopied(false), 1400);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="about-temple8-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-xl border p-5 space-y-4 shadow-2xl text-sm"
        style={{
          background: "var(--color-surface-1)",
          borderColor: "var(--color-border)",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-3">
            <img src="./favicon.svg" alt="Temple8" className="w-9 h-9" />
            <div>
              <h2 id="about-temple8-title" className="text-base font-bold">
                Temple8 <span className="text-xs font-normal opacity-70">v0.1.0</span>
              </h2>
              <p className="text-xs" style={{ color: "var(--color-text-muted)" }}>
                Local-first, agent-assisted data report &amp; transformation studio
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded hover:bg-white/10 cursor-pointer"
            aria-label="Close About dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs leading-relaxed" style={{ color: "var(--color-text-muted)" }}>
          Runs 100% locally in your browser via WebAssembly (or paired with the native{" "}
          <code>temple8</code> Rust binary for read-only SQLite queries and multi-provider{" "}
          <code>genai</code> agentic authoring). No user files are uploaded unless you
          explicitly invoke an external LLM provider.
        </p>

        <div className="grid grid-cols-2 gap-2 text-xs">
          <a
            href="https://tools.cognotik.com"
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-between px-2.5 py-1.5 rounded border"
            style={{ borderColor: "var(--color-border)" }}
          >
            Cognotik Tools <ExternalLink className="w-3 h-3" />
          </a>
          <a
            href="https://tools.cognotik.com/companion/temple8/"
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-between px-2.5 py-1.5 rounded border"
            style={{ borderColor: "var(--color-border)" }}
          >
            Companion Page <ExternalLink className="w-3 h-3" />
          </a>
          <a
            href="https://github.com/SimiaCryptus/Temple8"
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-between px-2.5 py-1.5 rounded border"
            style={{ borderColor: "var(--color-border)" }}
          >
            Source Code (GitHub) <ExternalLink className="w-3 h-3" />
          </a>
          <a
            href="https://github.com/SimiaCryptus/Temple8/issues"
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-between px-2.5 py-1.5 rounded border"
            style={{ borderColor: "var(--color-border)" }}
          >
            Report an Issue <ExternalLink className="w-3 h-3" />
          </a>
          <a
            href="./onboarding.html"
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-between px-2.5 py-1.5 rounded border"
            style={{ borderColor: "var(--color-border)" }}
          >
            Agent Onboarding <ExternalLink className="w-3 h-3" />
          </a>
          <a
            href="./cli.html"
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-between px-2.5 py-1.5 rounded border"
            style={{ borderColor: "var(--color-border)" }}
          >
            CLI &amp; HTTP API Docs <ExternalLink className="w-3 h-3" />
          </a>
          <a
            href="https://tools.cognotik.com/tools/Temple8/demo/series/"
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-between px-2.5 py-1.5 rounded border"
            style={{ borderColor: "var(--color-border)" }}
          >
            Demo Series <ExternalLink className="w-3 h-3" />
          </a>
          <a
            href="https://md2.cognotik.com"
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-between px-2.5 py-1.5 rounded border"
            style={{ borderColor: "var(--color-border)" }}
          >
            Markdown2 <ExternalLink className="w-3 h-3" />
          </a>
        </div>

        {/* Runtime & Diagnostics */}
        <div
          className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t text-xs"
          style={{ borderColor: "var(--color-border)" }}
        >
          <div className="flex items-center gap-2">
            <label htmlFor="temple8-log-level" style={{ color: "var(--color-text-muted)" }}>
              Log level:
            </label>
            <select
              id="temple8-log-level"
              value={logLevel}
              onChange={(e) => handleLogLevelChange(e.target.value as LogLevel)}
              className="px-2 py-1 rounded border text-xs"
              style={{
                borderColor: "var(--color-border)",
                background: "var(--color-surface-2)",
              }}
            >
              {LOG_LEVELS.map((lvl) => (
                <option key={lvl} value={lvl}>
                  {lvl}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            onClick={copyDiagnostics}
            className="flex items-center gap-1 px-2.5 py-1 rounded border cursor-pointer"
            style={{ borderColor: "var(--color-border)" }}
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? "Copied" : "Copy Diagnostics"}
          </button>
        </div>

        <div className="text-[11px]" style={{ color: "var(--color-text-muted)" }}>
          Engine: <code>{engineMode}</code> · Stack: Rust/WASM, Monaco, Markdown2 · License: MIT OR Apache-2.0
        </div>
      </div>
    </div>
  );
}
