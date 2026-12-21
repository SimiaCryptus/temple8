use crate::{DataSourcePlugin, IngestError, IngestOptions};
use serde_json::Value;
use temple8_core::Dataset;

pub struct TomlPlugin;

impl DataSourcePlugin for TomlPlugin {
    fn id(&self) -> &'static str {
        "toml"
    }

    fn display_name(&self) -> &'static str {
        "TOML"
    }

    fn file_extensions(&self) -> &'static [&'static str] {
        &["toml"]
    }

    fn ingest_str(
        &self,
        content: &str,
        source_label: Option<&str>,
        _options: &IngestOptions,
    ) -> Result<Dataset, IngestError> {
        let toml_val: toml::Value = toml::from_str(content).map_err(|e| IngestError::Parse {
            format: "toml".into(),
            message: e.to_string(),
        })?;
        let val: Value = serde_json::to_value(toml_val).map_err(|e| IngestError::Parse {
            format: "toml".into(),
            message: e.to_string(),
        })?;
        Ok(Dataset {
            name: source_label.unwrap_or("config").to_string(),
            format: "toml".into(),
            source_label: source_label.map(str::to_string),
            row_count: val.as_array().map(|a| a.len()),
            value: val,
            warnings: vec![],
        })
    }
}
