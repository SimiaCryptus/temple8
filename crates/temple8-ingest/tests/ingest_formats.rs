use temple8_ingest::{IngestOptions, InputRegistry};

#[test]
fn ingests_csv_yaml_json_ndjson_html_toml() {
    let reg = InputRegistry::with_builtins();

    let csv = reg
        .ingest_str(
            "id,region,revenue\n0042,North,120.5\n0043,South,80\n",
            Some("sales.csv"),
            &IngestOptions::default(),
        )
        .expect("csv");
    assert_eq!(csv.name, "sales");
    assert_eq!(csv.row_count, Some(2));
    // Leading-zero code preserved as string
    assert_eq!(csv.value[0]["id"], "0042");
    assert_eq!(csv.value[0]["revenue"], 120.5);

    let yaml = reg
        .ingest_str(
            "quarter: Q4\ngoal: 500000\nactive: true\n",
            Some("targets.yaml"),
            &IngestOptions::default(),
        )
        .expect("yaml");
    assert_eq!(yaml.value["quarter"], "Q4");
    assert_eq!(yaml.value["goal"], 500000);
    assert_eq!(yaml.value["active"], true);

    let ndjson = reg
        .ingest_str(
            "{\"k\":1}\n{\"k\":2}\n",
            Some("events.ndjson"),
            &IngestOptions::default(),
        )
        .expect("ndjson");
    assert_eq!(ndjson.format, "ndjson");
    assert_eq!(ndjson.row_count, Some(2));

    let html = reg
        .ingest_str(
            "<table><caption>Metrics</caption><tr><th>svc</th><th>ms</th></tr><tr><td>api</td><td>42</td></tr></table>",
            Some("metrics.html"),
            &IngestOptions::default(),
        )
        .expect("html");
    assert_eq!(html.row_count, Some(1));
    assert_eq!(html.value[0]["svc"], "api");
    assert_eq!(html.value[0]["ms"], 42);

    let toml = reg
        .ingest_str(
            "[app]\nname = \"temple8\"\n",
            Some("config.toml"),
            &IngestOptions::default(),
        )
        .expect("toml");
    assert_eq!(toml.value["app"]["name"], "temple8");
}
