import { useEffect, useState } from "react";
import { Check, Copy, ExternalLink, FileText, Terminal, X } from "lucide-react";
import type { Dialect, OutputFormat } from "../types";

const DEFAULT_ORIGIN = "https://temple8.cognotik.com";

function resolvedBaseUrl(): string {
  if (typeof window !== "undefined" && /^https?:$/.test(window.location.protocol)) {
    const dir = window.location.pathname.replace(/[^/]*$/, "");
    return `${window.location.origin}${dir}`.replace(/\/+$/, "");
  }
  return DEFAULT_ORIGIN;
}

interface CliAgentModalProps {
  open: boolean;
  onClose: () => void;
  dialect: Dialect;
  outputFormat: OutputFormat;
  primaryDatasetName?: string;
}

export function CliAgentModal({
  open,
  onClose,
  dialect,
  outputFormat,
  primaryDatasetName,
}: CliAgentModalProps) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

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

  const baseUrl = resolvedBaseUrl();
  const dataFile = `${primaryDatasetName || "sales"}.csv`;
  const templateExt =
    dialect === "transform"
      ? "t8x"
      : dialect === "handlebars"
        ? "hbs"
        : dialect === "liquid"
          ? "liquid"
          : dialect === "mustache"
            ? "mustache"
            : "j2";
  const outExt =
    outputFormat === "markdown2"
      ? "md"
      : outputFormat === "text"
        ? "txt"
        : outputFormat;

  const installCmd = `curl -fsSL ${baseUrl}/install.sh | sh && temple8 --version`;

  const cliCommands = [
    `# 1. Infer JSON Schema & statistical profile (always run first)`,
    `temple8 infer ${dataFile} --format report-md`,
    ``,
    `# 2. Synthesize an offline starter (${dialect} -> ${outputFormat})`,
    `temple8 synthesize --data ${dataFile} --dialect ${dialect} --output-format ${outputFormat} --out report.${templateExt}`,
    ``,
    `# 3. Validate statically against inferred schema (JSON diagnostics, exit 1 on errors)`,
    `temple8 validate report.${templateExt} --dialect ${dialect} --data ${dataFile}`,
    ``,
    dialect === "transform"
      ? `# 4. Run Data Transformation DSL (.t8x) with --strict\ntemple8 transform --script report.t8x --data ${dataFile} --output-format ${outputFormat} --strict --out output.${outExt}`
      : `# 4. Render report headlessly with --strict\ntemple8 render --template report.${templateExt} --dialect ${dialect} --data ${dataFile} --output-format ${outputFormat} --strict --out report.${outExt}`,
    ``,
    `# 5. Launch local studio server & HTTP/SSE API (unlocks SQLite & genai agent)`,
    `temple8 serve --port 7890`,
  ].join("\n");

  const agentPrompt = [
    `Use the single-binary Temple8 CLI for deterministic data report generation and structured data transformations:`,
    ``,
    `1. Install once: curl -fsSL ${baseUrl}/install.sh | sh`,
    `2. Read agent onboarding & full CLI/HTTP API docs:`,
    `   - Onboarding (raw Markdown): ${baseUrl}/onboarding.md`,
    `   - CLI & HTTP/SSE API (raw Markdown): ${baseUrl}/cli.md`,
    `   - Formats, .t8x DSL & 42 Filters (raw Markdown): ${baseUrl}/format.md`,
    `3. Always infer the schema before writing templates or .t8x scripts:`,
    `   temple8 infer <data.csv|data.json|data.yaml> --format report-md`,
    `4. Synthesize a starter offline if helpful:`,
    `   temple8 synthesize --data <file> --dialect <jinja|handlebars|liquid|mustache|transform> --output-format <markdown2|html|json|yaml|csv|ndjson|toml>`,
    `5. Validate statically and execute with --strict:`,
    `   temple8 validate <template> --dialect <dialect> --data <file>`,
    `   temple8 render --template <template> --dialect <dialect> --data <file> --output-format <fmt> --strict --out <out>`,
    `   temple8 transform --script <script.t8x> --data <file> --output-format <json|yaml|csv|ndjson|toml> --strict --out <out>`,
  ].join("\n");

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1800);
    } catch {
      setCopiedKey(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cli-agent-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[88vh] overflow-y-auto rounded-xl border p-5 space-y-4 shadow-2xl text-xs"
        style={{
          background: "var(--color-surface-1)",
          borderColor: "var(--color-border)",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="flex items-start justify-between pb-3 border-b"
          style={{ borderColor: "var(--color-border)" }}
        >
          <div className="flex items-center gap-2.5">
            <Terminal className="w-5 h-5" style={{ color: "var(--color-brand)" }} />
            <div>
              <h2 id="cli-agent-modal-title" className="text-base font-bold">
                CLI, HTTP API &amp; AI Agent Onboarding
              </h2>
              <p className="text-[11px]" style={{ color: "var(--color-text-muted)" }}>
                Single-binary Rust CLI, local studio server, and linkable HTML / raw Markdown docs
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded hover:bg-white/10 cursor-pointer"
            aria-label="Close CLI & Agent dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Linkable Docs Bar */}
        <div
          className="flex flex-wrap items-center gap-2 rounded-lg border p-2.5"
          style={{
            borderColor: "var(--color-border)",
            background: "var(--color-surface-2)",
          }}
        >
          <span className="font-semibold">Linkable Docs:</span>
          <a
            href="./onboarding.html"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 rounded border px-2 py-1"
            style={{ borderColor: "var(--color-brand)", color: "var(--color-brand)" }}
          >
            <FileText className="w-3 h-3" /> onboarding.html
          </a>
          <a
            href="./onboarding.md"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 rounded border px-2 py-1 font-mono"
            style={{ borderColor: "var(--color-border)" }}
          >
            onboarding.md <ExternalLink className="w-3 h-3" />
          </a>
          <a
            href="./cli.html"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 rounded border px-2 py-1"
            style={{ borderColor: "var(--color-brand)", color: "var(--color-brand)" }}
          >
            <FileText className="w-3 h-3" /> cli.html
          </a>
          <a
            href="./cli.md"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 rounded border px-2 py-1 font-mono"
            style={{ borderColor: "var(--color-border)" }}
          >
            cli.md <ExternalLink className="w-3 h-3" />
          </a>
          <a
            href="./format.md"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 rounded border px-2 py-1 font-mono"
            style={{ borderColor: "var(--color-border)" }}
          >
            format.md <ExternalLink className="w-3 h-3" />
          </a>
        </div>

        {/* 1. Install Native CLI */}
        <section className="space-y-1.5">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold">1. Install Native CLI</h3>
            <button
              type="button"
              onClick={() => void copyText("install", installCmd)}
              className="inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] cursor-pointer"
              style={{ borderColor: "var(--color-border)" }}
            >
              {copiedKey === "install" ? (
                <Check className="w-3 h-3" style={{ color: "var(--color-success)" }} />
              ) : (
                <Copy className="w-3 h-3" />
              )}
              <span>{copiedKey === "install" ? "Copied" : "Copy"}</span>
            </button>
          </div>
          <pre
            className="overflow-x-auto rounded border p-2.5 font-mono text-[11px]"
            style={{
              borderColor: "var(--color-border)",
              background: "var(--color-canvas)",
              color: "var(--color-success)",
            }}
          >
            {installCmd}
          </pre>
        </section>

        {/* 2. AI Agent Onboarding Prompt */}
        <section className="space-y-1.5">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold">2. AI Agent Onboarding Prompt</h3>
            <button
              type="button"
              onClick={() => void copyText("agent", agentPrompt)}
              className="inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] cursor-pointer"
              style={{ borderColor: "var(--color-brand)", color: "var(--color-brand)" }}
            >
              {copiedKey === "agent" ? (
                <Check className="w-3 h-3" style={{ color: "var(--color-success)" }} />
              ) : (
                <Copy className="w-3 h-3" />
              )}
              <span>{copiedKey === "agent" ? "Copied Prompt" : "Copy Agent Prompt"}</span>
            </button>
          </div>
          <pre
            className="max-h-44 overflow-auto rounded border p-2.5 font-mono text-[11px] whitespace-pre-wrap"
            style={{
              borderColor: "var(--color-border)",
              background: "var(--color-canvas)",
            }}
          >
            {agentPrompt}
          </pre>
        </section>

        {/* 3. CLI Commands for Current Workspace */}
        <section className="space-y-1.5">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold">
              3. CLI Commands for Current Setup (<code>{dialect}</code> →{" "}
              <code>{outputFormat}</code>)
            </h3>
            <button
              type="button"
              onClick={() => void copyText("cmds", cliCommands)}
              className="inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] cursor-pointer"
              style={{ borderColor: "var(--color-border)" }}
            >
              {copiedKey === "cmds" ? (
                <Check className="w-3 h-3" style={{ color: "var(--color-success)" }} />
              ) : (
                <Copy className="w-3 h-3" />
              )}
              <span>{copiedKey === "cmds" ? "Copied" : "Copy Commands"}</span>
            </button>
          </div>
          <pre
            className="max-h-48 overflow-auto rounded border p-2.5 font-mono text-[11px]"
            style={{
              borderColor: "var(--color-border)",
              background: "var(--color-canvas)",
              color: "var(--color-brand)",
            }}
          >
            {cliCommands}
          </pre>
        </section>
      </div>
    </div>
  );
}
