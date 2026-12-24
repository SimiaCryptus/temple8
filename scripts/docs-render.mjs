// Zero-dependency Markdown-to-HTML generator for Temple8's linkable documentation pages
// (onboarding.md -> onboarding.html, cli.md -> cli.html, etc.).
// Emits semantic, accessible static HTML readable by humans and AI agents,
// with <link rel="alternate" type="text/markdown"> and direct Raw .md links.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DOCS_DIR = resolve(ROOT_DIR, "docs");
const REPO_BLOB_BASE = "https://github.com/SimiaCryptus/Temple8/blob/main";
const SITE_ORIGIN = "https://temple8.cognotik.com";

export const DOCS = [
  {
    slug: "onboarding",
    sourceFile: "onboarding.md",
    title: "Temple8 — Agent & Human Onboarding",
    description:
      "Quickstart and machine-readable onboarding reference for Temple8: CLI install, schema inference, template dialects, Transform DSL (.t8x), and local studio server.",
    navLabel: "Agent Onboarding",
  },
  {
    slug: "cli",
    sourceFile: "cli.md",
    title: "Temple8 — CLI & HTTP/SSE API Reference",
    description:
      "Complete reference for the temple8 single-binary CLI (infer, render, transform, validate, synthesize, convert, agent, serve) and local HTTP/SSE studio API.",
    navLabel: "CLI & HTTP API",
  },
  {
    slug: "model",
    sourceFile: "model.md",
    title: "Temple8 — Domain Model & Algorithm Specification",
    description:
      "Formal specification of Temple8's five-stage pipeline, Draft 2020-12 schema profiler, portable template IR (t8ir), static validation, and Transform DSL semantics.",
    navLabel: "Model & Algorithm",
  },
  {
    slug: "format",
    sourceFile: "format.md",
    title: "Temple8 — Formats, Transform DSL (.t8x) & 42 Portable Filters",
    description:
      "Specification of Temple8 input formats, .t8proj.json bundles, .t8x Data Transformation DSL EBNF grammar, and the 42-filter portable standard library.",
    navLabel: "Formats & Filters",
  },
  {
    slug: "architecture",
    sourceFile: "architecture.md",
    title: "Temple8 — System & Crate Architecture",
    description:
      "8-crate Rust workspace topology, raw C-ABI WebAssembly bridge, dual-mode PWA + embedded Axum server, and linkable documentation pipeline.",
    navLabel: "Architecture",
  },
  {
    slug: "security",
    sourceFile: "security.md",
    title: "Temple8 — Security, Sandboxing & Privacy",
    description:
      "Local-first WASM privacy, template/DSL sandboxing, read-only SQLite ingestion, --schema-only LLM boundaries, and fail-closed installer verification.",
    navLabel: "Security & Privacy",
  },
];

const DOC_SLUGS = new Set(DOCS.map((d) => d.slug));

function escHtml(s) {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function slugify(s) {
  const out = s
    .toLowerCase()
    .replace(/`([^`]*)`/g, "$1")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return out || "section";
}

function rewriteDocHref(href) {
  const m = /^(?:\.\/)?([a-z0-9_-]+)\.md(#.*)?$/i.exec(href);
  if (m?.[1]) {
    if (DOC_SLUGS.has(m[1])) {
      return `./${m[1]}.html${m[2] ?? ""}`;
    }
    return `${REPO_BLOB_BASE}/docs/${m[1]}.md${m[2] ?? ""}`;
  }
  return href;
}

function renderInline(text) {
  const codeSpans = [];
  let s = text.replace(/`([^`]+)`/g, (_match, code) => {
    const idx = codeSpans.length;
    codeSpans.push(`<code>${escHtml(code)}</code>`);
    return `\u0000CODE${String(idx)}\u0000`;
  });

  s = escHtml(s);

  // Autolinks: <https://...>
  s = s.replace(/&lt;(https?:\/\/[^&\s]+)&gt;/g, (_match, url) => {
    return `<a href="${url}" target="_blank" rel="noopener noreferrer">${url}</a>`;
  });

  // Links: [label](href)
  s = s.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_match, label, href) => {
    const cleanHref = rewriteDocHref(href.replace(/&amp;/g, "&"));
    const isExt = /^https?:\/\//i.test(cleanHref);
    const extra = isExt ? ' target="_blank" rel="noopener noreferrer"' : "";
    return `<a href="${escHtml(cleanHref)}"${extra}>${label}</a>`;
  });

  // Bold & italic
  s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  s = s.replace(/(^|[^*])\*([^*]+)\*/g, "$1<em>$2</em>");
  s = s.replace(/(^|[^_\w])_([^_]+)_(?=$|[^_\w])/g, "$1<em>$2</em>");

  // Restore code spans
  s = s.replace(/\u0000CODE(\d+)\u0000/g, (_match, idx) => codeSpans[Number(idx)] ?? "");
  return s;
}

function parseMarkdown(md) {
  const lines = md.replace(/\r\n/g, "\n").split("\n");
  const out = [];
  const toc = [];
  const usedIds = new Map();
  let i = 0;

  const uniqueId = (raw) => {
    const base = slugify(raw);
    const count = usedIds.get(base) ?? 0;
    usedIds.set(base, count + 1);
    return count === 0 ? base : `${base}-${String(count)}`;
  };

  const isTableSep = (line) => /^\s*\|?(\s*:?-+:?\s*\|)+\s*:?-+:?\s*\|?\s*$/.test(line);
  const splitRow = (line) =>
    line
      .trim()
      .replace(/^\|/, "")
      .replace(/\|$/, "")
      .split("|")
      .map((c) => c.trim());

  while (i < lines.length) {
    const line = lines[i] ?? "";

    if (!line.trim()) {
      i++;
      continue;
    }

    // Fenced code block
    const fenceMatch = /^```([A-Za-z0-9_-]*)\s*$/.exec(line);
    if (fenceMatch) {
      const lang = fenceMatch[1] ?? "";
      const buf = [];
      i++;
      while (i < lines.length && !/^```\s*$/.test(lines[i] ?? "")) {
        buf.push(lines[i] ?? "");
        i++;
      }
      if (i < lines.length) i++;
      const cls = lang ? ` class="language-${escHtml(lang)}"` : "";
      out.push(`<pre><code${cls}>${escHtml(buf.join("\n"))}</code></pre>`);
      continue;
    }

    // Horizontal rule
    if (/^\s*([-*_])\1{2,}\s*$/.test(line)) {
      out.push("<hr />");
      i++;
      continue;
    }

    // Heading
    const headingMatch = /^(#{1,6})\s+(.+?)\s*$/.exec(line);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const rawText = headingMatch[2];
      const id = uniqueId(rawText);
      const rendered = renderInline(rawText);
      out.push(`<h${String(level)} id="${id}">${rendered}</h${String(level)}>`);
      if (level === 2) toc.push({ id, html: rendered });
      i++;
      continue;
    }

    // Blockquote
    if (/^\s*>\s?/.test(line)) {
      const buf = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i] ?? "")) {
        buf.push((lines[i] ?? "").replace(/^\s*>\s?/, ""));
        i++;
      }
      out.push(`<blockquote><p>${renderInline(buf.join(" "))}</p></blockquote>`);
      continue;
    }

    // Table
    const nextLine = lines[i + 1] ?? "";
    if (line.includes("|") && i + 1 < lines.length && isTableSep(nextLine)) {
      const headers = splitRow(line);
      i += 2;
      const rows = [];
      while (i < lines.length && (lines[i] ?? "").includes("|") && (lines[i] ?? "").trim()) {
        rows.push(splitRow(lines[i] ?? ""));
        i++;
      }
      const thead = `<thead><tr>${headers.map((h) => `<th>${renderInline(h)}</th>`).join("")}</tr></thead>`;
      const tbody = `<tbody>${rows
        .map(
          (r) =>
            `<tr>${headers.map((_, idx) => `<td>${renderInline(r[idx] ?? "")}</td>`).join("")}</tr>`,
        )
        .join("")}</tbody>`;
      out.push(`<div class="table-wrap"><table>${thead}${tbody}</table></div>`);
      continue;
    }

    // Unordered list
    if (/^\s*[-*]\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i] ?? "")) {
        const parts = [(lines[i] ?? "").replace(/^\s*[-*]\s+/, "")];
        i++;
        while (
          i < lines.length &&
          (lines[i] ?? "").trim() !== "" &&
          !/^\s*[-*]\s+/.test(lines[i] ?? "") &&
          !/^\s*\d+\.\s+/.test(lines[i] ?? "") &&
          !/^(#{1,6})\s+/.test(lines[i] ?? "") &&
          !/^```/.test(lines[i] ?? "")
        ) {
          parts.push((lines[i] ?? "").trim());
          i++;
        }
        items.push(`<li>${renderInline(parts.join(" "))}</li>`);
      }
      out.push(`<ul>${items.join("")}</ul>`);
      continue;
    }

    // Ordered list
    if (/^\s*\d+\.\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i] ?? "")) {
        const parts = [(lines[i] ?? "").replace(/^\s*\d+\.\s+/, "")];
        i++;
        while (
          i < lines.length &&
          (lines[i] ?? "").trim() !== "" &&
          !/^\s*\d+\.\s+/.test(lines[i] ?? "") &&
          !/^\s*[-*]\s+/.test(lines[i] ?? "") &&
          !/^(#{1,6})\s+/.test(lines[i] ?? "") &&
          !/^```/.test(lines[i] ?? "")
        ) {
          parts.push((lines[i] ?? "").trim());
          i++;
        }
        items.push(`<li>${renderInline(parts.join(" "))}</li>`);
      }
      out.push(`<ol>${items.join("")}</ol>`);
      continue;
    }

    // Paragraph
    const para = [];
    while (
      i < lines.length &&
      (lines[i] ?? "").trim() !== "" &&
      !/^(#{1,6})\s+/.test(lines[i] ?? "") &&
      !/^```/.test(lines[i] ?? "") &&
      !/^\s*([-*_])\1{2,}\s*$/.test(lines[i] ?? "") &&
      !/^\s*>\s?/.test(lines[i] ?? "") &&
      !/^\s*[-*]\s+/.test(lines[i] ?? "") &&
      !/^\s*\d+\.\s+/.test(lines[i] ?? "") &&
      !((lines[i] ?? "").includes("|") && i + 1 < lines.length && isTableSep(lines[i + 1] ?? ""))
    ) {
      para.push((lines[i] ?? "").trim());
      i++;
    }
    if (para.length > 0) {
      out.push(`<p>${renderInline(para.join(" "))}</p>`);
    } else {
      i++;
    }
  }

  return { html: out.join("\n"), toc };
}

export function renderDocHtml(doc, md) {
  const { html, toc } = parseMarkdown(md);
  const navLinks = DOCS.map((d) => {
    const active = d.slug === doc.slug ? ' class="active" aria-current="page"' : "";
    return `<a${active} href="./${d.slug}.html">${escHtml(d.navLabel)}</a>`;
  }).join("\n          ");

  const tocHtml =
    toc.length > 0
      ? `<nav class="toc" aria-label="On this page"><h2>Contents</h2><ul>${toc
          .map((t) => `<li><a href="#${t.id}">${t.html}</a></li>`)
          .join("")}</ul></nav>`
      : "";

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escHtml(doc.title)}</title>
  <meta name="description" content="${escHtml(doc.description)}" />
  <link rel="canonical" href="${SITE_ORIGIN}/${doc.slug}.html" />
  <meta property="og:type" content="article" />
  <meta property="og:site_name" content="Temple8" />
  <meta property="og:title" content="${escHtml(doc.title)}" />
  <meta property="og:description" content="${escHtml(doc.description)}" />
  <meta property="og:url" content="${SITE_ORIGIN}/${doc.slug}.html" />
  <meta name="twitter:card" content="summary" />
  <meta name="twitter:title" content="${escHtml(doc.title)}" />
  <meta name="twitter:description" content="${escHtml(doc.description)}" />
  <meta name="color-scheme" content="dark light" />
  <link rel="icon" type="image/svg+xml" href="./favicon.svg" />
  <link rel="alternate" type="text/markdown" href="./${doc.slug}.md" />
  <style>
    :root {
      --canvas: #0a0d14;
      --surface: #111827;
      --surface-2: #1e293b;
      --border: #1e293b;
      --border-strong: #334155;
      --text: #f1f5f9;
      --muted: #94a3b8;
      --brand: #38bdf8;
      --link: #38bdf8;
      --code-bg: #0f172a;
      --code-fg: #e2e8f0;
      --inline-code-bg: #1e293b;
    }
    @media (prefers-color-scheme: light) {
      :root {
        --canvas: #f8fafc;
        --surface: #f1f5f9;
        --surface-2: #ffffff;
        --border: #cbd5e1;
        --border-strong: #94a3b8;
        --text: #0f172a;
        --muted: #475569;
        --brand: #0284c7;
        --link: #0369a1;
        --code-bg: #0f172a;
        --code-fg: #e2e8f0;
        --inline-code-bg: #e2e8f0;
      }
    }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      background: var(--canvas);
      color: var(--text);
      font: 15px/1.65 system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
    }
    a { color: var(--link); text-decoration: none; }
    a:hover { text-decoration: underline; }
    header {
      position: sticky;
      top: 0;
      z-index: 20;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 10px 14px;
      padding: 10px 20px;
      background: var(--surface-2);
      border-bottom: 1px solid var(--border);
    }
    .brand {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      font-weight: 700;
      font-size: 15px;
      color: var(--text);
      text-decoration: none;
    }
    .brand:hover { text-decoration: none; }
    .brand img { width: 26px; height: 26px; border-radius: 6px; }
    .nav-group {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 10px;
      margin-left: auto;
      font-size: 13px;
    }
    .docs-menu { position: relative; }
    .docs-menu summary {
      list-style: none;
      cursor: pointer;
      padding: 4px 10px;
      border: 1px solid var(--border-strong);
      border-radius: 7px;
      background: var(--surface);
      color: var(--text);
      font: 500 13px/1.4 inherit;
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }
    .docs-menu summary::-webkit-details-marker { display: none; }
    .docs-menu summary::after { content: '▾'; font-size: 11px; color: var(--muted); }
    .docs-menu summary:hover, .docs-menu[open] summary { border-color: var(--brand); color: var(--link); }
    .docs-dropdown {
      position: absolute;
      right: 0;
      top: calc(100% + 6px);
      min-width: 220px;
      padding: 6px;
      background: var(--surface-2);
      border: 1px solid var(--border-strong);
      border-radius: 9px;
      box-shadow: 0 12px 30px rgba(0, 0, 0, 0.35);
      display: flex;
      flex-direction: column;
      gap: 2px;
      z-index: 50;
    }
    .docs-dropdown a {
      display: block;
      padding: 6px 10px;
      border-radius: 6px;
      color: var(--text);
      font-size: 13px;
      white-space: nowrap;
    }
    .docs-dropdown a:hover { background: var(--surface); color: var(--link); text-decoration: none; }
    .docs-dropdown a.active {
      background: color-mix(in srgb, var(--brand) 18%, transparent);
      color: var(--link);
      font-weight: 600;
    }
    .pill-link {
      padding: 4px 10px;
      border: 1px solid var(--border-strong);
      border-radius: 7px;
      background: var(--surface);
      color: var(--text);
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 12px;
    }
    .pill-link:hover { border-color: var(--brand); color: var(--link); text-decoration: none; }
    .layout {
      max-width: 1120px;
      margin: 0 auto;
      padding: 32px 24px 72px;
      display: grid;
      grid-template-columns: 230px minmax(0, 1fr);
      gap: 40px;
      align-items: start;
    }
    @media (max-width: 860px) {
      .layout { grid-template-columns: 1fr; gap: 24px; padding: 20px 16px 48px; }
      .toc { position: static !important; }
    }
    .toc {
      position: sticky;
      top: 66px;
      padding: 14px 16px;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 10px;
      font-size: 13px;
      max-height: calc(100vh - 88px);
      overflow-y: auto;
    }
    .toc h2 {
      margin: 0 0 8px;
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: var(--muted);
    }
    .toc ul { list-style: none; margin: 0; padding: 0; }
    .toc li { margin: 5px 0; }
    .toc a { color: var(--muted); }
    .toc a:hover { color: var(--link); }
    article { min-width: 0; }
    article h1 { font-size: 28px; margin: 0 0 12px; line-height: 1.25; }
    article h2 {
      font-size: 20px;
      margin: 36px 0 12px;
      padding-bottom: 6px;
      border-bottom: 1px solid var(--border);
      scroll-margin-top: 68px;
    }
    article h3 { font-size: 16px; margin: 24px 0 8px; scroll-margin-top: 68px; }
    article p { margin: 0 0 14px; }
    article ul, article ol { margin: 0 0 16px; padding-left: 24px; }
    article li { margin: 5px 0; }
    article hr { border: 0; border-top: 1px solid var(--border); margin: 28px 0; }
    blockquote {
      margin: 0 0 16px;
      padding: 10px 14px;
      border-left: 3px solid var(--brand);
      background: var(--surface);
      border-radius: 0 8px 8px 0;
      color: var(--muted);
    }
    blockquote p { margin: 0; }
    code {
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 0.88em;
      background: var(--inline-code-bg);
      padding: 2px 5px;
      border-radius: 4px;
      border: 1px solid var(--border);
    }
    pre {
      margin: 0 0 18px;
      padding: 14px 16px;
      background: var(--code-bg);
      color: var(--code-fg);
      border: 1px solid var(--border);
      border-radius: 10px;
      overflow-x: auto;
      line-height: 1.5;
    }
    pre code {
      background: none;
      border: 0;
      padding: 0;
      font-size: 13px;
      color: inherit;
    }
    .table-wrap { overflow-x: auto; margin: 0 0 18px; }
    table { width: 100%; border-collapse: collapse; font-size: 13.5px; }
    th, td {
      text-align: left;
      padding: 8px 10px;
      border-bottom: 1px solid var(--border);
      vertical-align: top;
    }
    th {
      background: var(--surface);
      font-weight: 600;
      font-size: 12px;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--muted);
    }
  </style>
</head>
<body>
  <header>
    <a class="brand" href="./">
      <img src="./favicon.svg" alt="Temple8 logo" />
      <span>Temple8</span>
    </a>
    <div class="nav-group">
      <a href="./">Open Studio</a>
      <a href="https://tools.cognotik.com/" target="_blank" rel="noopener noreferrer">Cognotik Tools ↗</a>
      <details class="docs-menu">
        <summary>Docs</summary>
        <nav class="docs-dropdown" aria-label="Documentation">
          ${navLinks}
        </nav>
      </details>
      <a class="pill-link" href="./install.sh" download="install.sh" title="Download curl-able CLI installer">⬇ install.sh</a>
      <a class="pill-link" href="./${doc.slug}.md" title="Raw Markdown source (ideal for AI agents)">Raw .md</a>
    </div>
  </header>
  <main class="layout">
    ${tocHtml}
    <article>
${html}
    </article>
  </main>
</body>
</html>
`;
}

export function readDocMarkdown(doc) {
  return readFileSync(resolve(DOCS_DIR, doc.sourceFile), "utf8");
}

export function getDocAsset(fileName) {
  if (fileName === "install.sh") {
    return {
      fileName: "install.sh",
      contentType: "text/x-shellscript; charset=utf-8",
      source: readFileSync(resolve(ROOT_DIR, "install.sh"), "utf8"),
    };
  }
  for (const doc of DOCS) {
    if (fileName === `${doc.slug}.md`) {
      return {
        fileName,
        contentType: "text/markdown; charset=utf-8",
        source: readDocMarkdown(doc),
      };
    }
    if (fileName === `${doc.slug}.html`) {
      return {
        fileName,
        contentType: "text/html; charset=utf-8",
        source: renderDocHtml(doc, readDocMarkdown(doc)),
      };
    }
  }
  return undefined;
}

export function getAllDocAssets() {
  const assets = [];
  for (const doc of DOCS) {
    const md = readDocMarkdown(doc);
    assets.push({
      fileName: `${doc.slug}.md`,
      contentType: "text/markdown; charset=utf-8",
      source: md,
    });
    assets.push({
      fileName: `${doc.slug}.html`,
      contentType: "text/html; charset=utf-8",
      source: renderDocHtml(doc, md),
    });
  }
  assets.push({
    fileName: "install.sh",
    contentType: "text/x-shellscript; charset=utf-8",
    source: readFileSync(resolve(ROOT_DIR, "install.sh"), "utf8"),
  });
  return assets;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const assets = getAllDocAssets();
  console.log(
    `Rendered ${assets.length} documentation & CLI assets (${DOCS.length} docs x HTML/MD + install.sh).`,
  );
}
