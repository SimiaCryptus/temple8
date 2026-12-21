import type {
  AgentEvent,
  DataContext,
  Dataset,
  Diagnostic,
  Dialect,
  FilterSpec,
  OutputFormat,
  ProviderStatus,
  RenderResult,
  SchemaReport,
  Temple8Engine,
  TranspileResult,
} from "../types";

export class LocalRustTemple8Client implements Temple8Engine {
  readonly mode = "local-rust" as const;
  private baseUrl: string;

  constructor(baseUrl = "") {
    this.baseUrl = baseUrl.replace(/\/$/, "");
  }

  static async probe(origin = "http://127.0.0.1:7890"): Promise<boolean> {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 900);
      const res = await fetch(`${origin}/api/health`, { signal: controller.signal });
      clearTimeout(timer);
      return res.ok;
    } catch {
      return false;
    }
  }

  private async postJson<T>(path: string, body: unknown): Promise<T> {
    const res = await fetch(`${this.baseUrl}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = (await res.json()) as T & { error?: string };
    if (!res.ok || (data && typeof data === "object" && "error" in data && data.error)) {
      throw new Error(data.error || `HTTP ${res.status}`);
    }
    return data;
  }

  async ingest(
    content: string,
    sourceLabel?: string,
    options?: { name?: string; format?: string; raw_strings?: boolean },
  ): Promise<Dataset> {
    return this.postJson<Dataset>("/api/ingest", {
      content,
      source_label: sourceLabel,
      options: options ?? {},
    });
  }

  async ingestSqlite(dbPath: string, query: string, name?: string): Promise<Dataset> {
    return this.postJson<Dataset>("/api/ingest/sqlite", {
      db_path: dbPath,
      query,
      name,
    });
  }

  async infer(context: DataContext): Promise<SchemaReport> {
    return this.postJson<SchemaReport>("/api/schema/infer", context);
  }

  async validate(
    template: string,
    dialect: Dialect,
    context: DataContext,
  ): Promise<{ diagnostics: Diagnostic[] }> {
    return this.postJson<{ diagnostics: Diagnostic[] }>("/api/template/validate", {
      template,
      dialect,
      context,
    });
  }

  async transpile(template: string, from: Dialect, to: Dialect): Promise<TranspileResult> {
    return this.postJson<TranspileResult>("/api/template/convert", {
      template,
      from,
      to,
    });
  }

  async synthesize(
    context: DataContext,
    dialect: Dialect,
    outputFormat: OutputFormat,
  ): Promise<{ template: string }> {
    return this.postJson<{ template: string }>("/api/template/synthesize", {
      context,
      dialect,
      output_format: outputFormat,
    });
  }

  async render(
    template: string,
    context: DataContext,
    options: {
      dialect: Dialect;
      output_format: OutputFormat;
      wrap_standalone_html?: boolean;
      title?: string;
    },
  ): Promise<RenderResult> {
    return this.postJson<RenderResult>("/api/render", {
      template,
      context,
      options,
    });
  }

  async filters(): Promise<FilterSpec[]> {
    const res = await fetch(`${this.baseUrl}/api/filters`);
    return (await res.json()) as FilterSpec[];
  }

  async providers(): Promise<ProviderStatus[]> {
    const res = await fetch(`${this.baseUrl}/api/agent/providers`);
    return (await res.json()) as ProviderStatus[];
  }

  async streamAgent(
    req: {
      prompt: string;
      model: string;
      dialect: Dialect;
      output_format: OutputFormat;
      context: DataContext;
      current_template?: string;
      schema_only?: boolean;
    },
    onEvent: (ev: AgentEvent) => void,
  ): Promise<void> {
    const res = await fetch(`${this.baseUrl}/api/agent/stream`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
      body: JSON.stringify(req),
    });
    if (!res.ok || !res.body) {
      throw new Error(`Agent stream failed: HTTP ${res.status}`);
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const frames = buffer.split("\n\n");
      buffer = frames.pop() ?? "";
      for (const frame of frames) {
        for (const line of frame.split("\n")) {
          if (line.startsWith("data:")) {
            const payload = line.slice(5).trim();
            if (payload) {
              try {
                onEvent(JSON.parse(payload) as AgentEvent);
              } catch {
                // ignore malformed SSE heartbeat
              }
            }
          }
        }
      }
    }
  }
}
