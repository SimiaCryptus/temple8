import { useRef, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  Database,
  FilePlus2,
  Plus,
  Trash2,
  Upload,
} from "lucide-react";
import type { Dataset, Dialect, SchemaNode, SchemaReport } from "../types";

interface DataAndSchemaPanelProps {
  datasets: Dataset[];
  schema: SchemaReport | null;
  dialect: Dialect;
  canRunNativeSql: boolean;
  onAddRawSource: (label: string, format: string, content: string, name?: string) => Promise<void>;
  onAddSqliteQuery?: (dbPath: string, query: string, name?: string) => Promise<void>;
  onRemoveDataset: (name: string) => void;
  onInsertSnippet: (snippet: string) => void;
}

export function DataAndSchemaPanel({
  datasets,
  schema,
  dialect,
  canRunNativeSql,
  onAddRawSource,
  onAddSqliteQuery,
  onRemoveDataset,
  onInsertSnippet,
}: DataAndSchemaPanelProps) {
  const [showAdd, setShowAdd] = useState(false);
  const [addMode, setAddMode] = useState<"paste" | "sqlite">("paste");
  const [pasteName, setPasteName] = useState("custom_data");
  const [pasteFormat, setPasteFormat] = useState("csv");
  const [pasteContent, setPasteContent] = useState("");
  const [sqlDbPath, setSqlDbPath] = useState("");
  const [sqlQuery, setSqlQuery] = useState("SELECT * FROM sqlite_master LIMIT 20");
  const [addErr, setAddErr] = useState<string | null>(null);
  const pasteTabRef = useRef<HTMLButtonElement | null>(null);
  const sqliteTabRef = useRef<HTMLButtonElement | null>(null);

  const handleAddModeKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (!canRunNativeSql) return;
    const modes: readonly ("paste" | "sqlite")[] = ["paste", "sqlite"];
    const idx = modes.indexOf(addMode);
    let nextIdx = idx;
    if (e.key === "ArrowRight") nextIdx = (idx + 1) % modes.length;
    else if (e.key === "ArrowLeft") nextIdx = (idx - 1 + modes.length) % modes.length;
    else if (e.key === "Home") nextIdx = 0;
    else if (e.key === "End") nextIdx = modes.length - 1;
    else return;
    e.preventDefault();
    const next = modes[nextIdx];
    setAddMode(next);
    (next === "paste" ? pasteTabRef : sqliteTabRef).current?.focus();
  };

  const handleFiles = async (files: FileList | null) => {
    if (!files) return;
    setAddErr(null);
    for (const f of Array.from(files)) {
      try {
        const text = await f.text();
        await onAddRawSource(f.name, "", text);
      } catch (e) {
        setAddErr(e instanceof Error ? e.message : String(e));
      }
    }
  };

  const handlePasteSubmit = async () => {
    setAddErr(null);
    try {
      if (addMode === "sqlite" && onAddSqliteQuery) {
        await onAddSqliteQuery(sqlDbPath, sqlQuery, pasteName);
      } else {
        await onAddRawSource(`${pasteName}.${pasteFormat}`, pasteFormat, pasteContent, pasteName);
      }
      setShowAdd(false);
      setPasteContent("");
    } catch (e) {
      setAddErr(e instanceof Error ? e.message : String(e));
    }
  };

  const formatInsert = (path: string) => {
    switch (dialect) {
      case "jinja":
      case "liquid":
        return `{{ ${path} }}`;
      case "handlebars":
        return `{{{${path}}}}`;
      case "mustache":
        return `{{${path}}}`;
      case "transform":
        return path;
    }
  };

  return (
    <div
      className="flex flex-col h-full min-w-0 min-h-0 overflow-hidden"
      style={{
        background: "var(--color-surface-1)",
      }}
    >
      {/* Data Sources Header */}
      <div
        className="flex items-center justify-between px-3 py-2 border-b text-xs font-semibold"
        style={{ borderColor: "var(--color-border)" }}
      >
        <span className="flex items-center gap-1.5">
          <Database className="w-3.5 h-3.5" style={{ color: "var(--color-brand)" }} />
          Data Sources ({datasets.length})
        </span>
        <div className="flex items-center gap-1">
          <label
            className="flex items-center gap-1 px-2 py-0.5 rounded border cursor-pointer font-normal"
            style={{ borderColor: "var(--color-border)" }}
            title="Upload JSON, NDJSON, YAML, CSV/TSV, HTML, or TOML"
          >
            <Upload className="w-3 h-3" />
            File
            <input
              type="file"
              multiple
              accept=".json,.ndjson,.jsonl,.yaml,.yml,.csv,.tsv,.html,.htm,.toml"
              className="hidden"
              onChange={(e) => handleFiles(e.target.files)}
            />
          </label>
          <button
            type="button"
            onClick={() => setShowAdd((v) => !v)}
            className="flex items-center gap-1 px-2 py-0.5 rounded cursor-pointer font-medium"
            style={{
              background: "var(--color-brand)",
              color: "var(--color-on-accent)",
            }}
          >
            <FilePlus2 className="w-3 h-3" />
            Add
          </button>
        </div>
      </div>

      {/* Add Source Drawer */}
      {showAdd && (
        <div
          className="p-2.5 border-b text-xs space-y-2"
          style={{
            borderColor: "var(--color-border)",
            background: "var(--color-surface-2)",
          }}
        >
          <div className="flex gap-1" role="tablist" aria-label="Ingestion source mode">
            <button
              ref={pasteTabRef}
              id="add-source-tab-paste"
              type="button"
              role="tab"
              aria-selected={addMode === "paste"}
              aria-controls="add-source-tabpanel"
              tabIndex={addMode === "paste" ? 0 : -1}
              onClick={() => setAddMode("paste")}
              onKeyDown={handleAddModeKeyDown}
              className="px-2 py-0.5 rounded cursor-pointer"
              style={{
                background: addMode === "paste" ? "var(--color-brand)" : "transparent",
                color: addMode === "paste" ? "var(--color-on-accent)" : "var(--color-text-muted)",
              }}
            >
              Paste Data
            </button>
            {canRunNativeSql && (
              <button
                ref={sqliteTabRef}
                id="add-source-tab-sqlite"
                type="button"
                role="tab"
                aria-selected={addMode === "sqlite"}
                aria-controls="add-source-tabpanel"
                tabIndex={addMode === "sqlite" ? 0 : -1}
                onClick={() => setAddMode("sqlite")}
                onKeyDown={handleAddModeKeyDown}
                className="px-2 py-0.5 rounded cursor-pointer"
                style={{
                  background: addMode === "sqlite" ? "var(--color-brand)" : "transparent",
                  color:
                    addMode === "sqlite" ? "var(--color-on-accent)" : "var(--color-text-muted)",
                }}
              >
                SQLite Query
              </button>
            )}
          </div>

          <div
            id="add-source-tabpanel"
            role="tabpanel"
            aria-labelledby={
              addMode === "sqlite" ? "add-source-tab-sqlite" : "add-source-tab-paste"
            }
            className="space-y-2"
          >
          <div className="flex gap-1.5">
            <input
              value={pasteName}
              onChange={(e) => setPasteName(e.target.value)}
              placeholder="Binding name"
              className="flex-1 px-2 py-1 rounded border bg-transparent"
              style={{ borderColor: "var(--color-border)" }}
            />
            {addMode === "paste" && (
              <select
                value={pasteFormat}
                onChange={(e) => setPasteFormat(e.target.value)}
                className="px-2 py-1 rounded border"
                style={{
                  borderColor: "var(--color-border)",
                  background: "var(--color-surface-1)",
                }}
              >
                <option value="csv">CSV/TSV</option>
                <option value="json">JSON/NDJSON</option>
                <option value="yaml">YAML</option>
                <option value="html-table">HTML Table</option>
                <option value="toml">TOML</option>
              </select>
            )}
          </div>

          {addMode === "sqlite" ? (
            <>
              <input
                value={sqlDbPath}
                onChange={(e) => setSqlDbPath(e.target.value)}
                placeholder="/path/to/database.sqlite"
                className="w-full px-2 py-1 rounded border bg-transparent font-mono"
                style={{ borderColor: "var(--color-border)" }}
              />
              <textarea
                rows={3}
                value={sqlQuery}
                onChange={(e) => setSqlQuery(e.target.value)}
                className="w-full px-2 py-1 rounded border bg-transparent font-mono"
                style={{ borderColor: "var(--color-border)" }}
              />
            </>
          ) : (
            <textarea
              rows={4}
              value={pasteContent}
              onChange={(e) => setPasteContent(e.target.value)}
              placeholder="Paste CSV, JSON, YAML, HTML <table>, or TOML..."
              className="w-full px-2 py-1 rounded border bg-transparent font-mono"
              style={{ borderColor: "var(--color-border)" }}
            />
          )}
          </div>

          {addErr && (
            <div style={{ color: "var(--color-danger)" }}>{addErr}</div>
          )}

          <div className="flex justify-end gap-1.5">
            <button
              type="button"
              onClick={() => setShowAdd(false)}
              className="px-2 py-1 rounded border cursor-pointer"
              style={{ borderColor: "var(--color-border)" }}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handlePasteSubmit}
              className="px-2.5 py-1 rounded cursor-pointer font-medium"
              style={{
                background: "var(--color-brand)",
                color: "var(--color-on-accent)",
              }}
            >
              Ingest
            </button>
          </div>
        </div>
      )}

      {/* Active Datasets */}
      <div
        className="px-2.5 py-2 border-b space-y-1 max-h-36 overflow-auto"
        style={{ borderColor: "var(--color-border)" }}
      >
        {datasets.map((ds) => (
          <div
            key={ds.name}
            className="flex items-center justify-between px-2 py-1 rounded text-xs"
            style={{ background: "var(--color-surface-2)" }}
          >
            <div className="truncate">
              <span className="font-mono font-medium">{ds.name}</span>
              <span className="ml-1.5 text-[11px]" style={{ color: "var(--color-text-muted)" }}>
                {ds.format}
                {ds.row_count != null ? ` · ${ds.row_count} rows` : ""}
              </span>
            </div>
            <button
              type="button"
              onClick={() => onRemoveDataset(ds.name)}
              className="p-0.5 opacity-60 hover:opacity-100 cursor-pointer"
              title={`Remove ${ds.name}`}
            >
              <Trash2 className="w-3 h-3" />
            </button>
          </div>
        ))}
      </div>

      {/* Schema Explorer */}
      <div
        className="px-3 py-1.5 border-b text-xs font-semibold flex items-center justify-between"
        style={{ borderColor: "var(--color-border)" }}
      >
        <span>Inferred Schema Explorer</span>
        <span className="text-[10px] font-normal" style={{ color: "var(--color-text-muted)" }}>
          Click + to insert
        </span>
      </div>

      <div className="flex-1 overflow-auto p-2 text-xs space-y-1">
        {schema ? (
          (schema.root.properties ?? [])
            .filter(([k]) => k !== "data" && k !== "rows")
            .map(([key, node]) => (
              <SchemaTreeNode
                key={key}
                name={key}
                path={key}
                node={node}
                onInsert={(p) => onInsertSnippet(formatInsert(p))}
              />
            ))
        ) : (
          <p style={{ color: "var(--color-text-muted)" }}>No schema inferred yet.</p>
        )}
      </div>
    </div>
  );
}

function SchemaTreeNode({
  name,
  path,
  node,
  onInsert,
}: {
  name: string;
  path: string;
  node: SchemaNode;
  onInsert: (path: string) => void;
}) {
  const [open, setOpen] = useState(true);
  const children = node.items?.properties?.length
    ? node.items.properties
    : (node.properties ?? []);
  const hasChildren = children.length > 0;
  const types = (node.types ?? []).join("|");

  return (
    <div>
      <div className="flex items-center justify-between group py-0.5 px-1 rounded hover:bg-white/5">
        <button
          type="button"
          onClick={() => hasChildren && setOpen((o) => !o)}
          className="flex items-center gap-1 text-left truncate cursor-pointer"
        >
          {hasChildren ? (
            open ? (
              <ChevronDown className="w-3 h-3 shrink-0" />
            ) : (
              <ChevronRight className="w-3 h-3 shrink-0" />
            )
          ) : (
            <span className="w-3 inline-block" />
          )}
          <span className="font-mono truncate">{name}</span>
          <span className="text-[10px] px-1 rounded" style={{ color: "var(--color-brand)" }}>
            {types}
            {node.profile.semantic_format ? `:${node.profile.semantic_format}` : ""}
          </span>
        </button>
        <button
          type="button"
          onClick={() => onInsert(path)}
          className="opacity-0 group-hover:opacity-100 p-0.5 rounded cursor-pointer"
          title={`Insert ${path}`}
          style={{ color: "var(--color-brand)" }}
        >
          <Plus className="w-3 h-3" />
        </button>
      </div>
      {hasChildren && open && (
        <div
          className="pl-3 ml-1.5 border-l space-y-0.5"
          style={{ borderColor: "var(--color-border)" }}
        >
          {children.map(([k, child]) => (
            <SchemaTreeNode
              key={k}
              name={k}
              path={node.items ? `row.${k}` : `${path}.${k}`}
              node={child}
              onInsert={onInsert}
            />
          ))}
        </div>
      )}
    </div>
  );
}
