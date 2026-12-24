use crate::IngestError;
use rusqlite::{types::ValueRef, Connection, OpenFlags};
use serde_json::{Map, Value};
use std::path::Path;
use temple8_core::{sanitize_identifier, Dataset};

/// Execute a read-only SQL query against a local SQLite database file.
pub fn ingest_sqlite_query(
    db_path: &Path,
    query: &str,
    name: Option<&str>,
) -> Result<Dataset, IngestError> {
    let trimmed = query.trim();
    if trimmed.is_empty() {
        return Err(IngestError::Sql("SQL query is empty".into()));
    }
    let conn = Connection::open_with_flags(db_path, OpenFlags::SQLITE_OPEN_READ_ONLY)
        .map_err(|e| IngestError::Sql(format!("failed to open {}: {e}", db_path.display())))?;

    let mut stmt = conn
        .prepare(trimmed)
        .map_err(|e| IngestError::Sql(format!("prepare failed: {e}")))?;

    let col_names: Vec<String> = stmt
        .column_names()
        .into_iter()
        .map(str::to_string)
        .collect();
    let mut rows_out = Vec::new();
    let mut rows = stmt
        .query([])
        .map_err(|e| IngestError::Sql(format!("query failed: {e}")))?;

    while let Some(row) = rows
        .next()
        .map_err(|e| IngestError::Sql(format!("row fetch failed: {e}")))?
    {
        let mut obj = Map::new();
        for (idx, col) in col_names.iter().enumerate() {
            let val = match row.get_ref_unwrap(idx) {
                ValueRef::Null => Value::Null,
                ValueRef::Integer(i) => Value::from(i),
                ValueRef::Real(f) => serde_json::Number::from_f64(f)
                    .map(Value::Number)
                    .unwrap_or(Value::Null),
                ValueRef::Text(bytes) => Value::String(String::from_utf8_lossy(bytes).into_owned()),
                ValueRef::Blob(bytes) => Value::String(format!("<blob {} bytes>", bytes.len())),
            };
            obj.insert(col.clone(), val);
        }
        rows_out.push(Value::Object(obj));
    }

    let row_count = Some(rows_out.len());
    let binding = sanitize_identifier(name.unwrap_or("query_result"));
    Ok(Dataset {
        name: binding,
        format: "sqlite".into(),
        source_label: Some(db_path.display().to_string()),
        row_count,
        value: Value::Array(rows_out),
        warnings: vec![],
    })
}
