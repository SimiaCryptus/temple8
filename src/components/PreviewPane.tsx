import { useEffect, useRef, useState } from "react";
import { Check, Copy, Download, Eye, FileCode2 } from "lucide-react";
import type { OutputFormat, RenderResult } from "../types";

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

  return (
    <div className="flex flex-col h-full">
      <div
        className="flex items-center justify-between px-3 py-2 border-b text-xs"
        style={{
          borderColor: "var(--color-border)",
          background: "var(--color-surface-1)",
        }}
      >
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setTab("rendered")}
            className="flex items-center gap-1 px-2.5 py-1 rounded cursor-pointer"
            style={{
              background: tab === "rendered" ? "var(--color-brand)" : "transparent",
              color: tab === "rendered" ? "var(--color-on-accent)" : "var(--color-text-muted)",
            }}
          >
            <Eye className="w-3.5 h-3.5" />
            Rendered ({outputFormat})
          </button>
          <button
            type="button"
            onClick={() => setTab("raw")}
            className="flex items-center gap-1 px-2.5 py-1 rounded cursor-pointer"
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

      <div className="flex-1 overflow-auto p-4" style={{ background: "var(--color-canvas)" }}>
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
