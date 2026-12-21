use crate::{DataSourcePlugin, IngestError, IngestOptions};
use serde_json::Value;
use temple8_core::Dataset;

pub struct JsonPlugin;

impl DataSourcePlugin for JsonPlugin {
    fn id(&self) -> &'static str {
        "json"
    }

    fn display_name(&self) -> &'static str {
        "JSON / NDJSON"
    }

    fn file_extensions(&self) -> &'static [&'static str] {
        &["json", "ndjson", "jsonl"]
    }

    fn ingest_str(
        &self,
        content: &str,
        source_label: Option<&str>,
        _options: &IngestOptions,
    ) -> Result<Dataset, IngestError> {
        let trimmed = content.trim();
        if trimmed.is_empty() {
            return Err(IngestError::Parse {
                format: "json".into(),
                message: "input is empty".into(),
            });
        }

        // First try standard JSON
        if let Ok(val) = serde_json::from_str::<Value>(trimmed) {
            let row_count = val.as_array().map(|a| a.len());
            return Ok(Dataset {
                name: source_label.unwrap_or("data").to_string(),
                format: "json".into(),
                source_label: source_label.map(str::to_string),
                row_count,
                value: val,
                warnings: vec![],
            });
        }

        // Fall back to NDJSON / JSONL
        let mut rows = Vec::new();
        for (idx, line) in trimmed.lines().enumerate() {
            let line = line.trim();
            if line.is_empty() {
                continue;
            }
            let item: Value = serde_json::from_str(line).map_err(|e| IngestError::Parse {
                format: "ndjson".into(),
                message: format!("line {}: {e}", idx + 1),
            })?;
            rows.push(item);
        }

        let row_count = Some(rows.len());
        Ok(Dataset {
            name: source_label.unwrap_or("data").to_string(),
            format: "ndjson".into(),
            source_label: source_label.map(str::to_string),
            row_count,
            value: Value::Array(rows),
            warnings: vec![],
        })
    }
}
