import { useState } from "react";
import { Bot, Check, ShieldCheck, Sparkles, Wand2, X } from "lucide-react";
import type {
  AgentEvent,
  DataContext,
  Dialect,
  OutputFormat,
  ProviderStatus,
  Temple8Engine,
} from "../types";

interface AgentDrawerProps {
  engine: Temple8Engine;
  providers: ProviderStatus[];
  context: DataContext;
  dialect: Dialect;
  outputFormat: OutputFormat;
  currentTemplate: string;
  onApplyTemplate: (template: string) => void;
}

export function AgentDrawer({
  engine,
  providers,
  context,
  dialect,
  outputFormat,
  currentTemplate,
  onApplyTemplate,
}: AgentDrawerProps) {
  const [prompt, setPrompt] = useState("");
  const [model, setModel] = useState(() => {
    const active = providers.find((p) => p.configured);
    return active?.default_model ?? "gemini-2.5-flash";
  });
  const [schemaOnly, setSchemaOnly] = useState(false);
  const [running, setRunning] = useState(false);
  const [events, setEvents] = useState<AgentEvent[]>([]);
  const [proposal, setProposal] = useState<{
    template: string;
    summary: string;
    errors: number;
    warnings: number;
  } | null>(null);

  const hasAgentBackend = Boolean(engine.streamAgent);

  const handleSynthesizeOffline = async () => {
    setRunning(true);
    setEvents([{ type: "status", message: "Synthesizing deterministic starter template from inferred schema..." }]);
    try {
      const res = await engine.synthesize(context, dialect, outputFormat);
      setProposal({
        template: res.template,
        summary: `Offline heuristic starter template (${dialect} → ${outputFormat}) generated from schema.`,
        errors: 0,
        warnings: 0,
      });
    } catch (e) {
      setEvents((prev) => [
        ...prev,
        { type: "error", message: e instanceof Error ? e.message : String(e) },
      ]);
    } finally {
      setRunning(false);
    }
  };

  const handleRunAgent = async () => {
    if (!prompt.trim()) return;
    if (!engine.streamAgent) {
      await handleSynthesizeOffline();
      return;
    }
    setRunning(true);
    setEvents([]);
    setProposal(null);
    try {
      await engine.streamAgent(
        {
          prompt: prompt.trim(),
          model,
          dialect,
          output_format: outputFormat,
          context,
          current_template: currentTemplate,
          schema_only: schemaOnly,
        },
        (ev) => {
          setEvents((prev) => [...prev, ev]);
          if (ev.type === "proposal") {
            setProposal({
              template: ev.template,
              summary: ev.summary,
              errors: ev.validation_errors,
              warnings: ev.validation_warnings,
            });
          }
        },
      );
    } catch (e) {
      setEvents((prev) => [
        ...prev,
        { type: "error", message: e instanceof Error ? e.message : String(e) },
      ]);
    } finally {
      setRunning(false);
    }
  };

  return (
    <div
      className="border-t p-2.5 text-xs space-y-2"
      style={{
        borderColor: "var(--color-border)",
        background: "var(--color-surface-1)",
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 font-semibold">
          <Bot className="w-3.5 h-3.5" style={{ color: "var(--color-accent-2)" }} />
          Agent Co-Author
          <span
            className="text-[10px] px-1.5 py-0.5 rounded font-normal"
            style={{
              background: "var(--color-surface-2)",
              color: hasAgentBackend ? "var(--color-success)" : "var(--color-text-muted)",
            }}
          >
            {hasAgentBackend ? "genai connected" : "offline mode (local binary optional)"}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {hasAgentBackend && (
            <>
              <input
                value={model}
                onChange={(e) => setModel(e.target.value)}
                className="px-2 py-0.5 rounded border text-[11px] font-mono w-36 bg-transparent"
                style={{ borderColor: "var(--color-border)" }}
                title="genai model identifier (e.g. gemini-2.5-flash, gpt-4o-mini, claude-3-5-sonnet-latest, llama3.2)"
              />
              <label className="flex items-center gap-1 text-[11px] cursor-pointer" title="Send only JSON Schema & stats (zero sample rows)">
                <input
                  type="checkbox"
                  checked={schemaOnly}
                  onChange={(e) => setSchemaOnly(e.target.checked)}
                />
                <ShieldCheck className="w-3 h-3" />
                Schema-only
              </label>
            </>
          )}
          <button
            type="button"
            onClick={handleSynthesizeOffline}
            disabled={running || context.datasets.length === 0}
            className="flex items-center gap-1 px-2 py-1 rounded border cursor-pointer disabled:opacity-40"
            style={{ borderColor: "var(--color-border)" }}
            title="Generate a starter template offline without an LLM"
          >
            <Wand2 className="w-3 h-3" />
            Auto-Starter (Offline)
          </button>
        </div>
      </div>

      <div className="flex gap-1.5">
        <input
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && handleRunAgent()}
          placeholder={
            hasAgentBackend
              ? "Describe the report you want (e.g., 'Executive summary with KPI callouts and Vega-Lite bar chart')..."
              : "Run `temple8 serve` locally to enable genai LLM co-authoring, or click Auto-Starter (Offline)."
          }
          className="flex-1 px-2.5 py-1.5 rounded border bg-transparent"
          style={{ borderColor: "var(--color-border)" }}
        />
        <button
          type="button"
          onClick={handleRunAgent}
          disabled={running || !prompt.trim() || !hasAgentBackend}
          className="flex items-center gap-1 px-3 py-1.5 rounded font-medium cursor-pointer disabled:opacity-40"
          style={{
            background: "var(--color-accent-2)",
            color: "#ffffff",
          }}
        >
          <Sparkles className="w-3.5 h-3.5" />
          {running ? "Thinking..." : "Generate"}
        </button>
      </div>

      {events.length > 0 && (
        <div
          className="max-h-24 overflow-auto px-2 py-1.5 rounded font-mono text-[11px] space-y-0.5"
          style={{ background: "var(--color-surface-2)" }}
        >
          {events.map((ev, i) => {
            if (ev.type === "status") return <div key={i}>• {ev.message}</div>;
            if (ev.type === "tool_result")
              return (
                <div key={i} style={{ color: "var(--color-brand)" }}>
                  ↳ {ev.summary}
                </div>
              );
            if (ev.type === "error")
              return (
                <div key={i} style={{ color: "var(--color-danger)" }}>
                  ! {ev.message}
                </div>
              );
            return null;
          })}
        </div>
      )}

      {proposal && (
        <div
          className="flex items-center justify-between gap-2 px-2.5 py-2 rounded border"
          style={{
            borderColor: "var(--color-success)",
            background: "var(--color-surface-2)",
          }}
        >
          <div className="truncate">
            <span className="font-semibold" style={{ color: "var(--color-success)" }}>
              Proposal Ready:
            </span>{" "}
            {proposal.summary} ({proposal.errors} errors, {proposal.warnings} warnings)
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                onApplyTemplate(proposal.template);
                setProposal(null);
              }}
              className="flex items-center gap-1 px-2.5 py-1 rounded font-medium cursor-pointer"
              style={{ background: "var(--color-success)", color: "#0a0d14" }}
            >
              <Check className="w-3 h-3" />
              Apply Template
            </button>
            <button
              type="button"
              onClick={() => setProposal(null)}
              className="p-1 rounded border cursor-pointer"
              style={{ borderColor: "var(--color-border)" }}
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
