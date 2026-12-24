use crate::{sniff_scalar, DataSourcePlugin, IngestError, IngestOptions};
use scraper::{Html, Selector};
use serde_json::{Map, Value};
use temple8_core::Dataset;

pub struct HtmlTablePlugin;

impl DataSourcePlugin for HtmlTablePlugin {
    fn id(&self) -> &'static str {
        "html-table"
    }

    fn display_name(&self) -> &'static str {
        "HTML Table"
    }

    fn file_extensions(&self) -> &'static [&'static str] {
        &["html", "htm"]
    }

    fn ingest_str(
        &self,
        content: &str,
        source_label: Option<&str>,
        options: &IngestOptions,
    ) -> Result<Dataset, IngestError> {
        let doc = Html::parse_document(content);
        let table_sel = Selector::parse("table").unwrap();
        let tr_sel = Selector::parse("tr").unwrap();
        let cell_sel = Selector::parse("th, td").unwrap();
        let caption_sel = Selector::parse("caption").unwrap();

        let tables: Vec<_> = doc.select(&table_sel).collect();
        if tables.is_empty() {
            return Err(IngestError::Parse {
                format: "html-table".into(),
                message: "no <table> elements found in HTML input".into(),
            });
        }

        let idx = options.table_index.unwrap_or(0);
        let table = tables.get(idx).ok_or_else(|| IngestError::Parse {
            format: "html-table".into(),
            message: format!(
                "table index {idx} out of range (found {} tables)",
                tables.len()
            ),
        })?;

        let caption = table
            .select(&caption_sel)
            .next()
            .map(|c| c.text().collect::<String>().trim().to_string())
            .filter(|s| !s.is_empty());

        let mut all_rows: Vec<(bool, Vec<String>)> = Vec::new();
        for tr in table.select(&tr_sel) {
            let mut is_header_row = false;
            let mut cells = Vec::new();
            for cell in tr.select(&cell_sel) {
                if cell.value().name() == "th" {
                    is_header_row = true;
                }
                let text = cell
                    .text()
                    .collect::<Vec<_>>()
                    .join(" ")
                    .split_whitespace()
                    .collect::<Vec<_>>()
                    .join(" ");
                let colspan: usize = cell
                    .value()
                    .attr("colspan")
                    .and_then(|v| v.parse().ok())
                    .unwrap_or(1)
                    .clamp(1, 32);
                for _ in 0..colspan {
                    cells.push(text.clone());
                }
            }
            if !cells.is_empty() {
                all_rows.push((is_header_row, cells));
            }
        }

        if all_rows.is_empty() {
            return Err(IngestError::Parse {
                format: "html-table".into(),
                message: "selected <table> contains no rows".into(),
            });
        }

        let (headers, data_start) = if all_rows[0].0 || all_rows.len() > 1 {
            let hdrs = all_rows[0]
                .1
                .iter()
                .enumerate()
                .map(|(i, h)| {
                    if h.is_empty() {
                        format!("col_{}", i + 1)
                    } else {
                        h.clone()
                    }
                })
                .collect::<Vec<_>>();
            (hdrs, 1usize)
        } else {
            let hdrs = (0..all_rows[0].1.len())
                .map(|i| format!("col_{}", i + 1))
                .collect::<Vec<_>>();
            (hdrs, 0usize)
        };

        let mut rows = Vec::new();
        for (_, cells) in &all_rows[data_start..] {
            let mut obj = Map::new();
            for (i, h) in headers.iter().enumerate() {
                let raw = cells.get(i).map(String::as_str).unwrap_or("");
                obj.insert(h.clone(), sniff_scalar(raw, options.raw_strings));
            }
            rows.push(Value::Object(obj));
        }

        let mut warnings = Vec::new();
        if tables.len() > 1 && options.table_index.is_none() {
            warnings.push(format!(
                "HTML contained {} tables; ingested table 0 (pass table_index to select another)",
                tables.len()
            ));
        }

        let row_count = Some(rows.len());
        Ok(Dataset {
            name: caption
                .or_else(|| source_label.map(str::to_string))
                .unwrap_or_else(|| "html_table".into()),
            format: "html-table".into(),
            source_label: source_label.map(str::to_string),
            row_count,
            value: Value::Array(rows),
            warnings,
        })
    }
}
