# Temple8 — Agentic Data Report Studio

Turn CSV spreadsheets, JSON/YAML exports, HTML tables, or SQLite queries into polished **Markdown2** reports (with interactive charts and tables) or standalone **HTML** documents—right in your browser or via a single local binary.

## What Makes Temple8 Different

- **Zero Lock-In Templating**: Write in Jinja2, Handlebars, Liquid, or Mustache and switch dialects with one click.
- **Schema-Aware Monaco Editor**: Autocompletes your real dataset columns, shows min/max/null stats on hover, and highlights typos before you render.
- **Works Offline, Supercharged by AI**: Generate starter reports with zero API keys, or pair with `temple8 serve` to use any `genai`-supported LLM (Gemini, Claude, GPT, Ollama, Groq, DeepSeek) with automatic validation and self-repair.
- **Live Markdown2 Preview**: Render GFM tables and rich Markdown2 opaque blocks (`<<<CHART`, `<<<MERMAID`, `<<<STYLE`) safely in real time.
