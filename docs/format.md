# Temple8 — Data, Template, Transform DSL (`.t8x`) & Project Format Specification

This document specifies all file formats, input ingestion rules, the `.t8x` Data Transformation DSL grammar, the 42-filter portable standard library, and the `.t8proj.json` project bundle schema.

---

## 1. Input Data Formats (`temple8-ingest`)

All text inputs are UTF-8. Format is auto-detected from file extension or content heuristics, or overridden via `options.format`.

| Format | Extensions | Notes & Type Sniffing |
| :--- | :--- | :--- |
| **JSON** | `.json` | Standard RFC 8259 JSON; preserves object key insertion order (`preserve_order`). |
| **NDJSON** | `.ndjson`, `.jsonl` | One JSON value per non-empty line; yields a JSON array of records. |
| **YAML 1.2** | `.yaml`, `.yml` | Parsed via `serde-saphyr` into JSON `Value`. |
| **CSV / TSV** | `.csv`, `.tsv` | Header row defines object keys. Safely sniffs booleans, integers, floats, and nulls unless `raw_strings: true`. |
| **HTML Tables** | `.html`, `.htm` | Extracts `<table>` elements via `scraper`, mapping `<thead>`/`<th>` headers to row objects. |
| **TOML** | `.toml` | Standard TOML v1.0 tables/arrays mapped to JSON `Value`. |
| **SQLite** _(CLI / Local Host only)_ | `.db`, `.sqlite`, `.sqlite3` | Read-only `SELECT` query executed via bundled `rusqlite` (`SQLITE_OPEN_READ_ONLY`). |

---

## 2. Project Bundle Format (`.t8proj.json`)

- **Extension:** `.t8proj.json`
- **MIME Type:** `application/json; charset=utf-8`
- **Current Version:** `"0.1.0"`

### Schema

```ts
interface ProjectBundle {
  version: "0.1.0";
  title: string;
  dialect: "jinja" | "handlebars" | "liquid" | "mustache" | "transform";
  output_format: "markdown2" | "html" | "text" | "json" | "ndjson" | "yaml" | "csv" | "toml";
  template: string;
  datasets: Array<{
    name: string;
    format: string;
    source_label?: string;
    row_count?: number;
    value: unknown;
    warnings?: string[];
  }>;
}
```

### Complete Example

```json
{
  "version": "0.1.0",
  "title": "Q4 Regional Sales Performance",
  "dialect": "jinja",
  "output_format": "markdown2",
  "template": "# {{ _meta.title }}\n\nTotal Revenue: **{{ sales | sum(\"revenue\") | currency(\"$\") }}**\n",
  "datasets": [
    {
      "name": "sales",
      "format": "csv",
      "source_label": "sales.csv",
      "row_count": 2,
      "value": [
        { "region": "North America", "rep": "Ava", "revenue": 42000 },
        { "region": "Europe", "rep": "Liam", "revenue": 38500 }
      ]
    }
  ]
}
```

---

## 3. Data Transformation DSL (`.t8x`) Grammar

The `.t8x` DSL evaluates to a typed JSON `Value` for lossless serialization to `json`, `ndjson`, `yaml`, `csv`, or `toml`.

### EBNF Grammar

```ebnf
program       ::= { let_stmt } expr ;
let_stmt      ::= "let" ident "=" expr ";" ;

expr          ::= if_expr | pipe_expr ;
if_expr       ::= "if" expr "then" expr "else" expr ;
pipe_expr     ::= coalesce_expr { "|" filter_call } ;
coalesce_expr ::= or_expr { "??" or_expr } ;
or_expr       ::= and_expr { "||" and_expr } ;
and_expr      ::= eq_expr { "&&" eq_expr } ;
eq_expr       ::= cmp_expr { ("==" | "!=") cmp_expr } ;
cmp_expr      ::= add_expr { ("<" | "<=" | ">" | ">=") add_expr } ;
add_expr      ::= mul_expr { ("+" | "-") mul_expr } ;
mul_expr      ::= unary_expr { ("*" | "/" | "%") unary_expr } ;
unary_expr    ::= ("!" | "-") unary_expr | postfix_expr ;
postfix_expr  ::= primary { "." ident | "[" expr "]" } ;

primary       ::= literal | ident | "(" expr ")" | object_lit | array_or_comp ;
object_lit    ::= "{" [ obj_entry { "," obj_entry } [ "," ] ] "}" ;
obj_entry     ::= "..." expr
                | "[" expr "]" ":" expr
                | (ident | string) ":" expr
                | ident ;
array_or_comp ::= "[" "for" ident [ "," ident ] "in" expr [ "if" expr ] "=>" expr "]"
                | "[" [ arr_entry { "," arr_entry } [ "," ] ] "]" ;
arr_entry     ::= "..." expr | expr ;
filter_call   ::= ident [ "(" [ expr { "," expr } ] ")" ] ;
```

Comments use `// line comment` or `/* block comment */`.

### Complete `.t8x` Example

```text
// Aggregate sales by region and emit a clean structured summary
let total = sales | sum("revenue");
let active = sales | where("revenue", ">", 0);

{
  report: _meta.title,
  generated_at: _meta.generated_at,
  total_revenue: total | round(2),
  regions: [
    for g in active | group_by("region") => {
      region: g.key,
      count: g.count,
      revenue: g.items | sum("revenue") | round(2),
      share_pct: if total > 0 then ((g.items | sum("revenue")) / total) | percent(1) else "0.0%"
    }
  ]
}
```

---

## 4. Portable Filter Standard Library (42 Filters)

All 42 filters behave identically across **Jinja2**, **Handlebars**, **Liquid**, **`t8ir`**, and **Transform DSL (`.t8x`)**.

### Text & Escaping (10)

| Filter | Description |
| :--- | :--- |
| `upper` | Convert string to uppercase |
| `lower` | Convert string to lowercase |
| `title` | Convert string to title case |
| `trim` | Trim leading and trailing whitespace |
| `truncate(len)` | Truncate string to at most `len` characters |
| `default(fallback)` | Return `fallback` when value is null or empty |
| `escape_md` | Escape Markdown table/inline special characters |
| `escape_html` | Escape HTML entities (`&`, `<`, `>`, `"`, `'`) |
| `replace(from, to)` | Replace occurrences of `from` with `to` in a string |
| `split(sep)` | Split a string into an array of substrings |

### Numbers & Formatting (4)

| Filter | Description |
| :--- | :--- |
| `round(digits)` | Round a number to `digits` decimal places |
| `number(decimals)` | Format number with thousands separators |
| `currency(symbol)` | Format number as currency (e.g. `$1,234.56`) |
| `percent(decimals)` | Format ratio as percentage (`0.25` → `25.0%`) |

### Collections & Aggregations (17)

| Filter | Description |
| :--- | :--- |
| `length` | Count items in array/object or characters in string |
| `first` | Return first item of an array |
| `last` | Return last item of an array |
| `join(sep)` | Join array elements into a string |
| `sort_by(field)` | Sort an array of objects by `field` |
| `reverse` | Reverse an array or string |
| `take(n)` | Take at most `n` items from an array |
| `skip(n)` | Skip the first `n` elements of an array |
| `sum(field?)` | Sum numeric values or a numeric `field` across an array |
| `avg(field?)` | Average numeric values or a numeric `field` across an array |
| `min(field?)` | Minimum numeric value or `field` across an array |
| `max(field?)` | Maximum numeric value or `field` across an array |
| `where(field, op_or_val, val?)` | Filter array of objects (`==`, `!=`, `>`, `>=`, `<`, `<=`, `contains`) |
| `pluck(field)` | Extract a single `field` from each object in an array |
| `group_by(field)` | Group array of objects into `[{ key, count, items }]` |
| `unique(field?)` | Deduplicate array elements (optionally by object `field`) |
| `flatten` | Flatten one level of nested arrays |

### Objects, Serialization & Type Conversion (11)

| Filter | Description |
| :--- | :--- |
| `pick(f1, f2, ...)` | Keep only the listed fields on an object or array of objects |
| `omit(f1, f2, ...)` | Remove the listed fields from an object or array of objects |
| `keys` | Return an array of keys from an object |
| `values` | Return an array of values from an object |
| `entries` | Convert an object into `[{ key, value }]` records |
| `merge(other)` | Shallow-merge another object into the input object |
| `json` | Serialize value as compact JSON (useful inside Markdown2 chart blocks) |
| `json_pretty` | Serialize value as pretty-printed JSON |
| `to_number` | Convert value to a number (or `null` if unparseable) |
| `to_string` | Convert value to its string representation |
| `to_bool` | Convert value to a boolean |

---

## 5. Markdown2 Opaque Blocks & Validation

When `--output-format markdown2` is active, Temple8 preserves and validates Markdown2 opaque resource blocks (`<<<CHART ... CHART`, `<<<MERMAID ... MERMAID`, `<<<STYLE ... STYLE`, etc.) and emits a diagnostic if any opening `<<<TOKEN` fence is unclosed.

---

## 6. Versioning & Compatibility

- `.t8proj.json` follows semantic versioning (`"0.1.0"`). Unknown top-level fields are ignored on load for forward compatibility.
- Output formats and `.t8x` syntax remain backward-compatible within a major version.
