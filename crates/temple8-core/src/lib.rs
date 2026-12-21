use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use std::fmt;

/// Source span (1-based line & column, 0-based byte offsets).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
pub struct Span {
    pub start_line: usize,
    pub start_col: usize,
    pub end_line: usize,
    pub end_col: usize,
    pub start_byte: usize,
    pub end_byte: usize,
}

impl Span {
    pub fn from_offsets(source: &str, start_byte: usize, end_byte: usize) -> Self {
        let (start_line, start_col) = byte_to_line_col(source, start_byte);
        let (end_line, end_col) = byte_to_line_col(source, end_byte);
        Self {
            start_line,
            start_col,
            end_line,
            end_col,
            start_byte,
            end_byte,
        }
    }
}

pub fn byte_to_line_col(source: &str, byte_idx: usize) -> (usize, usize) {
    let clamped = byte_idx.min(source.len());
    let mut line = 1usize;
    let mut col = 1usize;
    for (idx, ch) in source.char_indices() {
        if idx >= clamped {
            break;
        }
        if ch == '\n' {
            line += 1;
            col = 1;
        } else {
            col += 1;
        }
    }
    (line, col)
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Severity {
    Error,
    Warning,
    Info,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Diagnostic {
    pub code: String,
    pub severity: Severity,
    pub message: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub span: Option<Span>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub suggestion: Option<String>,
}

impl Diagnostic {
    pub fn error(code: impl Into<String>, message: impl Into<String>, span: Option<Span>) -> Self {
        Self {
            code: code.into(),
            severity: Severity::Error,
            message: message.into(),
            span,
            suggestion: None,
        }
    }

    pub fn warning(code: impl Into<String>, message: impl Into<String>, span: Option<Span>) -> Self {
        Self {
            code: code.into(),
            severity: Severity::Warning,
            message: message.into(),
            span,
            suggestion: None,
        }
    }

    pub fn info(code: impl Into<String>, message: impl Into<String>, span: Option<Span>) -> Self {
        Self {
            code: code.into(),
            severity: Severity::Info,
            message: message.into(),
            span,
            suggestion: None,
        }
    }

    pub fn with_suggestion(mut self, suggestion: impl Into<String>) -> Self {
        self.suggestion = Some(suggestion.into());
        self
    }
}

/// Supported template & data-transformation dialects.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum Dialect {
    #[default]
    Jinja,
    Handlebars,
    Liquid,
    Mustache,
    /// Structured Data Transformation DSL (`.t8x`) evaluating to typed JSON values.
    Transform,
}

impl Dialect {
    pub fn as_str(&self) -> &'static str {
        match self {
            Dialect::Jinja => "jinja",
            Dialect::Handlebars => "handlebars",
            Dialect::Liquid => "liquid",
            Dialect::Mustache => "mustache",
            Dialect::Transform => "transform",
        }
    }

    pub fn display_name(&self) -> &'static str {
        match self {
            Dialect::Jinja => "Jinja2 / MiniJinja",
            Dialect::Handlebars => "Handlebars",
            Dialect::Liquid => "Liquid",
            Dialect::Mustache => "Mustache",
            Dialect::Transform => "Transform DSL (t8x)",
        }
    }

    pub fn file_extension(&self) -> &'static str {
        match self {
            Dialect::Jinja => "j2",
            Dialect::Handlebars => "hbs",
            Dialect::Liquid => "liquid",
            Dialect::Mustache => "mustache",
            Dialect::Transform => "t8x",
        }
    }

    pub fn is_data_dsl(&self) -> bool {
        matches!(self, Dialect::Transform)
    }

    pub fn parse(s: &str) -> Option<Self> {
        match s.trim().to_ascii_lowercase().as_str() {
            "jinja" | "jinja2" | "minijinja" | "j2" | "tera" => Some(Dialect::Jinja),
            "handlebars" | "hbs" => Some(Dialect::Handlebars),
            "liquid" => Some(Dialect::Liquid),
            "mustache" => Some(Dialect::Mustache),
            "transform" | "t8x" | "dsl" | "data" => Some(Dialect::Transform),
            _ => None,
        }
    }
}

impl fmt::Display for Dialect {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(self.as_str())
    }
}

/// Supported output formats (document formats + structured data formats).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum OutputFormat {
    #[default]
    Markdown2,
    Html,
    Text,
    Json,
    Ndjson,
    Yaml,
    Csv,
    Toml,
}

impl OutputFormat {
    pub fn as_str(&self) -> &'static str {
        match self {
            OutputFormat::Markdown2 => "markdown2",
            OutputFormat::Html => "html",
            OutputFormat::Text => "text",
            OutputFormat::Json => "json",
            OutputFormat::Ndjson => "ndjson",
            OutputFormat::Yaml => "yaml",
            OutputFormat::Csv => "csv",
            OutputFormat::Toml => "toml",
        }
    }

    pub fn file_extension(&self) -> &'static str {
        match self {
            OutputFormat::Markdown2 => "md",
            OutputFormat::Html => "html",
            OutputFormat::Text => "txt",
            OutputFormat::Json => "json",
            OutputFormat::Ndjson => "ndjson",
            OutputFormat::Yaml => "yaml",
            OutputFormat::Csv => "csv",
            OutputFormat::Toml => "toml",
        }
    }

    pub fn mime_type(&self) -> &'static str {
        match self {
            OutputFormat::Markdown2 => "text/markdown; charset=utf-8",
            OutputFormat::Html => "text/html; charset=utf-8",
            OutputFormat::Text => "text/plain; charset=utf-8",
            OutputFormat::Json => "application/json; charset=utf-8",
            OutputFormat::Ndjson => "application/x-ndjson; charset=utf-8",
            OutputFormat::Yaml => "application/yaml; charset=utf-8",
            OutputFormat::Csv => "text/csv; charset=utf-8",
            OutputFormat::Toml => "application/toml; charset=utf-8",
        }
    }

    pub fn is_data_format(&self) -> bool {
        matches!(
            self,
            OutputFormat::Json
                | OutputFormat::Ndjson
                | OutputFormat::Yaml
                | OutputFormat::Csv
                | OutputFormat::Toml
        )
    }

    pub fn parse(s: &str) -> Option<Self> {
        match s.trim().to_ascii_lowercase().as_str() {
            "markdown2" | "md2" | "markdown" | "md" => Some(OutputFormat::Markdown2),
            "html" | "htm" => Some(OutputFormat::Html),
            "text" | "txt" | "plain" => Some(OutputFormat::Text),
            "json" => Some(OutputFormat::Json),
            "ndjson" | "jsonl" => Some(OutputFormat::Ndjson),
            "yaml" | "yml" => Some(OutputFormat::Yaml),
            "csv" => Some(OutputFormat::Csv),
            "toml" => Some(OutputFormat::Toml),
            _ => None,
        }
    }
}

impl fmt::Display for OutputFormat {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(self.as_str())
    }
}

/// A single ingested data source bound to a sanitized identifier.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Dataset {
    pub name: String,
    pub format: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub source_label: Option<String>,
    pub row_count: Option<usize>,
    pub value: Value,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub warnings: Vec<String>,
}

/// Multi-source data context passed into schema inference and template rendering.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct DataContext {
    pub datasets: Vec<Dataset>,
    #[serde(default)]
    pub title: Option<String>,
}

impl DataContext {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn add_dataset(&mut self, mut dataset: Dataset) {
        dataset.name = sanitize_identifier(&dataset.name);
        if let Some(existing) = self.datasets.iter_mut().find(|d| d.name == dataset.name) {
            *existing = dataset;
        } else {
            self.datasets.push(dataset);
        }
    }

    /// Build the root JSON object bound to the template engine.
    pub fn to_binding_value(&self, dialect: Dialect, generated_at: Option<&str>) -> Value {
        let mut root = Map::new();
        for ds in &self.datasets {
            root.insert(ds.name.clone(), ds.value.clone());
        }
        // Convenience aliases in single-source mode
        if self.datasets.len() == 1 {
            let primary = &self.datasets[0];
            if !root.contains_key("data") {
                root.insert("data".to_string(), primary.value.clone());
            }
            if primary.value.is_array() && !root.contains_key("rows") {
                root.insert("rows".to_string(), primary.value.clone());
            }
        }

        let mut meta = Map::new();
        meta.insert(
            "title".to_string(),
            Value::String(
                self.title
                    .clone()
                    .unwrap_or_else(|| "Temple8 Data Report".to_string()),
            ),
        );
        meta.insert(
            "dialect".to_string(),
            Value::String(dialect.as_str().to_string()),
        );
        meta.insert(
            "generated_at".to_string(),
            Value::String(
                generated_at
                    .unwrap_or("1970-01-01T00:00:00Z")
                    .to_string(),
            ),
        );
        let sources: Vec<Value> = self
            .datasets
            .iter()
            .map(|d| {
                let mut m = Map::new();
                m.insert("name".to_string(), Value::String(d.name.clone()));
                m.insert("format".to_string(), Value::String(d.format.clone()));
                if let Some(rc) = d.row_count {
                    m.insert("row_count".to_string(), Value::from(rc));
                }
                Value::Object(m)
            })
            .collect();
        meta.insert("sources".to_string(), Value::Array(sources));
        root.insert("_meta".to_string(), Value::Object(meta));

        Value::Object(root)
    }
}

/// Sanitize an arbitrary filename or label into a valid template identifier.
pub fn sanitize_identifier(raw: &str) -> String {
    let trimmed = raw.trim();
    let stem = trimmed
        .rsplit(['/', '\\'])
        .next()
        .unwrap_or(trimmed)
        .split('.')
        .next()
        .unwrap_or(trimmed);

    let mut out = String::with_capacity(stem.len());
    for ch in stem.chars() {
        if ch.is_ascii_alphanumeric() || ch == '_' {
            out.push(ch.to_ascii_lowercase());
        } else if !out.ends_with('_') && !out.is_empty() {
            out.push('_');
        }
    }
    let out = out.trim_matches('_').to_string();
    if out.is_empty() {
        "dataset".to_string()
    } else if out.as_bytes()[0].is_ascii_digit() {
        format!("_{out}")
    } else {
        out
    }
}

/// Serializable `.t8proj.json` project bundle.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProjectBundle {
    pub version: String,
    pub title: String,
    pub dialect: Dialect,
    pub output_format: OutputFormat,
    pub template: String,
    pub datasets: Vec<Dataset>,
}

impl ProjectBundle {
    pub const CURRENT_VERSION: &'static str = "0.1.0";
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sanitize_identifiers_properly() {
        assert_eq!(sanitize_identifier("Q4 Sales-2026.csv"), "q4_sales_2026");
        assert_eq!(sanitize_identifier("123data.json"), "_123data");
        assert_eq!(sanitize_identifier("/tmp/foo/bar.yaml"), "bar");
        assert_eq!(sanitize_identifier("..."), "dataset");
    }

    #[test]
    fn single_source_adds_data_and_rows_aliases() {
        let mut ctx = DataContext::new();
        ctx.add_dataset(Dataset {
            name: "sales.csv".into(),
            format: "csv".into(),
            source_label: Some("sales.csv".into()),
            row_count: Some(2),
            value: serde_json::json!([{"a": 1}, {"a": 2}]),
            warnings: vec![],
        });
        let bound = ctx.to_binding_value(Dialect::Jinja, Some("2026-12-21T00:00:00Z"));
        assert!(bound.get("sales").is_some());
        assert!(bound.get("data").is_some());
        assert!(bound.get("rows").is_some());
        assert_eq!(bound["_meta"]["dialect"], "jinja");
    }
}
