export type Dialect = "jinja" | "handlebars" | "liquid" | "mustache" | "transform";
export type OutputFormat =
  | "markdown2"
  | "html"
  | "text"
  | "json"
  | "ndjson"
  | "yaml"
  | "csv"
  | "toml";
export type Severity = "error" | "warning" | "info";

export function isDataOutputFormat(fmt: OutputFormat): boolean {
  return (
    fmt === "json" ||
    fmt === "ndjson" ||
    fmt === "yaml" ||
    fmt === "csv" ||
    fmt === "toml"
  );
}

export interface Span {
  start_line: number;
  start_col: number;
  end_line: number;
  end_col: number;
  start_byte: number;
  end_byte: number;
}

export interface Diagnostic {
  code: string;
  severity: Severity;
  message: string;
  span?: Span;
  suggestion?: string;
}

export interface Dataset {
  name: string;
  format: string;
  source_label?: string;
  row_count?: number;
  value: unknown;
  warnings?: string[];
}

export interface DataContext {
  datasets: Dataset[];
  title?: string;
}

export interface NumericStats {
  min: number;
  max: number;
  mean: number;
  sum: number;
  count: number;
}

export interface TopValue {
  value: string;
  count: number;
}

export interface FieldProfile {
  count: number;
  null_count: number;
  distinct_count?: number;
  numeric?: NumericStats;
  semantic_format?: string;
  top_values?: TopValue[];
  examples?: unknown[];
  is_uniform_table?: boolean;
}

export interface SchemaNode {
  types: string[];
  profile: FieldProfile;
  properties: [string, SchemaNode][];
  required: string[];
  items?: SchemaNode;
}

export interface SchemaReport {
  root: SchemaNode;
  json_schema: Record<string, unknown>;
  markdown_summary: string;
  sample_rows: Record<string, unknown>;
}

export interface TranspileResult {
  from: Dialect;
  to: Dialect;
  source: string;
  diagnostics: Diagnostic[];
}

export interface RenderResult {
  rendered_body: string;
  output_content: string;
  output_format: OutputFormat;
  file_extension: string;
  mime_type: string;
  output_value?: unknown;
  diagnostics: Diagnostic[];
}

export interface FilterSpec {
  name: string;
  signature: string;
  description: string;
  expects_numeric: boolean;
  expects_collection: boolean;
  handles_null: boolean;
}

export interface ProviderStatus {
  provider: string;
  configured: boolean;
  default_model: string;
}

export type AgentEvent =
  | { type: "status"; message: string }
  | { type: "tool_call"; name: string; arguments: Record<string, unknown> }
  | { type: "tool_result"; name: string; summary: string }
  | {
      type: "proposal";
      template: string;
      summary: string;
      validation_errors: number;
      validation_warnings: number;
    }
  | { type: "error"; message: string }
  | { type: "done" };

export interface ProjectBundle {
  version: string;
  title: string;
  dialect: Dialect;
  output_format: OutputFormat;
  template: string;
  datasets: Dataset[];
}

export interface Temple8Engine {
  readonly mode: "local-rust" | "wasm-pwa";
  ingest(
    content: string,
    sourceLabel?: string,
    options?: { name?: string; format?: string; raw_strings?: boolean },
  ): Promise<Dataset>;
  ingestSqlite?(dbPath: string, query: string, name?: string): Promise<Dataset>;
  infer(context: DataContext): Promise<SchemaReport>;
  validate(
    template: string,
    dialect: Dialect,
    context: DataContext,
  ): Promise<{ diagnostics: Diagnostic[] }>;
  transpile(template: string, from: Dialect, to: Dialect): Promise<TranspileResult>;
  synthesize(
    context: DataContext,
    dialect: Dialect,
    outputFormat: OutputFormat,
  ): Promise<{ template: string }>;
  render(
    template: string,
    context: DataContext,
    options: {
      dialect: Dialect;
      output_format: OutputFormat;
      wrap_standalone_html?: boolean;
      title?: string;
    },
  ): Promise<RenderResult>;
  filters(): Promise<FilterSpec[]>;
  providers?(): Promise<ProviderStatus[]>;
  streamAgent?(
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
  ): Promise<void>;
}
