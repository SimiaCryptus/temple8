use crate::dialects::{emit_dialect, parse_dialect};
use temple8_core::{Dialect, OutputFormat};
use temple8_schema::{SchemaNode, SchemaReport};

/// Deterministic offline heuristic starter-template generator from an inferred `SchemaReport`.
/// Synthesizes in Transform DSL (`.t8x`) when `dialect == Dialect::Transform`, or in Jinja2 IR
/// transpiled to the requested target dialect for text templates.
pub fn synthesize_starter_template(
    schema: &SchemaReport,
    dialect: Dialect,
    output_format: OutputFormat,
) -> String {
    if dialect == Dialect::Transform {
        return synthesize_transform_dsl(schema, output_format);
    }

    let jinja = match output_format {
        OutputFormat::Markdown2 | OutputFormat::Text => synthesize_markdown2_jinja(schema),
        OutputFormat::Html => synthesize_html_jinja(schema),
        OutputFormat::Json | OutputFormat::Yaml | OutputFormat::Toml | OutputFormat::Ndjson => {
            synthesize_json_jinja(schema)
        }
        OutputFormat::Csv => synthesize_csv_jinja(schema),
    };
    if dialect == Dialect::Jinja {
        return jinja;
    }
    let ir = parse_dialect(&jinja, Dialect::Jinja);
    let (emitted, _) = emit_dialect(&ir, dialect);
    emitted
}

fn synthesize_transform_dsl(schema: &SchemaReport, output_format: OutputFormat) -> String {
    let primary_datasets: Vec<&(String, SchemaNode)> = schema
        .root
        .properties
        .iter()
        .filter(|(k, _)| k != "_meta" && k != "data" && k != "rows")
        .collect();

    // For flat tabular outputs (CSV / NDJSON), emit a clean flat array comprehension
    if matches!(output_format, OutputFormat::Csv | OutputFormat::Ndjson) {
        if let Some((name, node)) = primary_datasets.iter().find(|(_, n)| n.is_array()) {
            if let Some(items) = &node.items {
                if !items.properties.is_empty() {
                    let mut out = format!(
                        "// Temple8 Data Transformation DSL ({})\n[for row in {name} => {{\n",
                        output_format.as_str()
                    );
                    let cols: Vec<&(String, SchemaNode)> =
                        items.properties.iter().take(12).collect();
                    for (idx, (col, col_node)) in cols.iter().enumerate() {
                        let comma = if idx + 1 < cols.len() { "," } else { "" };
                        if col_node.is_nullable() {
                            out.push_str(&format!("  {col}: row.{col} ?? null{comma}\n"));
                        } else {
                            out.push_str(&format!("  {col}: row.{col}{comma}\n"));
                        }
                    }
                    out.push_str("}]\n");
                    return out;
                }
            }
            return format!("[for row in {name} => row]\n");
        }
    }

    // Structured object output (JSON / YAML / TOML / fallback)
    let mut out = String::from("// Temple8 Data Transformation DSL (t8x)\n");
    let mut summary_fields = Vec::new();
    let mut body_sections = Vec::new();

    for (name, node) in &primary_datasets {
        if node.is_array() {
            summary_fields.push(format!("    {name}_count: {name} | length"));
            if let Some(items) = &node.items {
                for (col, col_node) in items
                    .properties
                    .iter()
                    .filter(|(_, n)| n.is_numeric())
                    .take(2)
                {
                    let _ = col_node;
                    summary_fields.push(format!(
                        "    total_{col}: {name} | sum(\"{col}\") | round(2)"
                    ));
                }
                if !items.properties.is_empty() {
                    let cols: Vec<&(String, SchemaNode)> =
                        items.properties.iter().take(8).collect();
                    let mut rec = format!("  {name}: [for row in {name} => {{\n");
                    for (idx, (col, _)) in cols.iter().enumerate() {
                        let comma = if idx + 1 < cols.len() { "," } else { "" };
                        rec.push_str(&format!("    {col}: row.{col}{comma}\n"));
                    }
                    rec.push_str("  }]");
                    body_sections.push(rec);
                } else {
                    body_sections.push(format!("  {name}: {name}"));
                }
            } else {
                body_sections.push(format!("  {name}: {name}"));
            }
        } else {
            body_sections.push(format!("  {name}: {name}"));
        }
    }

    out.push_str("{\n");
    out.push_str("  title: _meta.title,\n");
    out.push_str("  generated_at: _meta.generated_at,\n");
    if !summary_fields.is_empty() {
        out.push_str("  summary: {\n");
        out.push_str(&summary_fields.join(",\n"));
        out.push_str("\n  }");
        if !body_sections.is_empty() {
            out.push(',');
        }
        out.push('\n');
    }
    if !body_sections.is_empty() {
        out.push_str(&body_sections.join(",\n"));
        out.push('\n');
    }
    out.push_str("}\n");
    out
}

fn synthesize_json_jinja(schema: &SchemaReport) -> String {
    let primary = schema
        .root
        .properties
        .iter()
        .find(|(k, _)| k != "_meta" && k != "data" && k != "rows")
        .map(|(k, _)| k.as_str())
        .unwrap_or("data");
    format!(
        "{{\n  \"title\": {{{{ _meta.title | json }}}},\n  \"{primary}\": {{{{ {primary} | json_pretty }}}}\n}}\n"
    )
}

fn synthesize_csv_jinja(schema: &SchemaReport) -> String {
    if let Some((name, node)) = schema
        .root
        .properties
        .iter()
        .find(|(k, n)| k != "_meta" && k != "data" && k != "rows" && n.is_array())
    {
        if let Some(items) = &node.items {
            if !items.properties.is_empty() {
                let cols: Vec<&str> = items
                    .properties
                    .iter()
                    .take(8)
                    .map(|(k, _)| k.as_str())
                    .collect();
                let header = cols.join(",");
                let row_cells: Vec<String> = cols
                    .iter()
                    .map(|c| format!("{{{{ row.{c} | default(\"\") }}}}"))
                    .collect();
                return format!(
                    "{header}\n{{% for row in {name} %}}{}\n{{% endfor %}}",
                    row_cells.join(",")
                );
            }
        }
    }
    "{{ data | json }}\n".to_string()
}

fn synthesize_markdown2_jinja(schema: &SchemaReport) -> String {
    let mut out = String::new();
    out.push_str("# {{ _meta.title }}\n\n");
    out.push_str(
        "_Generated with Temple8 (`{{ _meta.dialect }}`) on {{ _meta.generated_at }}_\n\n",
    );

    let primary_datasets: Vec<&(String, SchemaNode)> = schema
        .root
        .properties
        .iter()
        .filter(|(k, _)| k != "_meta" && k != "data" && k != "rows")
        .collect();

    for (name, node) in primary_datasets {
        out.push_str(&format!("## Dataset: `{name}`\n\n"));
        if node.is_array() {
            if let Some(items) = &node.items {
                out.push_str(&format!("- **Total Records:** {{{{ {name} | length }}}}\n"));
                // Numeric KPI callouts
                let numeric_cols: Vec<&str> = items
                    .properties
                    .iter()
                    .filter(|(_, n)| n.is_numeric())
                    .map(|(k, _)| k.as_str())
                    .take(3)
                    .collect();
                for col in &numeric_cols {
                    out.push_str(&format!(
                        "- **Total {col}:** {{{{ {name} | sum(\"{col}\") | number(2) }}}} (Avg: {{{{ {name} | avg(\"{col}\") | number(2) }}}})\n"
                    ));
                }
                out.push('\n');

                // If there is a categorical column + numeric column, add a Markdown2 Vega-Lite chart
                let cat_col = items
                    .properties
                    .iter()
                    .find(|(_, n)| !n.profile.top_values.is_empty() && !n.is_numeric())
                    .map(|(k, _)| k.as_str());
                if let (Some(cat), Some(&num)) = (cat_col, numeric_cols.first()) {
                    out.push_str("### Visual Breakdown\n\n");
                    out.push_str("<<<CHART type=\"application/vnd.vegalite.v5+json\" title=\"");
                    out.push_str(&format!("{num} by {cat}\"\n"));
                    out.push_str("{\n");
                    out.push_str(
                        "  \"$schema\": \"https://vega.github.io/schema/vega-lite/v5.json\",\n",
                    );
                    out.push_str(&format!(
                        "  \"data\": {{ \"values\": {{{{ {name} | json }}}} }},\n"
                    ));
                    out.push_str("  \"mark\": { \"type\": \"bar\", \"cornerRadiusTopLeft\": 4, \"cornerRadiusTopRight\": 4 },\n");
                    out.push_str("  \"encoding\": {\n");
                    out.push_str(&format!(
                        "    \"x\": {{ \"field\": \"{cat}\", \"type\": \"nominal\" }},\n"
                    ));
                    out.push_str(&format!("    \"y\": {{ \"aggregate\": \"sum\", \"field\": \"{num}\", \"type\": \"quantitative\" }}\n"));
                    out.push_str("  }\n");
                    out.push_str("}\nCHART\n\n");
                }

                // Markdown table of records
                if !items.properties.is_empty() {
                    let cols: Vec<&(String, SchemaNode)> =
                        items.properties.iter().take(8).collect();
                    out.push_str("### Records\n\n");
                    out.push('|');
                    for (col, _) in &cols {
                        out.push_str(&format!(" {col} |"));
                    }
                    out.push('\n');
                    out.push('|');
                    for (_, col_node) in &cols {
                        if col_node.is_numeric() {
                            out.push_str(" ---: |");
                        } else {
                            out.push_str(" --- |");
                        }
                    }
                    out.push('\n');
                    out.push_str(&format!("{{% for row in {name} | take(50) %}}\n|"));
                    for (col, col_node) in &cols {
                        if col_node.is_numeric() {
                            out.push_str(&format!(
                                " {{{{ row.{col} | default(0) | number(2) }}}} |"
                            ));
                        } else {
                            out.push_str(&format!(
                                " {{{{ row.{col} | default(\"—\") | escape_md }}}} |"
                            ));
                        }
                    }
                    out.push_str("\n{% else %}\n_No rows available._\n{% endfor %}\n\n");
                }
            }
        } else if node.is_object() {
            for (k, _) in node.properties.iter().take(12) {
                out.push_str(&format!(
                    "- **{k}:** {{{{ {name}.{k} | default(\"—\") }}}}\n"
                ));
            }
            out.push('\n');
        } else {
            out.push_str(&format!("Value: {{{{ {name} | default(\"—\") }}}}\n\n"));
        }
    }

    out
}

fn synthesize_html_jinja(schema: &SchemaReport) -> String {
    let mut out = String::new();
    out.push_str("<article class=\"t8-report\">\n");
    out.push_str("  <header>\n");
    out.push_str("    <h1>{{ _meta.title | escape_html }}</h1>\n");
    out.push_str("    <p class=\"t8-meta\">Generated on {{ _meta.generated_at }} ({{ _meta.dialect }})</p>\n");
    out.push_str("  </header>\n");

    let primary_datasets: Vec<&(String, SchemaNode)> = schema
        .root
        .properties
        .iter()
        .filter(|(k, _)| k != "_meta" && k != "data" && k != "rows")
        .collect();

    for (name, node) in primary_datasets {
        out.push_str(&format!("  <section>\n    <h2>{name}</h2>\n"));
        if node.is_array() {
            if let Some(items) = &node.items {
                out.push_str(&format!(
                    "    <p><strong>Rows:</strong> {{{{ {name} | length }}}}</p>\n"
                ));
                if !items.properties.is_empty() {
                    let cols: Vec<&(String, SchemaNode)> =
                        items.properties.iter().take(8).collect();
                    out.push_str("    <table>\n      <thead>\n        <tr>\n");
                    for (col, _) in &cols {
                        out.push_str(&format!("          <th>{col}</th>\n"));
                    }
                    out.push_str("        </tr>\n      </thead>\n      <tbody>\n");
                    out.push_str(&format!(
                        "        {{% for row in {name} | take(50) %}}\n        <tr>\n"
                    ));
                    for (col, col_node) in &cols {
                        if col_node.is_numeric() {
                            out.push_str(&format!(
                                "          <td class=\"num\">{{{{ row.{col} | default(0) | number(2) }}}}</td>\n"
                            ));
                        } else {
                            out.push_str(&format!(
                                "          <td>{{{{ row.{col} | default(\"—\") | escape_html }}}}</td>\n"
                            ));
                        }
                    }
                    out.push_str(
                        "        </tr>\n        {% endfor %}\n      </tbody>\n    </table>\n",
                    );
                }
            }
        } else if node.is_object() {
            out.push_str("    <dl>\n");
            for (k, _) in node.properties.iter().take(12) {
                out.push_str(&format!(
                    "      <dt>{k}</dt><dd>{{{{ {name}.{k} | default(\"—\") | escape_html }}}}</dd>\n"
                ));
            }
            out.push_str("    </dl>\n");
        }
        out.push_str("  </section>\n");
    }

    out.push_str("</article>\n");
    out
}
