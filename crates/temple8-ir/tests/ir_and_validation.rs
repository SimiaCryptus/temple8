use temple8_core::{DataContext, Dataset, Dialect, OutputFormat, Severity};
use temple8_ir::{
    parse_dialect, synthesize_starter_template, transpile, validate_template_against_schema,
};
use temple8_schema::infer_context_schema;

#[test]
fn static_validator_catches_typos_and_nullables() {
    let mut ctx = DataContext::new();
    ctx.add_dataset(Dataset {
        name: "sales".into(),
        format: "csv".into(),
        source_label: None,
        row_count: Some(2),
        value: serde_json::json!([
            {"region": "North", "revenue": 100, "note": null},
            {"region": "South", "revenue": 200, "note": "ok"}
        ]),
        warnings: vec![],
    });
    let schema = infer_context_schema(&ctx);

    let bad = "{% for r in sales %}{{ r.revnue }} {{ r.note }}{% endfor %}";
    let ir = parse_dialect(bad, Dialect::Jinja);
    let diags = validate_template_against_schema(&ir, &schema);

    let err = diags
        .iter()
        .find(|d| d.code == "T8-SCHEMA-UNDEF-FIELD")
        .expect("expected undef field error");
    assert_eq!(err.severity, Severity::Error);
    assert!(err
        .suggestion
        .as_deref()
        .is_some_and(|s| s.contains("revenue")));

    assert!(diags.iter().any(|d| d.code == "T8-SCHEMA-NULLABLE"));
}

#[test]
fn offline_synthesizer_produces_valid_templates_for_all_dialects() {
    let mut ctx = DataContext::new();
    ctx.add_dataset(Dataset {
        name: "sales".into(),
        format: "csv".into(),
        source_label: None,
        row_count: Some(2),
        value: serde_json::json!([
            {"region": "North", "revenue": 100.0},
            {"region": "South", "revenue": 250.0}
        ]),
        warnings: vec![],
    });
    let schema = infer_context_schema(&ctx);

    for dialect in [Dialect::Jinja, Dialect::Handlebars, Dialect::Liquid] {
        let tmpl = synthesize_starter_template(&schema, dialect, OutputFormat::Markdown2);
        assert!(!tmpl.is_empty());
        assert!(tmpl.contains("<<<CHART"));
    }

    let hbs = transpile(
        "{% if sales | length > 0 %}{{ sales | sum(\"revenue\") | currency(\"$\") }}{% endif %}",
        Dialect::Jinja,
        Dialect::Handlebars,
    );
    assert!(hbs.source.contains("{{#if"));
    assert!(hbs.source.contains("currency"));
}

#[test]
fn transform_dsl_parses_validates_and_synthesizes() {
    let mut ctx = DataContext::new();
    ctx.add_dataset(Dataset {
        name: "sales".into(),
        format: "csv".into(),
        source_label: None,
        row_count: Some(2),
        value: serde_json::json!([
            {"region": "North", "revenue": 100.0, "note": null},
            {"region": "South", "revenue": 250.0, "note": "ok"}
        ]),
        warnings: vec![],
    });
    let schema = infer_context_schema(&ctx);

    let good = r#"
// Valid transform DSL
let top = sales | where("revenue", ">=", 100) | sort_by("revenue") | reverse;
{
  total: sales | sum("revenue"),
  items: [for r, i in top if r.revenue > 50 => {
    rank: i + 1,
    region: r.region,
    note: r.note ?? "n/a"
  }]
}
"#;
    let ir = parse_dialect(good, Dialect::Transform);
    assert!(
        ir.diagnostics.is_empty(),
        "unexpected parse diagnostics: {:?}",
        ir.diagnostics
    );
    let diags = validate_template_against_schema(&ir, &schema);
    let errs: Vec<_> = diags
        .iter()
        .filter(|d| d.severity == Severity::Error)
        .collect();
    assert!(errs.is_empty(), "unexpected validation errors: {errs:?}");

    // Unknown field inside list comprehension is caught with typo suggestion
    let bad = "[for r in sales => { rev: r.revnue }]";
    let bad_ir = parse_dialect(bad, Dialect::Transform);
    let bad_diags = validate_template_against_schema(&bad_ir, &schema);
    let err = bad_diags
        .iter()
        .find(|d| d.code == "T8-SCHEMA-UNDEF-FIELD")
        .expect("expected undef field error");
    assert!(err
        .suggestion
        .as_deref()
        .is_some_and(|s| s.contains("revenue")));

    // Offline synthesizer generates valid Transform DSL for JSON and CSV
    for fmt in [
        OutputFormat::Json,
        OutputFormat::Yaml,
        OutputFormat::Csv,
        OutputFormat::Ndjson,
        OutputFormat::Toml,
    ] {
        let synth = synthesize_starter_template(&schema, Dialect::Transform, fmt);
        let synth_ir = parse_dialect(&synth, Dialect::Transform);
        assert!(
            synth_ir.diagnostics.is_empty(),
            "synthesized transform for {fmt} failed to parse: {:?}\n{synth}",
            synth_ir.diagnostics
        );
    }
}
