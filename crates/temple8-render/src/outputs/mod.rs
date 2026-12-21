use crate::filter_ops::escape_html;
use crate::RenderError;
use temple8_core::{Diagnostic, OutputFormat};

/// Finalize rendered template output according to the target `OutputFormat`
/// and emit format-specific validation diagnostics (e.g. unclosed Markdown2 `<<<TOKEN` fences).
pub fn finalize_output(
    rendered_body: &str,
    format: OutputFormat,
    title: &str,
    wrap_standalone_html: bool,
) -> Result<(String, Vec<Diagnostic>), RenderError> {
    match format {
        OutputFormat::Markdown2 => {
            let diags = validate_markdown2_fences(rendered_body);
            Ok((rendered_body.to_string(), diags))
        }
        OutputFormat::Html => {
            if wrap_standalone_html && !rendered_body.trim_start().to_ascii_lowercase().starts_with("<!doctype") {
                let wrapped = format!(
                    r#"<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>{title}</title>
  <style>
    :root {{ color-scheme: light dark; font-family: system-ui, -apple-system, sans-serif; }}
    body {{ max-width: 960px; margin: 2rem auto; padding: 0 1.25rem; line-height: 1.6; }}
    table {{ width: 100%; border-collapse: collapse; margin: 1rem 0; font-size: 0.92rem; }}
    th, td {{ border: 1px solid #cbd5e1; padding: 0.5rem 0.75rem; text-align: left; }}
    th {{ background: rgba(100, 116, 139, 0.12); font-weight: 600; }}
    td.num {{ text-align: right; font-variant-numeric: tabular-nums; }}
    .t8-meta {{ color: #64748b; font-size: 0.875rem; }}
    @media print {{ body {{ max-width: none; margin: 0; }} }}
  </style>
</head>
<body>
{rendered_body}
</body>
</html>
"#,
                    title = escape_html(title),
                    rendered_body = rendered_body
                );
                Ok((wrapped, vec![]))
            } else {
                Ok((rendered_body.to_string(), vec![]))
            }
        }
        OutputFormat::Text => Ok((rendered_body.to_string(), vec![])),
    }
}

/// Validate that every Markdown2 `<<<TOKEN ...` opaque resource block has a matching closing `TOKEN` line.
fn validate_markdown2_fences(src: &str) -> Vec<Diagnostic> {
    let mut diags = Vec::new();
    let mut active_token: Option<(String, usize)> = None;
    for (idx, line) in src.lines().enumerate() {
        let trimmed = line.trim();
        if let Some((ref tok, _)) = active_token {
            if trimmed == tok {
                active_token = None;
            }
        } else if let Some(rest) = trimmed.strip_prefix("<<<") {
            let tok = rest.split_whitespace().next().unwrap_or("").to_string();
            if !tok.is_empty() {
                active_token = Some((tok, idx + 1));
            }
        }
    }
    if let Some((tok, line_no)) = active_token {
        diags.push(Diagnostic::error(
            "T8-MD2-UNCLOSED",
            format!("unclosed Markdown2 opaque resource block '<<<{tok}' opened on line {line_no}"),
            None,
        ));
    }
    diags
}

#[cfg(test)]
mod tests {
    use crate::{render_report, RenderOptions};
    use temple8_core::{DataContext, Dataset, Dialect, OutputFormat};
    use temple8_ir::transpile;

    #[test]
    fn cross_dialect_equivalence() {
        let mut ctx = DataContext::new();
        ctx.add_dataset(Dataset {
            name: "items".into(),
            format: "json".into(),
            source_label: None,
            row_count: Some(2),
            value: serde_json::json!([
                {"name": "Alpha", "price": 12.5},
                {"name": "Beta", "price": 100.0}
            ]),
            warnings: vec![],
        });

        let jinja = "# Report\nTotal: {{ items | sum(\"price\") | currency(\"$\") }}\n{% for r in items %}- {{ r.name | upper }}: {{ r.price | number(2) }}\n{% endfor %}";

        let r_jinja = render_report(
            jinja,
            &ctx,
            &RenderOptions {
                dialect: Dialect::Jinja,
                output_format: OutputFormat::Markdown2,
                ..Default::default()
            },
        )
        .expect("jinja render");

        let hbs = transpile(jinja, Dialect::Jinja, Dialect::Handlebars);
        let r_hbs = render_report(
            &hbs.source,
            &ctx,
            &RenderOptions {
                dialect: Dialect::Handlebars,
                output_format: OutputFormat::Markdown2,
                ..Default::default()
            },
        )
        .expect("hbs render");

        let liq = transpile(jinja, Dialect::Jinja, Dialect::Liquid);
        let r_liq = render_report(
            &liq.source,
            &ctx,
            &RenderOptions {
                dialect: Dialect::Liquid,
                output_format: OutputFormat::Markdown2,
                ..Default::default()
            },
        )
        .expect("liquid render");

        assert_eq!(r_jinja.rendered_body, r_hbs.rendered_body);
        assert_eq!(r_jinja.rendered_body, r_liq.rendered_body);
        assert!(r_jinja.rendered_body.contains("$112.50"));
        assert!(r_jinja.rendered_body.contains("- ALPHA: 12.50"));
    }
}
