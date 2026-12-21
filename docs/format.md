# Temple8 — File Formats & Portable Filter Reference

## `.t8proj.json` Project Bundle

```json
{
  "version": "0.1.0",
  "title": "Q4 Regional Sales Performance",
  "dialect": "jinja",
  "output_format": "markdown2",
  "template": "# {{ _meta.title }}\n...",
  "datasets": [
    { "name": "sales", "format": "csv", "row_count": 7, "value": [...] }
  ]
}
```

## Portable Filter Standard Library

Available identically across Jinja2, Handlebars, Liquid, and `t8ir`:

- **Text**: `upper`, `lower`, `title`, `trim`, `truncate(len)`, `default(fallback)`, `escape_md`, `escape_html`
- **Numbers**: `round(digits)`, `number(decimals)`, `currency(symbol)`, `percent(decimals)`
- **Collections**: `length`, `first`, `last`, `join(sep)`, `sort_by(field)`, `reverse`, `take(n)`, `sum(field)`, `avg(field)`, `min(field)`, `max(field)`
- **Serialization**: `json`, `json_pretty`
