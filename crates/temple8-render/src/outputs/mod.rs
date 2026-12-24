use crate::filter_ops::{escape_html, val_to_string};
use crate::RenderError;
use serde_json::{Map, Value};
use temple8_core::{Diagnostic, OutputFormat};

/// Serialize a structured `serde_json::Value` (produced by the Data Transformation DSL)
/// into the requested `OutputFormat`.
pub fn finalize_value(
    value: &Value,
    format: OutputFormat,
    title: &str,
    wrap_standalone_html: bool,
) -> Result<(String, Vec<Diagnostic>), RenderError> {
    match format {
        OutputFormat::Json => {
            let text = serde_json::to_string_pretty(value)
                .map_err(|e| RenderError::Output(format!("JSON serialization failed: {e}")))?;
            Ok((format!("{text}\n"), vec![]))
        }
        OutputFormat::Ndjson => {
            let mut diags = Vec::new();
            let mut out = String::new();
            match value {
                Value::Array(arr) => {
                    for item in arr {
                        let line = serde_json::to_string(item).map_err(|e| {
                            RenderError::Output(format!("NDJSON serialization failed: {e}"))
                        })?;
                        out.push_str(&line);
                        out.push('\n');
                    }
                }
                other => {
                    diags.push(Diagnostic::info(
                        "T8-NDJSON-SINGLE",
                        "root value is not an array; serialized as a single NDJSON record",
                        None,
                    ));
                    let line = serde_json::to_string(other).map_err(|e| {
                        RenderError::Output(format!("NDJSON serialization failed: {e}"))
                    })?;
                    out.push_str(&line);
                    out.push('\n');
                }
            }
            Ok((out, diags))
        }
        OutputFormat::Yaml => {
            let text = serde_saphyr::to_string(value)
                .map_err(|e| RenderError::Output(format!("YAML serialization failed: {e}")))?;
            Ok((text, vec![]))
        }
        OutputFormat::Csv => serialize_value_csv(value),
        OutputFormat::Toml => serialize_value_toml(value),
        OutputFormat::Markdown2 => {
            let pretty = serde_json::to_string_pretty(value)
                .map_err(|e| RenderError::Output(format!("JSON serialization failed: {e}")))?;
            let md = format!("# {title}\n\n```json\n{pretty}\n```\n");
            Ok((md, vec![]))
        }
        OutputFormat::Html => {
            let pretty = serde_json::to_string_pretty(value)
                .map_err(|e| RenderError::Output(format!("JSON serialization failed: {e}")))?;
            let body = format!("<pre><code>{}</code></pre>", escape_html(&pretty));
            let (out, _, diags) =
                finalize_output(&body, OutputFormat::Html, title, wrap_standalone_html)?;
            Ok((out, diags))
        }
        OutputFormat::Text => {
            let pretty = serde_json::to_string_pretty(value)
                .map_err(|e| RenderError::Output(format!("JSON serialization failed: {e}")))?;
            Ok((format!("{pretty}\n"), vec![]))
        }
    }
}

fn serialize_value_csv(value: &Value) -> Result<(String, Vec<Diagnostic>), RenderError> {
    let mut diags = Vec::new();
    let mut wtr = csv::Writer::from_writer(Vec::new());

    match value {
        Value::Array(arr) if arr.is_empty() => {
            diags.push(Diagnostic::warning(
                "T8-CSV-EMPTY",
                "transformed array is empty; CSV output has no rows",
                None,
            ));
            return Ok((String::new(), diags));
        }
        Value::Array(arr) => {
            if arr.iter().all(|v| v.is_object()) {
                let mut headers: Vec<String> = Vec::new();
                for item in arr {
                    if let Value::Object(map) = item {
                        for k in map.keys() {
                            if !headers.contains(k) {
                                headers.push(k.clone());
                            }
                        }
                    }
                }
                wtr.write_record(&headers)
                    .map_err(|e| RenderError::Output(format!("CSV header error: {e}")))?;
                for item in arr {
                    let row: Vec<String> = headers
                        .iter()
                        .map(|h| match item.get(h) {
                            None | Some(Value::Null) => String::new(),
                            Some(Value::String(s)) => s.clone(),
                            Some(Value::Bool(b)) => b.to_string(),
                            Some(Value::Number(n)) => n.to_string(),
                            Some(nested) => serde_json::to_string(nested)
                                .unwrap_or_else(|_| val_to_string(nested)),
                        })
                        .collect();
                    wtr.write_record(&row)
                        .map_err(|e| RenderError::Output(format!("CSV row error: {e}")))?;
                }
            } else {
                wtr.write_record(["value"])
                    .map_err(|e| RenderError::Output(format!("CSV header error: {e}")))?;
                for item in arr {
                    let cell = match item {
                        Value::Null => String::new(),
                        other => val_to_string(other),
                    };
                    wtr.write_record([cell])
                        .map_err(|e| RenderError::Output(format!("CSV row error: {e}")))?;
                }
            }
        }
        Value::Object(map) => {
            // If object contains a single array-of-objects field? Keep it predictable: serialize as key,value or single row
            diags.push(Diagnostic::info(
                "T8-CSV-OBJECT",
                "root value is an object; serialized as a single-row CSV table (return an array of objects for multi-row CSV)",
                None,
            ));
            let headers: Vec<String> = map.keys().cloned().collect();
            wtr.write_record(&headers)
                .map_err(|e| RenderError::Output(format!("CSV header error: {e}")))?;
            let row: Vec<String> = headers
                .iter()
                .map(|h| match map.get(h) {
                    None | Some(Value::Null) => String::new(),
                    Some(v) => val_to_string(v),
                })
                .collect();
            wtr.write_record(&row)
                .map_err(|e| RenderError::Output(format!("CSV row error: {e}")))?;
        }
        scalar => {
            wtr.write_record(["value"])
                .map_err(|e| RenderError::Output(format!("CSV header error: {e}")))?;
            wtr.write_record([val_to_string(scalar)])
                .map_err(|e| RenderError::Output(format!("CSV row error: {e}")))?;
        }
    }

    let bytes = wtr
        .into_inner()
        .map_err(|e| RenderError::Output(format!("CSV flush error: {e}")))?;
    let text = String::from_utf8(bytes)
        .map_err(|e| RenderError::Output(format!("CSV UTF-8 error: {e}")))?;
    Ok((text, diags))
}

fn serialize_value_toml(value: &Value) -> Result<(String, Vec<Diagnostic>), RenderError> {
    let mut diags = Vec::new();
    let mut stripped_nulls = false;
    let sanitized = strip_nulls_for_toml(value, &mut stripped_nulls);
    if stripped_nulls {
        diags.push(Diagnostic::warning(
            "T8-TOML-NULL-OMITTED",
            "TOML does not support null values; null fields were omitted from TOML output",
            None,
        ));
    }

    let root = match sanitized {
        Value::Object(map) => Value::Object(map),
        other => {
            diags.push(Diagnostic::info(
                "T8-TOML-WRAPPED",
                "TOML requires a top-level table; non-object root value was wrapped under `items`",
                None,
            ));
            let mut m = Map::new();
            m.insert("items".to_string(), other);
            Value::Object(m)
        }
    };

    let text = toml::to_string_pretty(&root)
        .map_err(|e| RenderError::Output(format!("TOML serialization failed: {e}")))?;
    Ok((text, diags))
}

fn strip_nulls_for_toml(value: &Value, stripped: &mut bool) -> Value {
    match value {
        Value::Object(map) => {
            let mut out = Map::new();
            for (k, v) in map {
                if v.is_null() {
                    *stripped = true;
                } else {
                    out.insert(k.clone(), strip_nulls_for_toml(v, stripped));
                }
            }
            Value::Object(out)
        }
        Value::Array(arr) => {
            let mut out = Vec::new();
            for item in arr {
                if item.is_null() {
                    *stripped = true;
                } else {
                    out.push(strip_nulls_for_toml(item, stripped));
                }
            }
            Value::Array(out)
        }
        other => other.clone(),
    }
}

/// Finalize rendered template output according to the target `OutputFormat`
/// and emit format-specific validation diagnostics (e.g. unclosed Markdown2 `<<<TOKEN` fences
/// or malformed JSON/YAML/TOML/CSV/NDJSON output).
pub fn finalize_output(
    rendered_body: &str,
    format: OutputFormat,
    title: &str,
    wrap_standalone_html: bool,
) -> Result<(String, Option<Value>, Vec<Diagnostic>), RenderError> {
    match format {
        OutputFormat::Markdown2 => {
            let diags = validate_markdown2_fences(rendered_body);
            Ok((rendered_body.to_string(), None, diags))
        }
        OutputFormat::Html => {
            if wrap_standalone_html
                && !rendered_body
                    .trim_start()
                    .to_ascii_lowercase()
                    .starts_with("<!doctype")
            {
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
                Ok((wrapped, None, vec![]))
            } else {
                Ok((rendered_body.to_string(), None, vec![]))
            }
        }
        OutputFormat::Text => Ok((rendered_body.to_string(), None, vec![])),
        OutputFormat::Json => match serde_json::from_str::<Value>(rendered_body) {
            Ok(v) => {
                let pretty =
                    serde_json::to_string_pretty(&v).unwrap_or_else(|_| rendered_body.to_string());
                Ok((format!("{pretty}\n"), Some(v), vec![]))
            }
            Err(e) => Ok((
                rendered_body.to_string(),
                None,
                vec![Diagnostic::error(
                    "T8-JSON-INVALID",
                    format!("rendered output is not valid JSON: {e}"),
                    None,
                )],
            )),
        },
        OutputFormat::Ndjson => {
            let mut items = Vec::new();
            let mut diags = Vec::new();
            for (idx, line) in rendered_body.lines().enumerate() {
                let trimmed = line.trim();
                if trimmed.is_empty() {
                    continue;
                }
                match serde_json::from_str::<Value>(trimmed) {
                    Ok(v) => items.push(v),
                    Err(e) => diags.push(Diagnostic::error(
                        "T8-NDJSON-INVALID",
                        format!("line {} is not valid JSON: {e}", idx + 1),
                        None,
                    )),
                }
            }
            let val = if diags.is_empty() {
                Some(Value::Array(items))
            } else {
                None
            };
            Ok((rendered_body.to_string(), val, diags))
        }
        OutputFormat::Yaml => match serde_saphyr::from_str::<Value>(rendered_body) {
            Ok(v) => Ok((rendered_body.to_string(), Some(v), vec![])),
            Err(e) => Ok((
                rendered_body.to_string(),
                None,
                vec![Diagnostic::error(
                    "T8-YAML-INVALID",
                    format!("rendered output is not valid YAML: {e}"),
                    None,
                )],
            )),
        },
        OutputFormat::Toml => match toml::from_str::<Value>(rendered_body) {
            Ok(v) => Ok((rendered_body.to_string(), Some(v), vec![])),
            Err(e) => Ok((
                rendered_body.to_string(),
                None,
                vec![Diagnostic::error(
                    "T8-TOML-INVALID",
                    format!("rendered output is not valid TOML: {e}"),
                    None,
                )],
            )),
        },
        OutputFormat::Csv => {
            let mut rdr = csv::ReaderBuilder::new()
                .has_headers(true)
                .from_reader(rendered_body.as_bytes());
            match rdr.headers().cloned() {
                Ok(headers) => {
                    let mut rows = Vec::new();
                    let mut diags = Vec::new();
                    for (idx, rec) in rdr.records().enumerate() {
                        match rec {
                            Ok(r) => {
                                let mut obj = Map::new();
                                for (i, h) in headers.iter().enumerate() {
                                    obj.insert(
                                        h.to_string(),
                                        Value::String(r.get(i).unwrap_or("").to_string()),
                                    );
                                }
                                rows.push(Value::Object(obj));
                            }
                            Err(e) => diags.push(Diagnostic::error(
                                "T8-CSV-INVALID",
                                format!("CSV parse error on row {}: {e}", idx + 1),
                                None,
                            )),
                        }
                    }
                    let val = if diags.is_empty() {
                        Some(Value::Array(rows))
                    } else {
                        None
                    };
                    Ok((rendered_body.to_string(), val, diags))
                }
                Err(e) => Ok((
                    rendered_body.to_string(),
                    None,
                    vec![Diagnostic::error(
                        "T8-CSV-INVALID",
                        format!("rendered output is not valid CSV: {e}"),
                        None,
                    )],
                )),
            }
        }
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

    #[test]
    fn transform_dsl_renders_to_all_data_formats() {
        let mut ctx = DataContext::new();
        ctx.add_dataset(Dataset {
            name: "sales".into(),
            format: "csv".into(),
            source_label: None,
            row_count: Some(3),
            value: serde_json::json!([
                {"rep": "Elena", "region": "NA", "revenue": 140.0, "notes": null},
                {"rep": "Marcus", "region": "EU", "revenue": 110.0, "notes": "DACH"},
                {"rep": "Devon", "region": "NA", "revenue": 90.0, "notes": null}
            ]),
            warnings: vec![],
        });

        let obj_dsl = r#"
let total = sales | sum("revenue");
let by_region = sales | group_by("region");
{
  total_revenue: total,
  high_earners: sales | where("revenue", ">=", 100) | pluck("rep"),
  regions: [for g in by_region => {
    region: g.key,
    count: g.count,
    revenue: g.items | sum("revenue")
  }]
}
"#;

        // JSON
        let r_json = render_report(
            obj_dsl,
            &ctx,
            &RenderOptions {
                dialect: Dialect::Transform,
                output_format: OutputFormat::Json,
                ..Default::default()
            },
        )
        .expect("json transform");
        let v: serde_json::Value =
            serde_json::from_str(&r_json.output_content).expect("valid json");
        assert_eq!(v["total_revenue"], 340);
        assert_eq!(v["high_earners"], serde_json::json!(["Elena", "Marcus"]));
        assert_eq!(v["regions"].as_array().unwrap().len(), 2);
        assert!(r_json.output_value.is_some());

        // YAML
        let r_yaml = render_report(
            obj_dsl,
            &ctx,
            &RenderOptions {
                dialect: Dialect::Transform,
                output_format: OutputFormat::Yaml,
                ..Default::default()
            },
        )
        .expect("yaml transform");
        assert!(r_yaml.output_content.contains("total_revenue: 340"));
        let yaml_parsed: serde_json::Value =
            serde_saphyr::from_str(&r_yaml.output_content).expect("valid yaml");
        assert_eq!(yaml_parsed["total_revenue"], 340);

        // TOML
        let r_toml = render_report(
            obj_dsl,
            &ctx,
            &RenderOptions {
                dialect: Dialect::Transform,
                output_format: OutputFormat::Toml,
                ..Default::default()
            },
        )
        .expect("toml transform");
        assert!(r_toml.output_content.contains("total_revenue = 340"));

        // Flat array DSL -> CSV and NDJSON
        let flat_dsl = r#"
[for r, i in sales | sort_by("revenue") | reverse => {
  rank: i + 1,
  ...r | pick("rep", "region", "revenue"),
  tier: if r.revenue >= 120 then "platinum" else "standard",
  notes: r.notes ?? "none"
}]
"#;
        let r_csv = render_report(
            flat_dsl,
            &ctx,
            &RenderOptions {
                dialect: Dialect::Transform,
                output_format: OutputFormat::Csv,
                ..Default::default()
            },
        )
        .expect("csv transform");
        let lines: Vec<&str> = r_csv.output_content.lines().collect();
        assert_eq!(lines[0], "rank,rep,region,revenue,tier,notes");
        assert_eq!(lines[1], "1,Elena,NA,140.0,platinum,none");
        assert_eq!(lines[2], "2,Marcus,EU,110.0,standard,DACH");
        assert_eq!(lines[3], "3,Devon,NA,90.0,standard,none");

        let r_ndjson = render_report(
            flat_dsl,
            &ctx,
            &RenderOptions {
                dialect: Dialect::Transform,
                output_format: OutputFormat::Ndjson,
                ..Default::default()
            },
        )
        .expect("ndjson transform");
        assert_eq!(r_ndjson.output_content.lines().count(), 3);
        let first_line: serde_json::Value =
            serde_json::from_str(r_ndjson.output_content.lines().next().unwrap()).unwrap();
        assert_eq!(first_line["rep"], "Elena");
        assert_eq!(first_line["tier"], "platinum");
    }

    #[test]
    fn transform_dsl_pipe_precedence_with_arithmetic_and_comparisons() {
        let mut ctx = DataContext::new();
        ctx.add_dataset(Dataset {
            name: "sales".into(),
            format: "csv".into(),
            source_label: None,
            row_count: Some(2),
            value: serde_json::json!([
                {"rep": "Elena", "region": "NA", "deals": 10, "revenue": 140000.0, "margin": 0.34, "notes": "ok"},
                {"rep": "Marcus", "region": "EU", "deals": 8, "revenue": 90000.0, "margin": 0.30, "notes": null}
            ]),
            warnings: vec![],
        });
        ctx.add_dataset(Dataset {
            name: "targets".into(),
            format: "yaml".into(),
            source_label: None,
            row_count: None,
            value: serde_json::json!({"quarter": "Q4 2026", "owner": "RevOps", "revenue_goal": 200000}),
            warnings: vec![],
        });

        let script = r#"
let total_rev = sales | sum("revenue") | round(2);
let by_region = sales | group_by("region");
let ranked = sales | sort_by("revenue") | reverse;

{
  quarter: targets.quarter,
  goal_met: sales | sum("revenue") >= targets.revenue_goal,
  avg_margin_pct: (sales | avg("margin") * 100) | round(1),
  regions: [for g in by_region => {
    region: g.key,
    revenue: g.items | sum("revenue") | round(2)
  }] | sort_by("revenue") | reverse,
  top_reps: [for r, idx in ranked if r.revenue >= 85000 => {
    rank: idx + 1,
    rep: r.rep,
    notes: r.notes ?? "none"
  }]
}
"#;

        let res = render_report(
            script,
            &ctx,
            &RenderOptions {
                dialect: Dialect::Transform,
                output_format: OutputFormat::Json,
                ..Default::default()
            },
        )
        .expect("q4 sales rollup transform");

        let v = res.output_value.expect("json value");
        assert_eq!(v["goal_met"], true);
        assert_eq!(v["avg_margin_pct"].as_f64(), Some(32.0));
        assert_eq!(v["regions"][0]["region"], "NA");
        assert_eq!(v["top_reps"].as_array().unwrap().len(), 2);
    }
}
