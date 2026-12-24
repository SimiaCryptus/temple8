import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Check, Copy, Download, Eye, FileCode2, Table2 } from "lucide-react";
import { isDataOutputFormat, type OutputFormat, type RenderResult } from "../types";

interface PreviewPaneProps {
  result: RenderResult | null;
  renderError: string | null;
  outputFormat: OutputFormat;
  title: string;
}

interface Markdown2Lib {
  mount: (
    container: HTMLElement,
    source: string,
    options?: Record<string, unknown>,
  ) => { update: (s: string) => Promise<void>; destroy: () => void };
  marked?: { parse: (src: string) => string };
  sandboxHandlers?: (options?: { baseUrl?: string }) => unknown[];
  installFrameHost?: () => void;
  defaultCss?: string;
}

const MD2_SANDBOX_BASE = "https://md2.cognotik.com/sandbox/";

let md2LibPromise: Promise<Markdown2Lib | null> | null = null;
let md2CssInjected = false;
let md2FrameHostInstalled = false;

async function loadMarkdown2(): Promise<Markdown2Lib | null> {
  if (!md2LibPromise) {
    md2LibPromise = (async () => {
      try {
        const url = new URL("./vendor/markdown2.js", window.location.href).href;
        const mod = (await import(/* @vite-ignore */ url)) as Markdown2Lib;
        if (mod.defaultCss && !md2CssInjected) {
          const style = document.createElement("style");
          style.setAttribute("data-md2-default", "true");
          style.textContent = mod.defaultCss;
          document.head.appendChild(style);
          md2CssInjected = true;
        }
        if (typeof mod.installFrameHost === "function" && !md2FrameHostInstalled) {
          mod.installFrameHost();
          md2FrameHostInstalled = true;
        }
        return mod;
      } catch {
        return null;
      }
    })();
  }
  return md2LibPromise;
}

export function PreviewPane({
  result,
  renderError,
  outputFormat,
  title,
}: PreviewPaneProps) {
  const [tab, setTab] = useState<"rendered" | "raw">("rendered");
  const [copied, setCopied] = useState(false);
  const renderedTabRef = useRef<HTMLButtonElement | null>(null);
  const rawTabRef = useRef<HTMLButtonElement | null>(null);
  const mdContainerRef = useRef<HTMLDivElement | null>(null);
  const mdViewRef = useRef<{ update: (s: string) => Promise<void>; destroy: () => void } | null>(
    null,
  );
  const mdMountedElRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (renderError || tab !== "rendered" || outputFormat !== "markdown2" || !result) {
      return;
    }
    let cancelled = false;
    (async () => {
      const lib = await loadMarkdown2();
      const container = mdContainerRef.current;
      if (cancelled || !container) return;
      if (lib && typeof lib.mount === "function") {
        try {
          if (mdViewRef.current && mdMountedElRef.current === container) {
            await mdViewRef.current.update(result.output_content);
          } else {
            mdViewRef.current?.destroy();
            mdViewRef.current = null;
            mdMountedElRef.current = null;
            container.innerHTML = "";
            const handlers =
              typeof lib.sandboxHandlers === "function"
                ? lib.sandboxHandlers({ baseUrl: MD2_SANDBOX_BASE })
                : [];
            mdViewRef.current = lib.mount(container, result.output_content, {
              baseUrl: window.location.href,
              handlers,
              permissions: {
                allowOrigins: ["self", "https://md2.cognotik.com"],
                logLevel: "warn",
              },
            });
            mdMountedElRef.current = container;
          }
        } catch {
          mdViewRef.current?.destroy();
          mdViewRef.current = null;
          mdMountedElRef.current = null;
          if (lib.marked?.parse) {
            container.innerHTML = lib.marked.parse(result.output_content);
          } else {
            container.textContent = result.output_content;
          }
        }
      } else {
        // Fallback plain preformatted preview if markdown2.js unavailable
        container.textContent = result.output_content;
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [result, renderError, outputFormat, tab]);

  useEffect(() => {
    if (renderError || tab !== "rendered" || outputFormat !== "markdown2") {
      mdViewRef.current?.destroy();
      mdViewRef.current = null;
      mdMountedElRef.current = null;
    }
  }, [renderError, outputFormat, tab]);

  useEffect(() => {
    return () => {
      mdViewRef.current?.destroy();
      mdViewRef.current = null;
      mdMountedElRef.current = null;
    };
  }, []);

  const handleCopy = async () => {
    if (!result) return;
    await navigator.clipboard.writeText(result.output_content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1400);
  };

  const handleDownload = () => {
    if (!result) return;
    const blob = new Blob([result.output_content], { type: result.mime_type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const slug = title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "report";
    a.href = url;
    a.download = `${slug}.${result.file_extension}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    const order: readonly ("rendered" | "raw")[] = ["rendered", "raw"];
    const idx = order.indexOf(tab);
    let nextIdx = idx;
    if (e.key === "ArrowRight") nextIdx = (idx + 1) % order.length;
    else if (e.key === "ArrowLeft") nextIdx = (idx - 1 + order.length) % order.length;
    else if (e.key === "Home") nextIdx = 0;
    else if (e.key === "End") nextIdx = order.length - 1;
    else return;
    e.preventDefault();
    const next = order[nextIdx];
    setTab(next);
    (next === "rendered" ? renderedTabRef : rawTabRef).current?.focus();
  };

  return (
    <div className="flex flex-col h-full min-w-0 min-h-0">
      <div
        className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b text-xs shrink-0"
        style={{
          borderColor: "var(--color-border)",
          background: "var(--color-surface-1)",
        }}
      >
        <div
          className="flex items-center gap-1 overflow-x-auto"
          role="tablist"
          aria-label="Preview mode"
        >
          <button
            ref={renderedTabRef}
            id="preview-tab-rendered"
            type="button"
            role="tab"
            aria-selected={tab === "rendered"}
            aria-controls="preview-tabpanel"
            tabIndex={tab === "rendered" ? 0 : -1}
            onClick={() => setTab("rendered")}
            onKeyDown={handleTabKeyDown}
            className="flex items-center gap-1 px-2.5 py-1 rounded cursor-pointer whitespace-nowrap"
            style={{
              background: tab === "rendered" ? "var(--color-brand)" : "transparent",
              color: tab === "rendered" ? "var(--color-on-accent)" : "var(--color-text-muted)",
            }}
          >
            <Eye className="w-3.5 h-3.5" />
            Rendered ({outputFormat})
          </button>
          <button
            ref={rawTabRef}
            id="preview-tab-raw"
            type="button"
            role="tab"
            aria-selected={tab === "raw"}
            aria-controls="preview-tabpanel"
            tabIndex={tab === "raw" ? 0 : -1}
            onClick={() => setTab("raw")}
            onKeyDown={handleTabKeyDown}
            className="flex items-center gap-1 px-2.5 py-1 rounded cursor-pointer whitespace-nowrap"
            style={{
              background: tab === "raw" ? "var(--color-brand)" : "transparent",
              color: tab === "raw" ? "var(--color-on-accent)" : "var(--color-text-muted)",
            }}
          >
            <FileCode2 className="w-3.5 h-3.5" />
            Raw Source
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleCopy}
            disabled={!result}
            className="flex items-center gap-1 px-2 py-1 rounded border cursor-pointer disabled:opacity-40"
            style={{ borderColor: "var(--color-border)" }}
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? "Copied" : "Copy"}
          </button>
          <button
            type="button"
            onClick={handleDownload}
            disabled={!result}
            className="flex items-center gap-1 px-2 py-1 rounded cursor-pointer disabled:opacity-40 font-medium"
            style={{
              background: "var(--color-brand)",
              color: "var(--color-on-accent)",
            }}
          >
            <Download className="w-3.5 h-3.5" />
            Export .{result?.file_extension ?? "md"}
          </button>
        </div>
      </div>

      <div
        id="preview-tabpanel"
        role="tabpanel"
        aria-labelledby={tab === "rendered" ? "preview-tab-rendered" : "preview-tab-raw"}
        className="flex-1 min-w-0 min-h-0 overflow-auto p-4"
        style={{ background: "var(--color-canvas)" }}
      >
        {renderError ? (
          <div
            className="p-3 rounded border text-xs font-mono whitespace-pre-wrap"
            style={{
              borderColor: "var(--color-danger)",
              color: "var(--color-danger)",
              background: "var(--color-surface-1)",
            }}
          >
            {renderError}
          </div>
        ) : !result ? (
          <p className="text-xs" style={{ color: "var(--color-text-muted)" }}>
            Add a data source and edit the template to see live rendered output.
          </p>
        ) : tab === "raw" || outputFormat === "text" ? (
          <pre
            className="text-xs font-mono whitespace-pre-wrap p-3 rounded border overflow-x-auto"
            style={{
              borderColor: "var(--color-border)",
              background: "var(--color-surface-1)",
            }}
          >
            {result.output_content}
          </pre>
        ) : isDataOutputFormat(outputFormat) ? (
          <DataOutputPreview result={result} outputFormat={outputFormat} />
        ) : outputFormat === "html" ? (
          <iframe
            title="HTML Report Preview"
            sandbox="allow-same-origin"
            srcDoc={result.output_content}
            className="w-full h-full min-h-[420px] rounded border bg-white"
            style={{ borderColor: "var(--color-border)" }}
          />
        ) : (
          <div ref={mdContainerRef} className="t8-md-preview" />
        )}
      </div>
    </div>
  );
}

function DataOutputPreview({
  result,
  outputFormat,
}: {
  result: RenderResult;
  outputFormat: OutputFormat;
}) {
  const val = result.output_value;
  const isObjectArray =
    Array.isArray(val) &&
    val.length > 0 &&
    val.every((item) => item !== null && typeof item === "object" && !Array.isArray(item));

  const columns: string[] = [];
  if (isObjectArray) {
    for (const row of val as Record<string, unknown>[]) {
      for (const k of Object.keys(row)) {
        if (!columns.includes(k)) columns.push(k);
      }
    }
  }

  const summaryBadge = Array.isArray(val)
    ? `${val.length} ${val.length === 1 ? "record" : "records"}`
    : val && typeof val === "object"
      ? `${Object.keys(val as Record<string, unknown>).length} top-level fields`
      : typeof val;

  return (
    <div className="flex flex-col gap-3">
      {/* Status & metadata bar */}
      <div
        className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 rounded border text-[11px]"
        style={{
          borderColor: "var(--color-border)",
          background: "var(--color-surface-1)",
        }}
      >
        <div className="flex items-center gap-2">
          <Table2 className="w-3.5 h-3.5" style={{ color: "var(--color-brand)" }} />
          <span className="font-semibold uppercase">{outputFormat}</span>
          {val !== undefined && (
            <span style={{ color: "var(--color-text-muted)" }}>· {summaryBadge}</span>
          )}
        </div>
        <span style={{ color: "var(--color-text-muted)" }}>
          {result.output_content.length.toLocaleString()} bytes
        </span>
      </div>

      {/* Format diagnostics (e.g. TOML null omission, invalid JSON from text template) */}
      {result.diagnostics && result.diagnostics.length > 0 && (
        <div
          className="p-2.5 rounded border text-xs flex flex-col gap-1"
          style={{
            borderColor: "var(--color-warning)",
            background: "var(--color-surface-1)",
            color: "var(--color-warning)",
          }}
        >
          {result.diagnostics.map((d, idx) => (
            <div key={idx} className="flex items-start gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>
                <strong>[{d.code}]</strong> {d.message}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Interactive Table View when output is a tabular array of objects */}
      {isObjectArray && columns.length > 0 && (
        <div
          className="overflow-x-auto rounded border"
          style={{ borderColor: "var(--color-border)" }}
        >
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr style={{ background: "var(--color-surface-2)" }}>
                {columns.map((col) => (
                  <th
                    key={col}
                    className="px-2.5 py-1.5 text-left font-semibold border-b whitespace-nowrap"
                    style={{ borderColor: "var(--color-border)" }}
                  >
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(val as Record<string, unknown>[]).slice(0, 200).map((row, rIdx) => (
                <tr
                  key={rIdx}
                  className="border-b last:border-b-0"
                  style={{ borderColor: "var(--color-border)" }}
                >
                  {columns.map((col) => {
                    const cell = row[col];
                    const isNum = typeof cell === "number";
                    const formatted =
                      cell === null || cell === undefined
                        ? "—"
                        : typeof cell === "object"
                          ? JSON.stringify(cell)
                          : String(cell);
                    return (
                      <td
                        key={col}
                        className={`px-2.5 py-1.5 font-mono ${isNum ? "text-right tabular-nums" : ""}`}
                        style={{
                          color:
                            cell === null || cell === undefined
                              ? "var(--color-text-muted)"
                              : undefined,
                        }}
                      >
                        {formatted}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Serialized data output */}
      <pre
        className="text-xs font-mono whitespace-pre-wrap p-3 rounded border overflow-x-auto"
        style={{
          borderColor: "var(--color-border)",
          background: "var(--color-surface-1)",
        }}
      >
        {result.output_content}
      </pre>
    </div>
  );
}
