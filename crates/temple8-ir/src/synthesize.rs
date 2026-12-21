use crate::dialects::{emit_dialect, parse_dialect};
use temple8_core::{Dialect, OutputFormat};
use temple8_schema::{SchemaNode, SchemaReport};

/// Deterministic offline heuristic starter-template generator from an inferred `SchemaReport`.
/// Synthesizes in Jinja2 IR first, then emits to the requested target dialect.
pub fn synthesize_starter_template(
    schema: &SchemaReport,
    dialect: Dialect,
    output_format: OutputFormat,
) -> String {
    let jinja = match output_format {
        OutputFormat::Markdown2 | OutputFormat::Text => synthesize_markdown2_jinja(schema),
        OutputFormat::Html => synthesize_html_jinja(schema),
    };
    if dialect == Dialect::Jinja {
        return jinja;
    }
    let ir = parse_dialect(&jinja, Dialect::Jinja);
    let (emitted, _) = emit_dialect(&ir, dialect);
    emitted
}

fn synthesize_markdown2_jinja(schema: &SchemaReport) -> String {
    let mut out = String::new();
    out.push_str("# {{ _meta.title }}\n\n");
    out.push_str("_Generated with Temple8 (`{{ _meta.dialect }}`) on {{ _meta.generated_at }}_\n\n");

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
                    out.push_str("  \"$schema\": \"https://vega.github.io/schema/vega-lite/v5.json\",\n");
                    out.push_str(&format!("  \"data\": {{ \"values\": {{{{ {name} | json }}}} }},\n"));
                    out.push_str("  \"mark\": { \"type\": \"bar\", \"cornerRadiusTopLeft\": 4, \"cornerRadiusTopRight\": 4 },\n");
                    out.push_str("  \"encoding\": {\n");
                    out.push_str(&format!("    \"x\": {{ \"field\": \"{cat}\", \"type\": \"nominal\" }},\n"));
                    out.push_str(&format!("    \"y\": {{ \"aggregate\": \"sum\", \"field\": \"{num}\", \"type\": \"quantitative\" }}\n"));
                    out.push_str("  }\n");
                    out.push_str("}\nCHART\n\n");
                }

                // Markdown table of records
                if !items.properties.is_empty() {
                    let cols: Vec<&(String, SchemaNode)> = items.properties.iter().take(8).collect();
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
                            out.push_str(&format!(" {{{{ row.{col} | default(0) | number(2) }}}} |"));
                        } else {
                            out.push_str(&format!(" {{{{ row.{col} | default(\"—\") | escape_md }}}} |"));
                        }
                    }
                    out.push_str("\n{% else %}\n_No rows available._\n{% endfor %}\n\n");
                }
            }
        } else if node.is_object() {
            for (k, _) in node.properties.iter().take(12) {
                out.push_str(&format!("- **{k}:** {{{{ {name}.{k} | default(\"—\") }}}}\n"));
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
                    let cols: Vec<&(String, SchemaNode)> = items.properties.iter().take(8).collect();
                    out.push_str("    <table>\n      <thead>\n        <tr>\n");
                    for (col, _) in &cols {
                        out.push_str(&format!("          <th>{col}</th>\n"));
                    }
                    out.push_str("        </tr>\n      </thead>\n      <tbody>\n");
                    out.push_str(&format!("        {{% for row in {name} | take(50) %}}\n        <tr>\n"));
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
                    out.push_str("        </tr>\n        {% endfor %}\n      </tbody>\n    </table>\n");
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
