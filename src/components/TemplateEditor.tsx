import { useEffect, useRef } from "react";
import * as monaco from "monaco-editor";
import {
  dialectToMonacoLanguage,
  ensureMonacoSetup,
  updateMonacoSchemaContext,
} from "../editor/monacoSetup";
import type { Diagnostic, Dialect, FilterSpec, SchemaReport } from "../types";

interface TemplateEditorProps {
  value: string;
  onChange: (next: string) => void;
  dialect: Dialect;
  theme: string;
  diagnostics: Diagnostic[];
  schema: SchemaReport | null;
  filters: FilterSpec[];
  onRegisterInsert?: (fn: (snippet: string) => void) => void;
}

export function TemplateEditor({
  value,
  onChange,
  dialect,
  theme,
  diagnostics,
  schema,
  filters,
  onRegisterInsert,
}: TemplateEditorProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    updateMonacoSchemaContext(schema, filters);
  }, [schema, filters]);

  useEffect(() => {
    ensureMonacoSetup();
    if (!containerRef.current) return;

    const isLight = theme === "light" || theme === "solarized";
    const editor = monaco.editor.create(containerRef.current, {
      value,
      language: dialectToMonacoLanguage(dialect),
      theme: isLight ? "vs" : "vs-dark",
      automaticLayout: true,
      minimap: { enabled: false },
      fontSize: 13,
      lineHeight: 20,
      wordWrap: "on",
      tabSize: 2,
      scrollBeyondLastLine: false,
      padding: { top: 10, bottom: 10 },
    });

    const sub = editor.onDidChangeModelContent(() => {
      onChangeRef.current(editor.getValue());
    });

    editorRef.current = editor;
    if (onRegisterInsert) {
      onRegisterInsert((snippet: string) => {
        const sel = editor.getSelection();
        const range =
          sel ??
          new monaco.Range(1, 1, 1, 1);
        editor.executeEdits("temple8-insert", [
          { range, text: snippet, forceMoveMarkers: true },
        ]);
        editor.focus();
      });
    }

    return () => {
      sub.dispose();
      editor.dispose();
      editorRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync external value changes (e.g., dialect swap, sample load, agent accept)
  useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;
    if (editor.getValue() !== value) {
      editor.setValue(value);
    }
  }, [value]);

  // Sync dialect language mode
  useEffect(() => {
    const editor = editorRef.current;
    const model = editor?.getModel();
    if (model) {
      monaco.editor.setModelLanguage(model, dialectToMonacoLanguage(dialect));
    }
  }, [dialect]);

  // Sync light/dark Monaco theme
  useEffect(() => {
    const isLight = theme === "light" || theme === "solarized";
    monaco.editor.setTheme(isLight ? "vs" : "vs-dark");
  }, [theme]);

  // Sync static schema validation markers
  useEffect(() => {
    const model = editorRef.current?.getModel();
    if (!model) return;
    const markers: monaco.editor.IMarkerData[] = diagnostics.map((d) => ({
      severity:
        d.severity === "error"
          ? monaco.MarkerSeverity.Error
          : d.severity === "warning"
            ? monaco.MarkerSeverity.Warning
            : monaco.MarkerSeverity.Info,
      message: d.suggestion ? `${d.message} (${d.suggestion})` : d.message,
      code: d.code,
      startLineNumber: d.span?.start_line ?? 1,
      startColumn: d.span?.start_col ?? 1,
      endLineNumber: d.span?.end_line ?? 1,
      endColumn: Math.max((d.span?.end_col ?? 2), (d.span?.start_col ?? 1) + 1),
    }));
    monaco.editor.setModelMarkers(model, "temple8", markers);
  }, [diagnostics]);

  return <div ref={containerRef} className="w-full h-full min-h-[260px]" />;
}
