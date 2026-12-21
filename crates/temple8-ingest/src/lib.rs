pub mod csv_src;
pub mod html_table;
pub mod json;
#[cfg(feature = "sql-sqlite")]
pub mod sql_native;
pub mod toml_src;
pub mod yaml;

use serde::{Deserialize, Serialize};
use temple8_core::{sanitize_identifier, Dataset};
use thiserror::Error;

#[derive(Debug, Error)]
pub enum IngestError {
    #[error("unsupported format: {0}")]
    UnsupportedFormat(String),
    #[error("parse error ({format}): {message}")]
    Parse { format: String, message: String },
    #[error("io error: {0}")]
    Io(String),
    #[error("sql error: {0}")]
    Sql(String),
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct IngestOptions {
    /// Explicit dataset binding name (falls back to sanitized source_label).
    pub name: Option<String>,
    /// Optional explicit format override ("json", "ndjson", "yaml", "csv", "tsv", "html-table", "toml").
    pub format: Option<String>,
    /// For CSV/TSV: keep all cells as strings instead of sniffing numbers/booleans.
    #[serde(default)]
    pub raw_strings: bool,
    /// For CSV/TSV: explicit delimiter override.
    pub delimiter: Option<char>,
    /// For HTML tables: pick a specific 0-based table index (default: first table, or all tables if None & >1).
    pub table_index: Option<usize>,
}

pub trait DataSourcePlugin: Send + Sync {
    fn id(&self) -> &'static str;
    fn display_name(&self) -> &'static str;
    fn file_extensions(&self) -> &'static [&'static str];
    fn ingest_str(
        &self,
        content: &str,
        source_label: Option<&str>,
        options: &IngestOptions,
    ) -> Result<Dataset, IngestError>;
}

pub struct InputRegistry {
    plugins: Vec<Box<dyn DataSourcePlugin>>,
}

impl Default for InputRegistry {
    fn default() -> Self {
        Self::with_builtins()
    }
}

impl InputRegistry {
    pub fn with_builtins() -> Self {
        Self {
            plugins: vec![
                Box::new(json::JsonPlugin),
                Box::new(yaml::YamlPlugin),
                Box::new(csv_src::CsvPlugin),
                Box::new(html_table::HtmlTablePlugin),
                Box::new(toml_src::TomlPlugin),
            ],
        }
    }

    pub fn register(&mut self, plugin: Box<dyn DataSourcePlugin>) {
        self.plugins.push(plugin);
    }

    pub fn supported_formats(&self) -> Vec<&'static str> {
        self.plugins.iter().map(|p| p.id()).collect()
    }

    pub fn resolve_plugin(
        &self,
        format: Option<&str>,
        source_label: Option<&str>,
        content: &str,
    ) -> Option<&dyn DataSourcePlugin> {
        if let Some(fmt) = format {
            let norm = fmt.trim().to_ascii_lowercase();
            if let Some(p) = self
                .plugins
                .iter()
                .find(|p| p.id() == norm || p.file_extensions().contains(&norm.as_str()))
            {
                return Some(p.as_ref());
            }
        }
        if let Some(label) = source_label {
            if let Some(ext) = label.rsplit('.').next() {
                let ext = ext.to_ascii_lowercase();
                if let Some(p) = self
                    .plugins
                    .iter()
                    .find(|p| p.file_extensions().contains(&ext.as_str()))
                {
                    return Some(p.as_ref());
                }
            }
        }
        // Heuristic sniffing from content
        let trimmed = content.trim_start();
        if trimmed.starts_with('{') || trimmed.starts_with('[') {
            return self.resolve_plugin(Some("json"), None, content);
        }
        if trimmed.contains("<table") || trimmed.contains("<TABLE") {
            return self.resolve_plugin(Some("html-table"), None, content);
        }
        if trimmed.lines().next().is_some_and(|l| l.contains(',') || l.contains('\t'))
            && !trimmed.lines().next().is_some_and(|l| l.contains(": "))
        {
            return self.resolve_plugin(Some("csv"), None, content);
        }
        self.resolve_plugin(Some("yaml"), None, content)
    }

    pub fn ingest_str(
        &self,
        content: &str,
        source_label: Option<&str>,
        options: &IngestOptions,
    ) -> Result<Dataset, IngestError> {
        let plugin = self
            .resolve_plugin(options.format.as_deref(), source_label, content)
            .ok_or_else(|| {
                IngestError::UnsupportedFormat(
                    options
                        .format
                        .clone()
                        .or_else(|| source_label.map(str::to_string))
                        .unwrap_or_else(|| "unknown".into()),
                )
            })?;
        let mut ds = plugin.ingest_str(content, source_label, options)?;
        let binding_name = options
            .name
            .as_deref()
            .or(source_label)
            .unwrap_or(&ds.name);
        ds.name = sanitize_identifier(binding_name);
        Ok(ds)
    }
}

/// Coerce a scalar cell string into JSON number/bool/null when appropriate.
pub fn sniff_scalar(raw: &str, raw_strings: bool) -> serde_json::Value {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return serde_json::Value::Null;
    }
    if raw_strings {
        return serde_json::Value::String(trimmed.to_string());
    }
    match trimmed.to_ascii_lowercase().as_str() {
        "null" | "nil" | "na" | "n/a" | "none" => return serde_json::Value::Null,
        "true" => return serde_json::Value::Bool(true),
        "false" => return serde_json::Value::Bool(false),
        _ => {}
    }
    // Preserve leading-zero numeric codes like "00421" as strings
    let looks_like_leading_zero_code = trimmed.len() > 1
        && trimmed.starts_with('0')
        && trimmed.as_bytes()[1].is_ascii_digit();
    if !looks_like_leading_zero_code {
        if let Ok(i) = trimmed.parse::<i64>() {
            return serde_json::Value::from(i);
        }
        if let Ok(f) = trimmed.parse::<f64>() {
            if f.is_finite() {
                if let Some(n) = serde_json::Number::from_f64(f) {
                    return serde_json::Value::Number(n);
                }
            }
        }
    }
    serde_json::Value::String(trimmed.to_string())
}
