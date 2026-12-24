use crate::semantic::{detect_semantic_format, SemanticFormat};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use std::collections::{BTreeMap, BTreeSet};
use temple8_core::{DataContext, Dialect};

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum SchemaType {
    Null,
    Boolean,
    Integer,
    Number,
    String,
    Array,
    Object,
}

impl SchemaType {
    pub fn as_str(&self) -> &'static str {
        match self {
            SchemaType::Null => "null",
            SchemaType::Boolean => "boolean",
            SchemaType::Integer => "integer",
            SchemaType::Number => "number",
            SchemaType::String => "string",
            SchemaType::Array => "array",
            SchemaType::Object => "object",
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NumericStats {
    pub min: f64,
    pub max: f64,
    pub mean: f64,
    pub sum: f64,
    pub count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TopValue {
    pub value: String,
    pub count: usize,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct FieldProfile {
    pub count: usize,
    pub null_count: usize,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub distinct_count: Option<usize>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub numeric: Option<NumericStats>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub semantic_format: Option<SemanticFormat>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub top_values: Vec<TopValue>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub examples: Vec<Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub is_uniform_table: Option<bool>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct SchemaNode {
    pub types: Vec<SchemaType>,
    pub profile: FieldProfile,
    /// Ordered properties (preserving input key order).
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub properties: Vec<(String, SchemaNode)>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub required: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub items: Option<Box<SchemaNode>>,
}

impl SchemaNode {
    pub fn is_nullable(&self) -> bool {
        self.types.contains(&SchemaType::Null) || self.profile.null_count > 0
    }

    pub fn is_array(&self) -> bool {
        self.types.contains(&SchemaType::Array)
    }

    pub fn is_object(&self) -> bool {
        self.types.contains(&SchemaType::Object)
    }

    pub fn is_numeric(&self) -> bool {
        self.types.contains(&SchemaType::Integer) || self.types.contains(&SchemaType::Number)
    }

    pub fn property(&self, name: &str) -> Option<&SchemaNode> {
        self.properties
            .iter()
            .find(|(k, _)| k == name)
            .map(|(_, v)| v)
    }

    pub fn property_names(&self) -> Vec<&str> {
        self.properties.iter().map(|(k, _)| k.as_str()).collect()
    }

    /// Export as standard JSON Schema Draft 2020-12 with `x-temple8` profiling extension.
    pub fn to_json_schema(&self, include_schema_header: bool) -> Value {
        let mut obj = Map::new();
        if include_schema_header {
            obj.insert(
                "$schema".to_string(),
                Value::String("https://json-schema.org/draft/2020-12/schema".to_string()),
            );
        }

        if self.types.len() == 1 {
            obj.insert(
                "type".to_string(),
                Value::String(self.types[0].as_str().to_string()),
            );
        } else if self.types.len() > 1 {
            obj.insert(
                "type".to_string(),
                Value::Array(
                    self.types
                        .iter()
                        .map(|t| Value::String(t.as_str().to_string()))
                        .collect(),
                ),
            );
        }

        if let Some(fmt) = self.profile.semantic_format {
            obj.insert(
                "format".to_string(),
                Value::String(fmt.as_str().to_string()),
            );
        }

        if !self.properties.is_empty() {
            let mut props = Map::new();
            for (k, v) in &self.properties {
                props.insert(k.clone(), v.to_json_schema(false));
            }
            obj.insert("properties".to_string(), Value::Object(props));
        }

        if !self.required.is_empty() {
            obj.insert(
                "required".to_string(),
                Value::Array(self.required.iter().cloned().map(Value::String).collect()),
            );
        }

        if let Some(items) = &self.items {
            obj.insert("items".to_string(), items.to_json_schema(false));
        }

        if let Ok(prof) = serde_json::to_value(&self.profile) {
            obj.insert("x-temple8".to_string(), prof);
        }

        Value::Object(obj)
    }
}

/// Complete inferred schema report for a `DataContext`.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SchemaReport {
    pub root: SchemaNode,
    pub json_schema: Value,
    pub markdown_summary: String,
    pub sample_rows: Map<String, Value>,
}

/// Internal accumulator for streaming schema & profile inference.
#[derive(Default)]
struct NodeAcc {
    types: BTreeSet<SchemaType>,
    count: usize,
    null_count: usize,
    num_count: usize,
    num_min: f64,
    num_max: f64,
    num_sum: f64,
    str_counts: BTreeMap<String, usize>,
    str_overflow: bool,
    semantic_votes: BTreeMap<SemanticFormat, usize>,
    semantic_total: usize,
    examples: Vec<Value>,
    // Object tracking
    obj_count: usize,
    prop_order: Vec<String>,
    prop_accs: BTreeMap<String, NodeAcc>,
    prop_presence: BTreeMap<String, usize>,
    // Array tracking
    items: Option<Box<NodeAcc>>,
    all_items_flat_objects: bool,
    saw_array_items: bool,
}

const MAX_DISTINCT_TRACKED: usize = 1024;
const MAX_EXAMPLES: usize = 3;

impl NodeAcc {
    fn observe(&mut self, val: &Value) {
        self.count += 1;
        match val {
            Value::Null => {
                self.types.insert(SchemaType::Null);
                self.null_count += 1;
            }
            Value::Bool(b) => {
                self.types.insert(SchemaType::Boolean);
                self.push_example(Value::Bool(*b));
            }
            Value::Number(n) => {
                if n.is_i64() || n.is_u64() {
                    self.types.insert(SchemaType::Integer);
                } else {
                    self.types.insert(SchemaType::Number);
                }
                if let Some(f) = n.as_f64() {
                    if self.num_count == 0 {
                        self.num_min = f;
                        self.num_max = f;
                    } else {
                        if f < self.num_min {
                            self.num_min = f;
                        }
                        if f > self.num_max {
                            self.num_max = f;
                        }
                    }
                    self.num_sum += f;
                    self.num_count += 1;
                }
                self.push_example(Value::Number(n.clone()));
            }
            Value::String(s) => {
                self.types.insert(SchemaType::String);
                if self.str_counts.len() < MAX_DISTINCT_TRACKED || self.str_counts.contains_key(s) {
                    *self.str_counts.entry(s.clone()).or_insert(0) += 1;
                } else {
                    self.str_overflow = true;
                }
                self.semantic_total += 1;
                if let Some(fmt) = detect_semantic_format(s) {
                    *self.semantic_votes.entry(fmt).or_insert(0) += 1;
                }
                self.push_example(Value::String(if s.len() > 80 {
                    format!("{}…", &s[..80])
                } else {
                    s.clone()
                }));
            }
            Value::Array(arr) => {
                self.types.insert(SchemaType::Array);
                if !self.saw_array_items {
                    self.all_items_flat_objects = !arr.is_empty();
                    self.saw_array_items = true;
                }
                let items_acc = self
                    .items
                    .get_or_insert_with(|| Box::new(NodeAcc::default()));
                for item in arr {
                    if let Value::Object(map) = item {
                        if map.values().any(|v| v.is_object() || v.is_array()) {
                            self.all_items_flat_objects = false;
                        }
                    } else {
                        self.all_items_flat_objects = false;
                    }
                    items_acc.observe(item);
                }
            }
            Value::Object(map) => {
                self.types.insert(SchemaType::Object);
                self.obj_count += 1;
                for (k, v) in map {
                    if !self.prop_accs.contains_key(k) {
                        self.prop_order.push(k.clone());
                    }
                    *self.prop_presence.entry(k.clone()).or_insert(0) += 1;
                    self.prop_accs.entry(k.clone()).or_default().observe(v);
                }
            }
        }
    }

    fn push_example(&mut self, val: Value) {
        if self.examples.len() < MAX_EXAMPLES && !self.examples.contains(&val) {
            self.examples.push(val);
        }
    }

    fn finalize(mut self) -> SchemaNode {
        // Collapse Integer + Number into Number
        if self.types.contains(&SchemaType::Integer) && self.types.contains(&SchemaType::Number) {
            self.types.remove(&SchemaType::Integer);
        }

        let numeric = if self.num_count > 0 {
            Some(NumericStats {
                min: self.num_min,
                max: self.num_max,
                mean: self.num_sum / (self.num_count as f64),
                sum: self.num_sum,
                count: self.num_count,
            })
        } else {
            None
        };

        let distinct_count = if !self.str_counts.is_empty() {
            Some(self.str_counts.len())
        } else {
            None
        };

        let mut top_values: Vec<TopValue> =
            if !self.str_counts.is_empty() && !self.str_overflow && self.str_counts.len() <= 24 {
                let mut pairs: Vec<(String, usize)> = self.str_counts.into_iter().collect();
                pairs.sort_by(|a, b| b.1.cmp(&a.1).then_with(|| a.0.cmp(&b.0)));
                pairs
                    .into_iter()
                    .take(8)
                    .map(|(value, count)| TopValue { value, count })
                    .collect()
            } else {
                Vec::new()
            };
        if top_values.len() == self.count && self.count > 4 {
            // All unique identifiers — not categorical
            top_values.clear();
        }

        let semantic_format = if self.semantic_total > 0 {
            self.semantic_votes
                .into_iter()
                .max_by_key(|(_, c)| *c)
                .filter(|(_, c)| (*c as f64) / (self.semantic_total as f64) >= 0.8)
                .map(|(fmt, _)| fmt)
        } else {
            None
        };

        let mut properties = Vec::with_capacity(self.prop_order.len());
        let mut required = Vec::new();
        for key in self.prop_order {
            if let Some(acc) = self.prop_accs.remove(&key) {
                let present = self.prop_presence.get(&key).copied().unwrap_or(0);
                let node = acc.finalize();
                if self.obj_count > 0 && present == self.obj_count && !node.is_nullable() {
                    required.push(key.clone());
                }
                properties.push((key, node));
            }
        }

        let is_uniform_table = if self.types.contains(&SchemaType::Array) {
            Some(self.all_items_flat_objects)
        } else {
            None
        };

        let items = self.items.map(|i| Box::new(i.finalize()));

        SchemaNode {
            types: self.types.into_iter().collect(),
            profile: FieldProfile {
                count: self.count,
                null_count: self.null_count,
                distinct_count,
                numeric,
                semantic_format,
                top_values,
                examples: self.examples,
                is_uniform_table,
            },
            properties,
            required,
            items,
        }
    }
}

pub fn infer_value_schema(value: &Value) -> SchemaNode {
    let mut acc = NodeAcc::default();
    acc.observe(value);
    acc.finalize()
}

pub fn infer_context_schema(ctx: &DataContext) -> SchemaReport {
    let bound = ctx.to_binding_value(Dialect::Jinja, None);
    let root = infer_value_schema(&bound);
    let json_schema = root.to_json_schema(true);

    let mut sample_rows = Map::new();
    for ds in &ctx.datasets {
        match &ds.value {
            Value::Array(arr) => {
                sample_rows.insert(
                    ds.name.clone(),
                    Value::Array(arr.iter().take(3).cloned().collect()),
                );
            }
            other => {
                sample_rows.insert(ds.name.clone(), other.clone());
            }
        }
    }

    let markdown_summary = crate::report::format_schema_report_markdown(
        &root,
        &sample_rows,
        &crate::report::SchemaReportOptions::default(),
    );

    SchemaReport {
        root,
        json_schema,
        markdown_summary,
        sample_rows,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use temple8_core::Dataset;

    #[test]
    fn infers_tabular_schema_and_stats() {
        let mut ctx = DataContext::new();
        ctx.add_dataset(Dataset {
            name: "sales".into(),
            format: "csv".into(),
            source_label: Some("sales.csv".into()),
            row_count: Some(3),
            value: serde_json::json!([
                {"region": "North", "revenue": 100.0, "date": "2026-01-15", "note": null},
                {"region": "South", "revenue": 250.5, "date": "2026-02-10", "note": "promo"},
                {"region": "North", "revenue": 150.0, "date": "2026-03-01", "note": "repeat"}
            ]),
            warnings: vec![],
        });
        let report = infer_context_schema(&ctx);
        let sales = report.root.property("sales").expect("sales property");
        assert!(sales.is_array());
        assert_eq!(sales.profile.is_uniform_table, Some(true));
        let item = sales.items.as_ref().expect("items");
        let rev = item.property("revenue").expect("revenue");
        assert!(rev.is_numeric());
        let stats = rev.profile.numeric.as_ref().expect("numeric stats");
        assert!((stats.min - 100.0).abs() < 1e-6);
        assert!((stats.max - 250.5).abs() < 1e-6);
        let date = item.property("date").expect("date");
        assert_eq!(date.profile.semantic_format, Some(SemanticFormat::Date));
        let note = item.property("note").expect("note");
        assert!(note.is_nullable());
    }
}
