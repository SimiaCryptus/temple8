use crate::{sniff_scalar, DataSourcePlugin, IngestError, IngestOptions};
use serde_json::{Map, Value};
use temple8_core::Dataset;

pub struct CsvPlugin;

impl DataSourcePlugin for CsvPlugin {
    fn id(&self) -> &'static str {
        "csv"
    }

    fn display_name(&self) -> &'static str {
        "CSV / TSV"
    }

    fn file_extensions(&self) -> &'static [&'static str] {
        &["csv", "tsv"]
    }

    fn ingest_str(
        &self,
        content: &str,
        source_label: Option<&str>,
        options: &IngestOptions,
    ) -> Result<Dataset, IngestError> {
        let stripped = content.strip_prefix('\u{feff}').unwrap_or(content);
        if stripped.trim().is_empty() {
            return Err(IngestError::Parse {
                format: "csv".into(),
                message: "input is empty".into(),
            });
        }

        let delimiter = options
            .delimiter
            .or_else(|| {
                if source_label.is_some_and(|l| l.to_ascii_lowercase().ends_with(".tsv")) {
                    Some('\t')
                } else {
                    None
                }
            })
            .unwrap_or_else(|| detect_delimiter(stripped));

        let mut reader = csv::ReaderBuilder::new()
            .delimiter(delimiter as u8)
            .flexible(true)
            .from_reader(stripped.as_bytes());

        let headers: Vec<String> = reader
            .headers()
            .map_err(|e| IngestError::Parse {
                format: "csv".into(),
                message: e.to_string(),
            })?
            .iter()
            .enumerate()
            .map(|(i, h)| {
                let h = h.trim();
                if h.is_empty() {
                    format!("col_{}", i + 1)
                } else {
                    h.to_string()
                }
            })
            .collect();

        let mut rows = Vec::new();
        let mut warnings = Vec::new();
        for (row_idx, rec) in reader.records().enumerate() {
            let rec = rec.map_err(|e| IngestError::Parse {
                format: "csv".into(),
                message: format!("row {}: {e}", row_idx + 2),
            })?;
            let mut obj = Map::new();
            for (i, h) in headers.iter().enumerate() {
                let cell = rec.get(i).unwrap_or("");
                obj.insert(h.clone(), sniff_scalar(cell, options.raw_strings));
            }
            if rec.len() > headers.len() {
                warnings.push(format!(
                    "row {} had {} extra columns beyond header count {}",
                    row_idx + 2,
                    rec.len() - headers.len(),
                    headers.len()
                ));
            }
            rows.push(Value::Object(obj));
        }

        let row_count = Some(rows.len());
        Ok(Dataset {
            name: source_label.unwrap_or("table").to_string(),
            format: if delimiter == '\t' { "tsv" } else { "csv" }.into(),
            source_label: source_label.map(str::to_string),
            row_count,
            value: Value::Array(rows),
            warnings,
        })
    }
}

fn detect_delimiter(content: &str) -> char {
    let first_line = content.lines().find(|l| !l.trim().is_empty()).unwrap_or("");
    let candidates = [',', '\t', ';', '|'];
    candidates
        .into_iter()
        .max_by_key(|&c| first_line.matches(c).count())
        .filter(|&c| first_line.matches(c).count() > 0)
        .unwrap_or(',')
}
