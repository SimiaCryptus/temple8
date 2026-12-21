use crate::infer::SchemaNode;
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SchemaReportOptions {
    pub include_samples: bool,
    pub max_depth: usize,
}

impl Default for SchemaReportOptions {
    fn default() -> Self {
        Self {
            include_samples: true,
            max_depth: 5,
        }
    }
}

/// Produce a compact, LLM-ready Markdown summary of the inferred schema & statistics.
pub fn format_schema_report_markdown(
    root: &SchemaNode,
    sample_rows: &Map<String, Value>,
    options: &SchemaReportOptions,
) -> String {
    let mut out = String::new();
    out.push_str("# Inferred Data Schema Report\n\n");
    out.push_str("## Available Root Bindings\n\n");

    for (name, node) in &root.properties {
        if name == "_meta" {
            continue;
        }
        render_node(&mut out, name, node, 0, options.max_depth);
    }

    out.push_str("\n### Built-in Metadata (`_meta`)\n");
    out.push_str("- `_meta.title` (string)\n");
    out.push_str("- `_meta.dialect` (string)\n");
    out.push_str("- `_meta.generated_at` (date-time)\n");
    out.push_str("- `_meta.sources` (array of `{ name, format, row_count }`)\n");

    if options.include_samples && !sample_rows.is_empty() {
        out.push_str("\n## Sample Data (Truncated)\n\n");
        for (name, sample) in sample_rows {
            out.push_str(&format!("### `{name}`\n```json\n"));
            if let Ok(pretty) = serde_json::to_string_pretty(sample) {
                if pretty.len() > 2000 {
                    out.push_str(&pretty[..2000]);
                    out.push_str("\n... (truncated)");
                } else {
                    out.push_str(&pretty);
                }
            }
            out.push_str("\n```\n\n");
        }
    }

    out
}

fn render_node(out: &mut String, path: &str, node: &SchemaNode, depth: usize, max_depth: usize) {
    let indent = "  ".repeat(depth);
    let types = node
        .types
        .iter()
        .map(|t| t.as_str())
        .collect::<Vec<_>>()
        .join(" | ");

    let mut meta_parts = Vec::new();
    if let Some(fmt) = node.profile.semantic_format {
        meta_parts.push(format!("format={}", fmt.as_str()));
    }
    if node.profile.null_count > 0 {
        meta_parts.push(format!("nulls={}", node.profile.null_count));
    }
    if let Some(num) = &node.profile.numeric {
        meta_parts.push(format!(
            "min={:.2}, max={:.2}, mean={:.2}",
            num.min, num.max, num.mean
        ));
    }
    if !node.profile.top_values.is_empty() {
        let vals = node
            .profile
            .top_values
            .iter()
            .take(5)
            .map(|tv| format!("{} ({})", tv.value, tv.count))
            .collect::<Vec<_>>()
            .join(", ");
        meta_parts.push(format!("top=[{vals}]"));
    } else if !node.profile.examples.is_empty() && !node.is_object() && !node.is_array() {
        let ex = node
            .profile
            .examples
            .iter()
            .take(2)
            .map(|v| v.to_string())
            .collect::<Vec<_>>()
            .join(", ");
        meta_parts.push(format!("e.g. {ex}"));
    }

    if let Some(items) = &node.items {
        meta_parts.push(format!("rows={}", items.profile.count));
        if node.profile.is_uniform_table == Some(true) {
            meta_parts.push("tabular".to_string());
        }
    }

    let suffix = if meta_parts.is_empty() {
        String::new()
    } else {
        format!(" — {}", meta_parts.join("; "))
    };
    out.push_str(&format!("{indent}- `{path}` ({types}){suffix}\n"));

    if depth >= max_depth {
        return;
    }

    if let Some(items) = &node.items {
        if !items.properties.is_empty() {
            for (k, v) in &items.properties {
                render_node(out, &format!("{path}[].{k}"), v, depth + 1, max_depth);
            }
        }
    } else {
        for (k, v) in &node.properties {
            render_node(out, &format!("{path}.{k}"), v, depth + 1, max_depth);
        }
    }
}
