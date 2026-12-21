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
        _ => input.clone(),
    }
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
