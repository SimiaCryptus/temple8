import { useEffect, useState } from "react";
import { Check, Copy, ExternalLink, X } from "lucide-react";

interface AboutModalProps {
  open: boolean;
  onClose: () => void;
  engineMode: "local-rust" | "wasm-pwa";
  theme: string;
}

export function AboutModal({ open, onClose, engineMode, theme }: AboutModalProps) {
  const [copied, setCopied] = useState(false);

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

  const copyDiagnostics = async () => {
    const bundle = {
      app: "Temple8",
      version: "0.1.0",
      engineMode,
      theme,
      userAgent: navigator.userAgent,
      online: navigator.onLine,
      timestamp: new Date().toISOString(),
    };
    await navigator.clipboard.writeText(JSON.stringify(bundle, null, 2));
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
        className="w-full max-w-md rounded-xl border p-5 space-y-4 shadow-2xl text-sm"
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
                Local-first, agent-assisted data report studio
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
          <code>temple8</code> Rust binary for SQLite queries and multi-provider{" "}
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
            href="https://md2.cognotik.com"
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-between px-2.5 py-1.5 rounded border"
            style={{ borderColor: "var(--color-border)" }}
          >
            Markdown2 <ExternalLink className="w-3 h-3" />
          </a>
        </div>

        <div
          className="flex items-center justify-between pt-2 border-t text-xs"
          style={{ borderColor: "var(--color-border)" }}
        >
          <span style={{ color: "var(--color-text-muted)" }}>
            Engine: <code>{engineMode}</code> · License: MIT OR Apache-2.0
          </span>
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
      </div>
    </div>
  );
}
