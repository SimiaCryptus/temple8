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
