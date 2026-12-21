use crate::{DataSourcePlugin, IngestError, IngestOptions};
use serde_json::Value;
use temple8_core::Dataset;

pub struct YamlPlugin;

impl DataSourcePlugin for YamlPlugin {
    fn id(&self) -> &'static str {
        "yaml"
    }

    fn display_name(&self) -> &'static str {
        "YAML 1.2"
    }

    fn file_extensions(&self) -> &'static [&'static str] {
        &["yaml", "yml"]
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
                format: "yaml".into(),
                message: "input is empty".into(),
            });
        }

        // Check for multi-document YAML stream
        let docs: Vec<Value> = serde_saphyr::from_multiple(trimmed).map_err(|e| {
            IngestError::Parse {
                format: "yaml".into(),
                message: e.to_string(),
            }
        })?;

        let value = match docs.len() {
            0 => Value::Null,
            1 => docs.into_iter().next().unwrap(),
            _ => Value::Array(docs),
        };
        let row_count = value.as_array().map(|a| a.len());

        Ok(Dataset {
            name: source_label.unwrap_or("data").to_string(),
            format: "yaml".into(),
            source_label: source_label.map(str::to_string),
            row_count,
            value,
            warnings: vec![],
        })
    }
}
