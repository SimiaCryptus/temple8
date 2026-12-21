use serde_json::Value;

/// Canonical portable filter operations shared by MiniJinja, Handlebars, and the t8ir evaluator.
pub fn apply_filter(name: &str, input: &Value, args: &[Value]) -> Value {
    match name {
        "upper" => Value::String(val_to_string(input).to_uppercase()),
        "lower" => Value::String(val_to_string(input).to_lowercase()),
        "title" => Value::String(to_title_case(&val_to_string(input))),
        "trim" => Value::String(val_to_string(input).trim().to_string()),
        "truncate" => {
            let max_len = args
                .first()
                .and_then(|v| v.as_u64())
                .unwrap_or(80) as usize;
            let s = val_to_string(input);
            if s.chars().count() <= max_len {
                Value::String(s)
            } else {
                let cut: String = s.chars().take(max_len.saturating_sub(1)).collect();
                Value::String(format!("{cut}…"))
            }
        }
        "default" => {
            let is_empty = match input {
                Value::Null => true,
                Value::String(s) => s.is_empty(),
                _ => false,
            };
            if is_empty {
                args.first().cloned().unwrap_or(Value::String(String::new()))
            } else {
                input.clone()
            }
        }
        "escape_md" => Value::String(escape_markdown(&val_to_string(input))),
        "escape_html" => Value::String(escape_html(&val_to_string(input))),
        "round" => {
            let digits = args.first().and_then(|v| v.as_u64()).unwrap_or(0) as i32;
            let f = val_to_f64(input).unwrap_or(0.0);
            let factor = 10_f64.powi(digits);
            let rounded = (f * factor).round() / factor;
            serde_json::Number::from_f64(rounded)
                .map(Value::Number)
                .unwrap_or(Value::from(0))
        }
        "number" => {
            let decimals = args.first().and_then(|v| v.as_u64()).unwrap_or(2) as usize;
            let f = val_to_f64(input).unwrap_or(0.0);
            Value::String(format_number_commas(f, decimals))
        }
        "currency" => {
            let symbol = args
                .first()
                .and_then(|v| v.as_str())
                .unwrap_or("$");
            let f = val_to_f64(input).unwrap_or(0.0);
            if f < 0.0 {
                Value::String(format!("-{symbol}{}", format_number_commas(-f, 2)))
            } else {
                Value::String(format!("{symbol}{}", format_number_commas(f, 2)))
            }
        }
        "percent" => {
            let decimals = args.first().and_then(|v| v.as_u64()).unwrap_or(1) as usize;
            let f = val_to_f64(input).unwrap_or(0.0);
            Value::String(format!("{:.*}%", decimals, f * 100.0))
        }
        "length" => {
            let len = match input {
                Value::Array(a) => a.len(),
                Value::Object(m) => m.len(),
                Value::String(s) => s.chars().count(),
                Value::Null => 0,
                _ => 1,
            };
            Value::from(len)
        }
        "first" => match input {
            Value::Array(a) => a.first().cloned().unwrap_or(Value::Null),
            other => other.clone(),
        },
        "last" => match input {
            Value::Array(a) => a.last().cloned().unwrap_or(Value::Null),
            other => other.clone(),
        },
        "join" => {
            let sep = args.first().and_then(|v| v.as_str()).unwrap_or(", ");
            match input {
                Value::Array(a) => {
                    let parts: Vec<String> = a.iter().map(val_to_string).collect();
                    Value::String(parts.join(sep))
                }
                other => Value::String(val_to_string(other)),
            }
        }
        "sort_by" => {
            let field = args.first().and_then(|v| v.as_str()).unwrap_or("");
            match input {
                Value::Array(a) => {
                    let mut cloned = a.clone();
                    cloned.sort_by(|x, y| {
                        let vx = x.get(field);
                        let vy = y.get(field);
                        compare_opt_values(vx, vy)
                    });
                    Value::Array(cloned)
                }
                other => other.clone(),
            }
        }
        "reverse" => match input {
            Value::Array(a) => {
                let mut cloned = a.clone();
                cloned.reverse();
                Value::Array(cloned)
            }
            Value::String(s) => Value::String(s.chars().rev().collect()),
            other => other.clone(),
        },
        "take" => {
            let n = args.first().and_then(|v| v.as_u64()).unwrap_or(10) as usize;
            match input {
                Value::Array(a) => Value::Array(a.iter().take(n).cloned().collect()),
                other => other.clone(),
            }
        }
        "sum" => {
            let field = args.first().and_then(|v| v.as_str());
            let nums = extract_numbers(input, field);
            let total: f64 = nums.into_iter().sum();
            f64_to_value(total)
        }
        "avg" => {
            let field = args.first().and_then(|v| v.as_str());
            let nums = extract_numbers(input, field);
            if nums.is_empty() {
                Value::from(0.0)
            } else {
                let total: f64 = nums.iter().sum();
                f64_to_value(total / (nums.len() as f64))
            }
        }
        "min" => {
            let field = args.first().and_then(|v| v.as_str());
            let nums = extract_numbers(input, field);
            nums.into_iter()
                .reduce(f64::min)
                .map(f64_to_value)
                .unwrap_or(Value::Null)
        }
        "max" => {
            let field = args.first().and_then(|v| v.as_str());
            let nums = extract_numbers(input, field);
            nums.into_iter()
                .reduce(f64::max)
                .map(f64_to_value)
                .unwrap_or(Value::Null)
        }
        "json" => Value::String(serde_json::to_string(input).unwrap_or_else(|_| "null".into())),
        "json_pretty" => Value::String(
            serde_json::to_string_pretty(input).unwrap_or_else(|_| "null".into()),
        ),
        "where" => filter_where(input, args),
        "pluck" => {
            let field = args.first().and_then(|v| v.as_str()).unwrap_or("");
            match input {
                Value::Array(a) => Value::Array(
                    a.iter()
                        .map(|item| item.get(field).cloned().unwrap_or(Value::Null))
                        .collect(),
                ),
                other => other.clone(),
            }
        }
        "pick" => {
            let fields: Vec<&str> = args.iter().filter_map(|v| v.as_str()).collect();
            match input {
                Value::Object(m) => Value::Object(pick_fields(m, &fields)),
                Value::Array(a) => Value::Array(
                    a.iter()
                        .map(|item| match item {
                            Value::Object(m) => Value::Object(pick_fields(m, &fields)),
                            other => other.clone(),
                        })
                        .collect(),
                ),
                other => other.clone(),
            }
        }
        "omit" => {
            let fields: Vec<&str> = args.iter().filter_map(|v| v.as_str()).collect();
            match input {
                Value::Object(m) => Value::Object(omit_fields(m, &fields)),
                Value::Array(a) => Value::Array(
                    a.iter()
                        .map(|item| match item {
                            Value::Object(m) => Value::Object(omit_fields(m, &fields)),
                            other => other.clone(),
                        })
                        .collect(),
                ),
                other => other.clone(),
            }
        }
        "group_by" => {
            let field = args.first().and_then(|v| v.as_str()).unwrap_or("");
            match input {
                Value::Array(a) => {
                    let mut keys: Vec<String> = Vec::new();
                    let mut buckets: std::collections::HashMap<String, Vec<Value>> =
                        std::collections::HashMap::new();
                    for item in a {
                        let key = item
                            .get(field)
                            .map(val_to_string)
                            .unwrap_or_default();
                        if !buckets.contains_key(&key) {
                            keys.push(key.clone());
                        }
                        buckets.entry(key).or_default().push(item.clone());
                    }
                    let groups: Vec<Value> = keys
                        .into_iter()
                        .map(|k| {
                            let items = buckets.remove(&k).unwrap_or_default();
                            let count = items.len();
                            let mut obj = serde_json::Map::new();
                            obj.insert("key".to_string(), Value::String(k));
                            obj.insert("count".to_string(), Value::from(count));
                            obj.insert("items".to_string(), Value::Array(items));
                            Value::Object(obj)
                        })
                        .collect();
                    Value::Array(groups)
                }
                other => other.clone(),
            }
        }
        "unique" => {
            let field = args.first().and_then(|v| v.as_str());
            match input {
                Value::Array(a) => {
                    let mut seen = std::collections::HashSet::new();
                    let mut out = Vec::new();
                    for item in a {
                        let key = match field {
                            Some(f) if !f.is_empty() => {
                                serde_json::to_string(item.get(f).unwrap_or(&Value::Null))
                                    .unwrap_or_default()
                            }
                            _ => serde_json::to_string(item).unwrap_or_default(),
                        };
                        if seen.insert(key) {
                            out.push(item.clone());
                        }
                    }
                    Value::Array(out)
                }
                other => other.clone(),
            }
        }
        "flatten" => match input {
            Value::Array(a) => {
                let mut out = Vec::new();
                for item in a {
                    if let Value::Array(inner) = item {
                        out.extend(inner.iter().cloned());
                    } else {
                        out.push(item.clone());
                    }
                }
                Value::Array(out)
            }
            other => other.clone(),
        },
        "skip" => {
            let n = args.first().and_then(|v| v.as_u64()).unwrap_or(0) as usize;
            match input {
                Value::Array(a) => Value::Array(a.iter().skip(n).cloned().collect()),
                other => other.clone(),
            }
        }
        "keys" => match input {
            Value::Object(m) => Value::Array(m.keys().map(|k| Value::String(k.clone())).collect()),
            _ => Value::Array(vec![]),
        },
        "values" => match input {
            Value::Object(m) => Value::Array(m.values().cloned().collect()),
            Value::Array(a) => Value::Array(a.clone()),
            _ => Value::Array(vec![]),
        },
        "entries" => match input {
            Value::Object(m) => Value::Array(
                m.iter()
                    .map(|(k, v)| {
                        let mut e = serde_json::Map::new();
                        e.insert("key".to_string(), Value::String(k.clone()));
                        e.insert("value".to_string(), v.clone());
                        Value::Object(e)
                    })
                    .collect(),
            ),
            _ => Value::Array(vec![]),
        },
        "merge" => match (input, args.first()) {
            (Value::Object(base), Some(Value::Object(other))) => {
                let mut merged = base.clone();
                for (k, v) in other {
                    merged.insert(k.clone(), v.clone());
                }
                Value::Object(merged)
            }
            _ => input.clone(),
        },
        "replace" => {
            let from = args.first().map(val_to_string).unwrap_or_default();
            let to = args.get(1).map(val_to_string).unwrap_or_default();
            Value::String(val_to_string(input).replace(&from, &to))
        }
        "split" => {
            let sep = args.first().and_then(|v| v.as_str()).unwrap_or(",");
            Value::Array(
                val_to_string(input)
                    .split(sep)
                    .map(|s| Value::String(s.to_string()))
                    .collect(),
            )
        }
        "to_number" => match val_to_f64(input) {
            Some(f) => f64_to_value(f),
            None => Value::Null,
        },
        "to_string" => Value::String(val_to_string(input)),
        "to_bool" => {
            let b = match input {
                Value::Null => false,
                Value::Bool(b) => *b,
                Value::Number(n) => n.as_f64().is_some_and(|f| f != 0.0),
                Value::String(s) => {
                    let low = s.trim().to_ascii_lowercase();
                    !low.is_empty() && low != "false" && low != "0" && low != "no"
                }
                Value::Array(a) => !a.is_empty(),
                Value::Object(m) => !m.is_empty(),
            };
            Value::Bool(b)
        }
        _ => input.clone(),
    }
}

fn filter_where(input: &Value, args: &[Value]) -> Value {
    let Some(arr) = input.as_array() else {
        return input.clone();
    };
    let Some(field) = args.first().and_then(|v| v.as_str()) else {
        return input.clone();
    };
    let (op, target) = if args.len() >= 3 {
        (args[1].as_str().unwrap_or("=="), &args[2])
    } else if args.len() == 2 {
        ("==", &args[1])
    } else {
        // Truthy check on field
        return Value::Array(
            arr.iter()
                .filter(|item| {
                    item.get(field).is_some_and(|v| match v {
                        Value::Null => false,
                        Value::Bool(b) => *b,
                        Value::Number(n) => n.as_f64().is_some_and(|f| f != 0.0),
                        Value::String(s) => !s.is_empty(),
                        Value::Array(a) => !a.is_empty(),
                        Value::Object(m) => !m.is_empty(),
                    })
                })
                .cloned()
                .collect(),
        );
    };

    let matched: Vec<Value> = arr
        .iter()
        .filter(|item| {
            let Some(v) = item.get(field) else {
                return op == "!=" && !target.is_null();
            };
            match op {
                "==" | "=" | "eq" => v == target || val_to_string(v) == val_to_string(target),
                "!=" | "ne" => v != target && val_to_string(v) != val_to_string(target),
                ">" | "gt" => compare_opt_values(Some(v), Some(target)).is_gt(),
                ">=" | "gte" => !compare_opt_values(Some(v), Some(target)).is_lt(),
                "<" | "lt" => compare_opt_values(Some(v), Some(target)).is_lt(),
                "<=" | "lte" => !compare_opt_values(Some(v), Some(target)).is_gt(),
                "contains" => val_to_string(v)
                    .to_ascii_lowercase()
                    .contains(&val_to_string(target).to_ascii_lowercase()),
                "starts_with" => val_to_string(v)
                    .to_ascii_lowercase()
                    .starts_with(&val_to_string(target).to_ascii_lowercase()),
                "ends_with" => val_to_string(v)
                    .to_ascii_lowercase()
                    .ends_with(&val_to_string(target).to_ascii_lowercase()),
                _ => v == target,
            }
        })
        .cloned()
        .collect();
    Value::Array(matched)
}

fn pick_fields(
    m: &serde_json::Map<String, Value>,
    fields: &[&str],
) -> serde_json::Map<String, Value> {
    let mut out = serde_json::Map::new();
    for f in fields {
        if let Some(v) = m.get(*f) {
            out.insert((*f).to_string(), v.clone());
        }
    }
    out
}

fn omit_fields(
    m: &serde_json::Map<String, Value>,
    fields: &[&str],
) -> serde_json::Map<String, Value> {
    let mut out = serde_json::Map::new();
    for (k, v) in m {
        if !fields.iter().any(|f| *f == k.as_str()) {
            out.insert(k.clone(), v.clone());
        }
    }
    out
}

pub fn val_to_string(v: &Value) -> String {
    match v {
        Value::Null => String::new(),
        Value::Bool(b) => b.to_string(),
        Value::Number(n) => n.to_string(),
        Value::String(s) => s.clone(),
        other => serde_json::to_string(other).unwrap_or_default(),
    }
}

pub fn val_to_f64(v: &Value) -> Option<f64> {
    match v {
        Value::Number(n) => n.as_f64(),
        Value::String(s) => s.trim().replace([',', '$', '%'], "").parse::<f64>().ok(),
        _ => None,
    }
}

fn f64_to_value(f: f64) -> Value {
    if !f.is_finite() {
        return Value::from(0);
    }
    if (f.fract()).abs() < 1e-12 && f.abs() < (i64::MAX as f64) {
        Value::from(f as i64)
    } else {
        serde_json::Number::from_f64(f)
            .map(Value::Number)
            .unwrap_or(Value::from(0))
    }
}

fn extract_numbers(input: &Value, field: Option<&str>) -> Vec<f64> {
    let Some(arr) = input.as_array() else {
        return val_to_f64(input).into_iter().collect();
    };
    arr.iter()
        .filter_map(|item| match field {
            Some(f) if !f.is_empty() => item.get(f).and_then(val_to_f64),
            _ => val_to_f64(item),
        })
        .collect()
}

fn compare_opt_values(a: Option<&Value>, b: Option<&Value>) -> std::cmp::Ordering {
    match (a.and_then(val_to_f64), b.and_then(val_to_f64)) {
        (Some(fa), Some(fb)) => fa.partial_cmp(&fb).unwrap_or(std::cmp::Ordering::Equal),
        _ => {
            let sa = a.map(val_to_string).unwrap_or_default();
            let sb = b.map(val_to_string).unwrap_or_default();
            sa.cmp(&sb)
        }
    }
}

pub fn format_number_commas(val: f64, decimals: usize) -> String {
    let neg = val < 0.0;
    let abs = val.abs();
    let formatted = format!("{abs:.decimals$}");
    let (int_part, frac_part) = match formatted.split_once('.') {
        Some((i, f)) => (i, Some(f)),
        None => (formatted.as_str(), None),
    };
    let mut with_commas = String::with_capacity(int_part.len() + int_part.len() / 3);
    for (idx, ch) in int_part.chars().rev().enumerate() {
        if idx > 0 && idx % 3 == 0 {
            with_commas.push(',');
        }
        with_commas.push(ch);
    }
    let int_grouped: String = with_commas.chars().rev().collect();
    let sign = if neg { "-" } else { "" };
    match frac_part {
        Some(f) => format!("{sign}{int_grouped}.{f}"),
        None => format!("{sign}{int_grouped}"),
    }
}

fn to_title_case(s: &str) -> String {
    s.split_whitespace()
        .map(|w| {
            let mut chars = w.chars();
            match chars.next() {
                Some(first) => {
                    let mut out = first.to_uppercase().to_string();
                    out.push_str(&chars.as_str().to_lowercase());
                    out
                }
                None => String::new(),
            }
        })
        .collect::<Vec<_>>()
        .join(" ")
}

pub fn escape_markdown(s: &str) -> String {
    s.replace('\\', "\\\\")
        .replace('|', "\\|")
        .replace('\n', " ")
        .replace('\r', "")
}

pub fn escape_html(s: &str) -> String {
    s.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&#39;")
}
