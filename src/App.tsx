import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeftRight,
  BookOpen,
  Download,
  ExternalLink,
  HelpCircle,
  Save,
  Terminal,
  Upload,
} from "lucide-react";
import { AboutModal } from "./components/AboutModal";
import { AgentDrawer } from "./components/AgentDrawer";
import { CliAgentModal } from "./components/CliAgentModal";
import { DataAndSchemaPanel } from "./components/DataAndSchemaPanel";
import { PreviewPane } from "./components/PreviewPane";
import { TemplateEditor } from "./components/TemplateEditor";
import { createLogger } from "./logger";
import { WindowsMenuButton, WorkspaceDesk, useWorkspace } from "./workspace/Workspace";
import { LocalRustTemple8Client } from "./engine/localClient";
import { SAMPLE_PRESETS } from "./engine/samples";
import { WasmTemple8Client } from "./engine/wasmClient";
import {
  isDataOutputFormat,
  type Dataset,
  type Diagnostic,
  type Dialect,
  type FilterSpec,
  type OutputFormat,
  type ProjectBundle,
  type ProviderStatus,
  type RenderResult,
  type SchemaReport,
  type Temple8Engine,
} from "./types";

const THEMES = ["dark", "light", "synthwave", "nordic", "solarized"] as const;
const log = createLogger("app");

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export function App() {
  const [engine, setEngine] = useState<Temple8Engine | null>(null);
  const [engineStatus, setEngineStatus] = useState("Initializing WASM...");
  const [providers, setProviders] = useState<ProviderStatus[]>([]);
  const [filters, setFilters] = useState<FilterSpec[]>([]);

  const [title, setTitle] = useState(SAMPLE_PRESETS[0].title);
  const [datasets, setDatasets] = useState<Dataset[]>([]);
  const [schema, setSchema] = useState<SchemaReport | null>(null);
  const [dialect, setDialect] = useState<Dialect>("jinja");
  const [outputFormat, setOutputFormat] = useState<OutputFormat>("markdown2");
  const [template, setTemplate] = useState(SAMPLE_PRESETS[0].template);

  const [diagnostics, setDiagnostics] = useState<Diagnostic[]>([]);
  const [portabilityNotes, setPortabilityNotes] = useState<Diagnostic[]>([]);
  const [renderResult, setRenderResult] = useState<RenderResult | null>(null);
  const [renderError, setRenderError] = useState<string | null>(null);

  const [theme, setTheme] = useState<string>(() => {
    try {
      return localStorage.getItem("temple8:theme") || "dark";
    } catch {
      return "dark";
    }
  });
  const [aboutOpen, setAboutOpen] = useState(false);
  const [cliOpen, setCliOpen] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  const insertSnippetRef = useRef<(snippet: string) => void>(() => {});
  const docsMenuRef = useRef<HTMLDetailsElement | null>(null);
  const workspace = useWorkspace();

  // PWA install prompt & Docs menu outside-click / Escape handling
  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    const onAppInstalled = () => setInstallPrompt(null);
    const onDocClick = (e: MouseEvent) => {
      const menu = docsMenuRef.current;
      if (menu?.open && e.target instanceof Node && !menu.contains(e.target)) {
        menu.open = false;
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && docsMenuRef.current?.open) {
        docsMenuRef.current.open = false;
      }
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onAppInstalled);
    document.addEventListener("click", onDocClick);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onAppInstalled);
      document.removeEventListener("click", onDocClick);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  // Apply theme
  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    try {
      localStorage.setItem("temple8:theme", theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  // Boot dual-mode engine (Server mode -> LocalRustClient, PWA -> probe local host else WasmClient)
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const isServerMode = import.meta.env.VITE_TEMPLE8_MODE === "server";
      const isLocalOrigin =
        window.location.hostname === "127.0.0.1" ||
        window.location.hostname === "localhost";
      let client: Temple8Engine;
      if (isServerMode) {
        client = new LocalRustTemple8Client("");
        setEngineStatus("Local Rust Host");
      } else if (
        isLocalOrigin &&
        (await LocalRustTemple8Client.probe("http://127.0.0.1:7890"))
      ) {
        client = new LocalRustTemple8Client("http://127.0.0.1:7890");
        setEngineStatus("Paired Local Host");
      } else {
        client = new WasmTemple8Client("./temple8.wasm");
        setEngineStatus("Standalone WASM");
      }

      if (cancelled) return;
      setEngine(client);

      try {
        const [f, p] = await Promise.all([
          client.filters(),
          client.providers ? client.providers() : Promise.resolve([]),
        ]);
        if (!cancelled) {
          setFilters(f);
          setProviders(p);
        }
      } catch {
        // non-fatal
      }

      // Load initial sample preset
      const preset = SAMPLE_PRESETS[0];
      const loaded: Dataset[] = [];
      for (const src of preset.sources) {
        try {
          const ds = await client.ingest(src.content, src.label, {
            name: src.name,
            format: src.format,
          });
          loaded.push(ds);
        } catch (e) {
          log.error("Sample ingest failed", e);
        }
      }
      if (!cancelled) {
        setDatasets(loaded);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Re-infer schema whenever datasets change
  useEffect(() => {
    if (!engine || datasets.length === 0) {
      setSchema(null);
      return;
    }
    let cancelled = false;
    engine
      .infer({ datasets, title })
      .then((rep) => {
        if (!cancelled) setSchema(rep);
      })
      .catch((e) => log.error("Schema inference failed", e));
    return () => {
      cancelled = true;
    };
  }, [engine, datasets, title]);

  // Live validate + render on template/data/dialect/output change (debounced)
  useEffect(() => {
    if (!engine || datasets.length === 0) return;
    const timer = setTimeout(async () => {
      const ctx = { datasets, title };
      try {
        const val = await engine.validate(template, dialect, ctx);
        setDiagnostics(val.diagnostics);
      } catch {
        // ignore validation error
      }
      try {
        const res = await engine.render(template, ctx, {
          dialect,
          output_format: outputFormat,
          wrap_standalone_html: outputFormat === "html",
          title,
        });
        setRenderResult(res);
        setRenderError(null);
      } catch (e) {
        setRenderError(e instanceof Error ? e.message : String(e));
      }
    }, 180);
    return () => clearTimeout(timer);
  }, [engine, datasets, template, dialect, outputFormat, title]);

  const handleDialectSwap = async (nextDialect: Dialect) => {
    if (!engine || nextDialect === dialect) return;
    try {
      // When switching between text template dialects and Data Transformation DSL,
      // synthesize an idiomatic starter for the target mode + pick a matching output format.
      if (nextDialect === "transform" && dialect !== "transform") {
        const nextOut: OutputFormat = isDataOutputFormat(outputFormat) ? outputFormat : "json";
        const synth = await engine.synthesize({ datasets, title }, "transform", nextOut);
        setDialect("transform");
        setOutputFormat(nextOut);
        setTemplate(synth.template);
        setPortabilityNotes([
          {
            code: "T8-PORT-TRANSFORM",
            severity: "info",
            message: `Switched to Data Transformation DSL (t8x) targeting ${nextOut.toUpperCase()} and synthesized a schema-driven starter.`,
          },
        ]);
        return;
      }
      if (dialect === "transform" && nextDialect !== "transform") {
        const nextOut: OutputFormat = isDataOutputFormat(outputFormat) ? "markdown2" : outputFormat;
        const synth = await engine.synthesize({ datasets, title }, nextDialect, nextOut);
        setDialect(nextDialect);
        setOutputFormat(nextOut);
        setTemplate(synth.template);
        setPortabilityNotes([
          {
            code: "T8-PORT-TRANSFORM",
            severity: "info",
            message: `Switched to ${nextDialect} template targeting ${nextOut} and synthesized a schema-driven starter.`,
          },
        ]);
        return;
      }

      const res = await engine.transpile(template, dialect, nextDialect);
      setDialect(nextDialect);
      setTemplate(res.source);
      setPortabilityNotes(res.diagnostics);
    } catch (e) {
      setRenderError(e instanceof Error ? e.message : String(e));
    }
  };

  const handleLoadSample = async (presetId: string) => {
    const preset = SAMPLE_PRESETS.find((p) => p.id === presetId);
    if (!preset || !engine) return;
    const loaded: Dataset[] = [];
    for (const src of preset.sources) {
      const ds = await engine.ingest(src.content, src.label, {
        name: src.name,
        format: src.format,
      });
      loaded.push(ds);
    }
    setTitle(preset.title);
    setDatasets(loaded);
    setDialect(preset.dialect ?? "jinja");
    setOutputFormat(preset.outputFormat ?? "markdown2");
    setTemplate(preset.template);
    setPortabilityNotes([]);
  };

  const handleAddRawSource = useCallback(
    async (label: string, format: string, content: string, name?: string) => {
      if (!engine) return;
      const ds = await engine.ingest(content, label, {
        name,
        format: format || undefined,
      });
      setDatasets((prev) => {
        const filtered = prev.filter((d) => d.name !== ds.name);
        return [...filtered, ds];
      });
    },
    [engine],
  );

  const handleAddSqliteQuery = useCallback(
    async (dbPath: string, query: string, name?: string) => {
      if (!engine?.ingestSqlite) return;
      const ds = await engine.ingestSqlite(dbPath, query, name);
      setDatasets((prev) => [...prev.filter((d) => d.name !== ds.name), ds]);
    },
    [engine],
  );

  const handleSaveProject = () => {
    const bundle: ProjectBundle = {
      version: "0.1.0",
      title,
      dialect,
      output_format: outputFormat,
      template,
      datasets,
    };
    const blob = new Blob([JSON.stringify(bundle, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "report.t8proj.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleOpenProject = async (file: File | null) => {
    if (!file) return;
    const text = await file.text();
    const bundle = JSON.parse(text) as ProjectBundle;
    setTitle(bundle.title || "Temple8 Report");
    setDialect(bundle.dialect || "jinja");
    setOutputFormat(bundle.output_format || "markdown2");
    setTemplate(bundle.template || "");
    setDatasets(bundle.datasets || []);
    setPortabilityNotes([]);
  };

  const errorCount = diagnostics.filter((d) => d.severity === "error").length;
  const warnCount = diagnostics.filter((d) => d.severity === "warning").length;

  return (
    <div className="app-shell">
      {/* Top Navigation Bar */}
      <header
        className="topbar flex flex-wrap items-center justify-between gap-2 py-2 border-b text-xs shrink-0"
        style={{
          borderColor: "var(--color-border)",
          background: "var(--color-surface-1)",
        }}
      >
        <div className="flex flex-wrap items-center gap-2">
          <img src="./favicon.svg" alt="Temple8" className="w-6 h-6" />
          <span className="font-bold text-sm tracking-tight">Temple8</span>
          <a
            href="https://tools.cognotik.com"
            target="_blank"
            rel="noopener noreferrer"
            className="hidden sm:inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[11px]"
            style={{
              borderColor: "var(--color-border)",
              color: "var(--color-text-muted)",
            }}
          >
            Cognotik Tools <ExternalLink className="w-2.5 h-2.5" />
          </a>

          <select
            aria-label="Load sample preset"
            onChange={(e) => e.target.value && handleLoadSample(e.target.value)}
            defaultValue={SAMPLE_PRESETS[0].id}
            className="px-2 py-1 rounded border"
            style={{
              borderColor: "var(--color-border)",
              background: "var(--color-surface-2)",
            }}
          >
            {SAMPLE_PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                Sample: {p.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleSaveProject}
            className="flex items-center gap-1 px-2 py-1 rounded border cursor-pointer"
            style={{ borderColor: "var(--color-border)" }}
            title="Save .t8proj.json bundle"
          >
            <Save className="w-3.5 h-3.5" />
            Save
          </button>
          <label
            className="flex items-center gap-1 px-2 py-1 rounded border cursor-pointer"
            style={{ borderColor: "var(--color-border)" }}
            title="Open .t8proj.json bundle"
          >
            <Upload className="w-3.5 h-3.5" />
            Open
            <input
              type="file"
              accept=".json,.t8proj.json"
              className="hidden"
              onChange={(e) => handleOpenProject(e.target.files?.[0] ?? null)}
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Dialect Swap */}
          <label className="flex items-center gap-1">
            <ArrowLeftRight className="w-3.5 h-3.5" style={{ color: "var(--color-brand)" }} />
            <select
              aria-label="Template dialect"
              value={dialect}
              onChange={(e) => handleDialectSwap(e.target.value as Dialect)}
              className="px-2 py-1 rounded border font-medium"
              style={{
                borderColor: "var(--color-border)",
                background: "var(--color-surface-2)",
              }}
            >
              <optgroup label="Document Templates">
                <option value="jinja">Jinja2 / MiniJinja</option>
                <option value="handlebars">Handlebars</option>
                <option value="liquid">Liquid</option>
                <option value="mustache">Mustache</option>
              </optgroup>
              <optgroup label="Data Transformation">
                <option value="transform">Transform DSL (t8x)</option>
              </optgroup>
            </select>
          </label>

          {/* Output Format */}
          <select
            aria-label="Output format"
            value={outputFormat}
            onChange={(e) => setOutputFormat(e.target.value as OutputFormat)}
            className="px-2 py-1 rounded border font-medium"
            style={{
              borderColor: "var(--color-border)",
              background: "var(--color-surface-2)",
            }}
          >
            <optgroup label="Document Formats">
              <option value="markdown2">Markdown2</option>
              <option value="html">HTML</option>
              <option value="text">Plain Text</option>
            </optgroup>
            <optgroup label="Data Formats">
              <option value="json">JSON</option>
              <option value="yaml">YAML</option>
              <option value="csv">CSV</option>
              <option value="ndjson">NDJSON</option>
              <option value="toml">TOML</option>
            </optgroup>
          </select>

          {/* Theme Switcher */}
          <select
            aria-label="Color theme"
            value={theme}
            onChange={(e) => setTheme(e.target.value)}
            className="px-2 py-1 rounded border"
            style={{
              borderColor: "var(--color-border)",
              background: "var(--color-surface-2)",
            }}
          >
            {THEMES.map((t) => (
              <option key={t} value={t}>
                Theme: {t}
              </option>
            ))}
          </select>

          <WindowsMenuButton controller={workspace} />

          <button
            type="button"
            onClick={() => setCliOpen(true)}
            aria-haspopup="dialog"
            title="Native CLI, HTTP/SSE API & AI agent onboarding"
            className="flex items-center gap-1 px-2 py-1 rounded border cursor-pointer"
            style={{
              borderColor: "var(--color-border)",
              background: "var(--color-surface-2)",
            }}
          >
            <Terminal className="w-3.5 h-3.5" style={{ color: "var(--color-success)" }} />
            <span>CLI / Agent</span>
          </button>

          <details ref={docsMenuRef} className="docs-menu">
            <summary
              title="Agent onboarding, CLI, model, format & security docs (HTML & raw Markdown)"
              className="flex items-center gap-1 px-2 py-1 rounded border cursor-pointer"
              style={{
                borderColor: "var(--color-border)",
                background: "var(--color-surface-2)",
              }}
            >
              <BookOpen className="w-3.5 h-3.5" style={{ color: "var(--color-brand)" }} />
              <span>Docs</span>
            </summary>
            <nav className="docs-dropdown" aria-label="Documentation">
              <a href="./onboarding.html" target="_blank" rel="noopener noreferrer">
                Agent Onboarding
              </a>
              <a href="./cli.html" target="_blank" rel="noopener noreferrer">
                CLI &amp; HTTP API
              </a>
              <a href="./model.html" target="_blank" rel="noopener noreferrer">
                Model &amp; Algorithm
              </a>
              <a href="./format.html" target="_blank" rel="noopener noreferrer">
                Formats &amp; 42 Filters
              </a>
              <a href="./architecture.html" target="_blank" rel="noopener noreferrer">
                Architecture
              </a>
              <a href="./security.html" target="_blank" rel="noopener noreferrer">
                Security &amp; Privacy
              </a>
              <hr />
              <a
                href="./onboarding.md"
                target="_blank"
                rel="noopener noreferrer"
                className="docs-raw-link"
              >
                Raw onboarding.md ↗
              </a>
              <a
                href="./cli.md"
                target="_blank"
                rel="noopener noreferrer"
                className="docs-raw-link"
              >
                Raw cli.md ↗
              </a>
              <a
                href="./format.md"
                target="_blank"
                rel="noopener noreferrer"
                className="docs-raw-link"
              >
                Raw format.md ↗
              </a>
              <a href="./install.sh" download="install.sh" className="docs-raw-link">
                Download install.sh ⬇
              </a>
            </nav>
          </details>

          {installPrompt && (
            <button
              type="button"
              onClick={() => {
                void installPrompt.prompt();
                void installPrompt.userChoice.finally(() => setInstallPrompt(null));
              }}
              title="Install Temple8 Studio as an offline app"
              className="flex items-center gap-1 px-2 py-1 rounded border cursor-pointer"
              style={{
                borderColor: "var(--color-brand)",
                color: "var(--color-brand)",
                background: "var(--color-surface-2)",
              }}
            >
              <Download className="w-3.5 h-3.5" />
              <span>Install</span>
            </button>
          )}

          <span
            className="px-2 py-1 rounded text-[11px]"
            style={{
              background: "var(--color-surface-2)",
              color:
                engine?.mode === "local-rust"
                  ? "var(--color-success)"
                  : "var(--color-brand)",
            }}
          >
            ● {engineStatus}
          </span>

          <button
            type="button"
            onClick={() => setAboutOpen(true)}
            className="p-1 rounded border cursor-pointer"
            style={{ borderColor: "var(--color-border)" }}
            aria-label="About Temple8"
          >
            <HelpCircle className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Tier 3 Multi-Panel Dockable Workspace */}
      <WorkspaceDesk
        controller={workspace}
        panelBadges={{
          editor: (
            <>
              <span
                style={{
                  color: errorCount > 0 ? "var(--color-danger)" : "var(--color-success)",
                }}
              >
                {errorCount} errors
              </span>
              <span
                style={{
                  color: warnCount > 0 ? "var(--color-warning)" : "var(--color-text-muted)",
                }}
              >
                {warnCount} warnings
              </span>
            </>
          ),
        }}
        panels={{
          data: (
            <DataAndSchemaPanel
              datasets={datasets}
              schema={schema}
              dialect={dialect}
              canRunNativeSql={Boolean(engine?.ingestSqlite)}
              onAddRawSource={handleAddRawSource}
              onAddSqliteQuery={handleAddSqliteQuery}
              onRemoveDataset={(name) =>
                setDatasets((prev) => prev.filter((d) => d.name !== name))
              }
              onInsertSnippet={(s) => insertSnippetRef.current(s)}
            />
          ),
          editor: (
            <div className="flex flex-col flex-1 min-w-0 min-h-0 overflow-hidden">
              <div
                className="flex items-center justify-between px-3 py-1.5 border-b text-xs shrink-0"
                style={{
                  borderColor: "var(--color-border)",
                  background: "var(--color-surface-1)",
                }}
              >
                <input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="font-semibold bg-transparent border-none outline-none flex-1 min-w-0 mr-2"
                  aria-label="Report title"
                />
              </div>

              {portabilityNotes.length > 0 && (
                <div
                  className="px-3 py-1.5 border-b text-[11px] flex items-center justify-between gap-2 shrink-0"
                  style={{
                    borderColor: "var(--color-warning)",
                    background: "var(--color-surface-2)",
                    color: "var(--color-warning)",
                  }}
                >
                  <span className="flex items-center gap-1.5 truncate">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    Dialect swap note: {portabilityNotes[0].message}
                    {portabilityNotes.length > 1
                      ? ` (+${portabilityNotes.length - 1} more)`
                      : ""}
                  </span>
                  <button
                    type="button"
                    onClick={() => setPortabilityNotes([])}
                    className="underline cursor-pointer shrink-0"
                  >
                    Dismiss
                  </button>
                </div>
              )}

              <div className="flex-1 min-w-0 min-h-0">
                <TemplateEditor
                  value={template}
                  onChange={setTemplate}
                  dialect={dialect}
                  theme={theme}
                  diagnostics={diagnostics}
                  schema={schema}
                  filters={filters}
                  onRegisterInsert={(fn) => {
                    insertSnippetRef.current = fn;
                  }}
                />
              </div>
            </div>
          ),
          preview: (
            <PreviewPane
              result={renderResult}
              renderError={renderError}
              outputFormat={outputFormat}
              title={title}
            />
          ),
          agent: engine ? (
            <AgentDrawer
              engine={engine}
              providers={providers}
              context={{ datasets, title }}
              dialect={dialect}
              outputFormat={outputFormat}
              currentTemplate={template}
              onApplyTemplate={(next) => setTemplate(next)}
            />
          ) : (
            <div className="p-3 text-xs" style={{ color: "var(--color-text-muted)" }}>
              Initializing Temple8 engine...
            </div>
          ),
        }}
      />

      <CliAgentModal
        open={cliOpen}
        onClose={() => setCliOpen(false)}
        dialect={dialect}
        outputFormat={outputFormat}
        primaryDatasetName={datasets[0]?.name}
      />

      <AboutModal
        open={aboutOpen}
        onClose={() => setAboutOpen(false)}
        engineMode={engine?.mode ?? "wasm-pwa"}
        theme={theme}
      />
    </div>
  );
}
