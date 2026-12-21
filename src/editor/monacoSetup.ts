import * as monaco from "monaco-editor";
import EditorWorker from "monaco-editor/esm/vs/editor/editor.worker?worker";
import JsonWorker from "monaco-editor/esm/vs/language/json/json.worker?worker";
import HtmlWorker from "monaco-editor/esm/vs/language/html/html.worker?worker";
import type { Dialect, FilterSpec, SchemaNode, SchemaReport } from "../types";

let initialized = false;
let activeSchema: SchemaReport | null = null;
let activeFilters: FilterSpec[] = [];

export function updateMonacoSchemaContext(
  schema: SchemaReport | null,
  filters: FilterSpec[],
) {
  activeSchema = schema;
  activeFilters = filters;
}

export function dialectToMonacoLanguage(dialect: Dialect): string {
  switch (dialect) {
    case "jinja":
      return "temple8-jinja";
    case "liquid":
      return "temple8-liquid";
    case "handlebars":
      return "temple8-handlebars";
    case "mustache":
      return "temple8-mustache";
    case "transform":
      return "temple8-transform";
  }
}

export function ensureMonacoSetup() {
  if (initialized) return;
  initialized = true;

  (self as unknown as { MonacoEnvironment: monaco.Environment }).MonacoEnvironment = {
    getWorker(_moduleId: string, label: string) {
      if (label === "json") return new JsonWorker();
      if (label === "html" || label === "handlebars") return new HtmlWorker();
      return new EditorWorker();
    },
  };

  const languages: { id: string; mode: "jinja" | "hbs" | "transform" }[] = [
    { id: "temple8-jinja", mode: "jinja" },
    { id: "temple8-liquid", mode: "jinja" },
    { id: "temple8-handlebars", mode: "hbs" },
    { id: "temple8-mustache", mode: "hbs" },
    { id: "temple8-transform", mode: "transform" },
  ];

  for (const lang of languages) {
    monaco.languages.register({ id: lang.id });

    if (lang.mode === "transform") {
      monaco.languages.setMonarchTokensProvider(lang.id, {
        tokenizer: {
          root: [
            [/\/\/.*$/, "comment"],
            [/#.*$/, "comment"],
            [/\/\*/, "comment", "@blockComment"],
            [
              /\b(let|for|in|if|then|else|and|or|not|true|false|null)\b/,
              "keyword",
            ],
            [/"([^"\\]|\\.)*"/, "string"],
            [/'([^'\\]|\\.)*'/, "string"],
            [/\b\d+(\.\d+)?\b/, "number"],
            [/=>|\.\.\.|\?\?|==|!=|<=|>=|&&|\|\||\|/, "operator"],
            [/[{}()[\],;:]/, "delimiter"],
            [/[a-zA-Z_][\w]*/, "variable"],
          ],
          blockComment: [
            [/\*\//, "comment", "@pop"],
            [/./, "comment"],
          ],
        },
      });
    } else {
      const jinjaLike = lang.mode === "jinja";
      const rootRules: monaco.languages.IMonarchLanguageRule[] = [
        // Markdown2 opaque resource block fence
        [/^<<<[A-Z0-9_-]+.*$/, "annotation"],
        // Markdown headings
        [/^#{1,6}\s+.*$/, "keyword"],
        // Template comments
        jinjaLike
          ? [/\{#[\s\S]*?#\}/, "comment"]
          : [/\{\{!--[\s\S]*?--\}\}/, "comment"],
      ];
      if (jinjaLike) {
        rootRules.push(
          [/\{\%-?/, { token: "delimiter.curly", next: "@tag" }],
          [/\{\{-?/, { token: "delimiter.curly", next: "@expr" }],
        );
      } else {
        rootRules.push(
          [/\{\{\{/, { token: "delimiter.curly", next: "@hbsTriple" }],
          [/\{\{/, { token: "delimiter.curly", next: "@hbs" }],
        );
      }
      rootRules.push([/`[^`]+`/, "string"]);

      monaco.languages.setMonarchTokensProvider(lang.id, {
        tokenizer: {
          root: rootRules,
          tag: [
            [/-?%\}/, { token: "delimiter.curly", next: "@pop" }],
            [
              /\b(if|elif|elsif|else|endif|for|in|endfor|set|assign|raw|endraw|comment|endcomment|and|or|not)\b/,
              "keyword",
            ],
            [/"([^"\\]|\\.)*"/, "string"],
            [/'([^'\\]|\\.)*'/, "string"],
            [/\b\d+(\.\d+)?\b/, "number"],
            [/\|/, "operator"],
            [/[a-zA-Z_][\w.]*/, "variable"],
          ],
          expr: [
            [/-?\}\}/, { token: "delimiter.curly", next: "@pop" }],
            [/"([^"\\]|\\.)*"/, "string"],
            [/'([^'\\]|\\.)*'/, "string"],
            [/\b\d+(\.\d+)?\b/, "number"],
            [/\|/, "operator"],
            [/[a-zA-Z_][\w.]*/, "variable"],
          ],
          hbsTriple: [
            [/\}\}\}/, { token: "delimiter.curly", next: "@pop" }],
            [/"([^"\\]|\\.)*"/, "string"],
            [/\b\d+(\.\d+)?\b/, "number"],
            [/[a-zA-Z_][\w.]*/, "variable"],
          ],
          hbs: [
            [/\}\}/, { token: "delimiter.curly", next: "@pop" }],
            [/[#/^][a-zA-Z_][\w]*/, "keyword"],
            [/\b(else|as)\b/, "keyword"],
            [/"([^"\\]|\\.)*"/, "string"],
            [/\b\d+(\.\d+)?\b/, "number"],
            [/[a-zA-Z_][\w.]*/, "variable"],
          ],
        },
      });
    }

    monaco.languages.registerCompletionItemProvider(lang.id, {
      triggerCharacters: [".", "|", "{", " "],
      provideCompletionItems(model, position) {
        const word = model.getWordUntilPosition(position);
        const range: monaco.IRange = {
          startLineNumber: position.lineNumber,
          endLineNumber: position.lineNumber,
          startColumn: word.startColumn,
          endColumn: word.endColumn,
        };
        const linePrefix = model.getValueInRange({
          startLineNumber: position.lineNumber,
          startColumn: 1,
          endLineNumber: position.lineNumber,
          endColumn: position.column,
        });

        const suggestions: monaco.languages.CompletionItem[] = [];

        // If right after a pipe `|`, suggest portable filters
        if (/\|\s*[a-zA-Z_]*$/.test(linePrefix)) {
          for (const f of activeFilters) {
            suggestions.push({
              label: f.name,
              kind: monaco.languages.CompletionItemKind.Function,
              insertText: f.signature,
              detail: f.signature,
              documentation: f.description,
              range,
            });
          }
          return { suggestions };
        }

        // Schema field paths
        if (activeSchema) {
          const paths = collectSchemaPaths(activeSchema.root);
          for (const item of paths) {
            suggestions.push({
              label: item.path,
              kind: monaco.languages.CompletionItemKind.Field,
              insertText: item.path,
              detail: item.detail,
              documentation: item.doc,
              range,
            });
          }
        }

        // Portable filter names as helpers too
        for (const f of activeFilters) {
          suggestions.push({
            label: f.name,
            kind: monaco.languages.CompletionItemKind.Function,
            insertText: f.name,
            detail: `filter: ${f.signature}`,
            documentation: f.description,
            range,
          });
        }

        return { suggestions };
      },
    });

    monaco.languages.registerHoverProvider(lang.id, {
      provideHover(model, position) {
        if (!activeSchema) return null;
        const line = model.getLineContent(position.lineNumber);
        const token = extractPathAtColumn(line, position.column - 1);
        if (!token) return null;
        const found = findSchemaNodeByPath(activeSchema.root, token);
        if (!found) return null;
        const lines: string[] = [
          `**\`${token}\`** — \`${found.types.join(" | ")}\``,
        ];
        if (found.profile.semantic_format) {
          lines.push(`Format: \`${found.profile.semantic_format}\``);
        }
        if (found.profile.numeric) {
          const n = found.profile.numeric;
          lines.push(
            `Range: \`${n.min.toFixed(2)}\` .. \`${n.max.toFixed(2)}\` (mean \`${n.mean.toFixed(2)}\`)`,
          );
        }
        if (found.profile.null_count > 0) {
          lines.push(`Nulls: ${found.profile.null_count} / ${found.profile.count}`);
        }
        if (found.profile.examples && found.profile.examples.length > 0) {
          lines.push(
            `Examples: ${found.profile.examples.map((e) => `\`${JSON.stringify(e)}\``).join(", ")}`,
          );
        }
        return {
          contents: [{ value: lines.join("\n\n") }],
        };
      },
    });
  }
}

function collectSchemaPaths(
  root: SchemaNode,
): { path: string; detail: string; doc: string }[] {
  const out: { path: string; detail: string; doc: string }[] = [];
  function walk(node: SchemaNode, prefix: string) {
    for (const [k, child] of node.properties ?? []) {
      const p = prefix ? `${prefix}.${k}` : k;
      const types = (child.types ?? []).join(" | ");
      let doc = `Type: ${types}`;
      if (child.profile?.numeric) {
        doc += ` | min=${child.profile.numeric.min.toFixed(2)}, max=${child.profile.numeric.max.toFixed(2)}`;
      }
      if (child.profile?.examples?.length) {
        doc += ` | e.g. ${JSON.stringify(child.profile.examples[0])}`;
      }
      out.push({ path: p, detail: types, doc });
      if ((child.properties ?? []).length > 0) {
        walk(child, p);
      } else if (child.items && (child.items.properties ?? []).length > 0) {
        // Also suggest item fields with `row.` convenience prefix
        for (const [ik, ichild] of child.items.properties ?? []) {
          out.push({
            path: `row.${ik}`,
            detail: `${(ichild.types ?? []).join(" | ")} (item of ${p})`,
            doc: `Field '${ik}' on each item of '${p}'`,
          });
        }
      }
    }
  }
  walk(root, "");
  return out;
}

function extractPathAtColumn(line: string, colIdx: number): string | null {
  const isPathChar = (c: string) => /[a-zA-Z0-9_.]/.test(c);
  if (colIdx < 0 || colIdx >= line.length || !isPathChar(line[colIdx])) return null;
  let start = colIdx;
  while (start > 0 && isPathChar(line[start - 1])) start--;
  let end = colIdx;
  while (end < line.length && isPathChar(line[end])) end++;
  return line.slice(start, end);
}

function findSchemaNodeByPath(root: SchemaNode, path: string): SchemaNode | null {
  const parts = path.split(".").filter(Boolean);
  if (parts.length === 0) return null;
  let cur: SchemaNode = root;
  for (const part of parts) {
    const next: SchemaNode | undefined = (cur.properties ?? []).find(([k]) => k === part)?.[1];
    if (next) {
      cur = next;
    } else if (cur.items) {
      const itemNext: SchemaNode | undefined = (cur.items.properties ?? []).find(([k]) => k === part)?.[1];
      if (itemNext) {
        cur = itemNext;
      } else {
        return null;
      }
    } else {
      return null;
    }
  }
  return cur;
}
