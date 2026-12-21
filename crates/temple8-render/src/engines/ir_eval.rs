use crate::filter_ops::{apply_filter, val_to_f64, val_to_string};
use crate::RenderError;
use serde_json::{Map, Value};
use temple8_core::Dialect;
use temple8_ir::{parse_dialect, BinaryOp, Expr, Literal, Node, PathSegment, UnaryOp};

/// Reference t8ir evaluator: 100% pure-Rust, WASM-safe executor for Liquid & Mustache
/// (and parity reference for all dialects).
pub fn render(template: &str, dialect: Dialect, binding: &Value) -> Result<String, RenderError> {
    let ir = parse_dialect(template, dialect);
    let mut scopes: Vec<Map<String, Value>> = Vec::new();
    let root_map = binding.as_object().cloned().unwrap_or_default();
    scopes.push(root_map);

    let mut out = String::new();
    eval_nodes(&ir.nodes, &mut scopes, &mut out);
    Ok(out)
}

fn eval_nodes(nodes: &[Node], scopes: &mut Vec<Map<String, Value>>, out: &mut String) {
    for node in nodes {
        match node {
            Node::Text { value } | Node::Raw { value } => out.push_str(value),
            Node::Comment { .. } => {}
            Node::Opaque { raw, .. } => out.push_str(raw),
            Node::Print { expr, .. } => {
                let val = eval_expr(expr, scopes);
                out.push_str(&val_to_string(&val));
            }
            Node::Let { name, expr, .. } => {
                let val = eval_expr(expr, scopes);
                if let Some(top) = scopes.last_mut() {
                    top.insert(name.clone(), val);
                }
            }
            Node::If {
                branches,
                else_body,
                ..
            } => {
                let mut matched = false;
                for (cond, body) in branches {
                    if is_truthy(&eval_expr(cond, scopes)) {
                        eval_nodes(body, scopes, out);
                        matched = true;
                        break;
                    }
                }
                if !matched {
                    if let Some(eb) = else_body {
                        eval_nodes(eb, scopes, out);
                    }
                }
            }
            Node::For {
                item,
                iter,
                body,
                empty_body,
                ..
            } => {
                let coll = eval_expr(iter, scopes);
                match coll {
                    Value::Array(arr) if !arr.is_empty() => {
                        let len = arr.len();
                        for (idx, elem) in arr.into_iter().enumerate() {
                            let mut frame = Map::new();
                            if item == "this" {
                                if let Value::Object(obj) = &elem {
                                    for (k, v) in obj {
                                        frame.insert(k.clone(), v.clone());
                                    }
                                }
                            }
                            frame.insert(item.clone(), elem);
                            let mut loop_meta = Map::new();
                            loop_meta.insert("index".into(), Value::from(idx + 1));
                            loop_meta.insert("index0".into(), Value::from(idx));
                            loop_meta.insert("first".into(), Value::Bool(idx == 0));
                            loop_meta.insert("last".into(), Value::Bool(idx + 1 == len));
                            loop_meta.insert("length".into(), Value::from(len));
                            frame.insert("loop".into(), Value::Object(loop_meta.clone()));
                            frame.insert("forloop".into(), Value::Object(loop_meta));
                            scopes.push(frame);
                            eval_nodes(body, scopes, out);
                            scopes.pop();
                        }
                    }
                    Value::Bool(true) if item == "this" => {
                        // Mustache truthy section
                        eval_nodes(body, scopes, out);
                    }
                    Value::Object(obj) if !obj.is_empty() && item == "this" => {
                        // Mustache object section
                        scopes.push(obj);
                        eval_nodes(body, scopes, out);
                        scopes.pop();
                    }
                    _ => {
                        if let Some(eb) = empty_body {
                            eval_nodes(eb, scopes, out);
                        }
                    }
                }
            }
        }
    }
}

fn eval_expr(expr: &Expr, scopes: &[Map<String, Value>]) -> Value {
    match expr {
        Expr::Literal { value } => match value {
            Literal::Null => Value::Null,
            Literal::Bool(b) => Value::Bool(*b),
            Literal::Int(i) => Value::from(*i),
            Literal::Float(f) => serde_json::Number::from_f64(*f)
                .map(Value::Number)
                .unwrap_or(Value::Null),
            Literal::String(s) => Value::String(s.clone()),
        },
        Expr::Path { root, segments } => {
            let mut cur = lookup(scopes, root).cloned().unwrap_or(Value::Null);
            for seg in segments {
                cur = match (cur, seg) {
                    (Value::Object(mut m), PathSegment::Field(f)) => {
                        m.remove(f).unwrap_or(Value::Null)
                    }
                    (Value::Array(mut a), PathSegment::Index(i)) => {
                        if *i < a.len() {
                            a.swap_remove(*i)
                        } else {
                            Value::Null
                        }
                    }
                    _ => Value::Null,
                };
            }
            cur
        }
        Expr::Unary { op, operand } => {
            let v = eval_expr(operand, scopes);
            match op {
                UnaryOp::Not => Value::Bool(!is_truthy(&v)),
                UnaryOp::Neg => Value::from(-val_to_f64(&v).unwrap_or(0.0)),
            }
        }
        Expr::Binary { left, op, right } => {
            let l = eval_expr(left, scopes);
            let r = eval_expr(right, scopes);
            match op {
                BinaryOp::Eq => Value::Bool(l == r || val_to_string(&l) == val_to_string(&r)),
                BinaryOp::Ne => Value::Bool(l != r && val_to_string(&l) != val_to_string(&r)),
                BinaryOp::Lt => Value::Bool(val_to_f64(&l).unwrap_or(0.0) < val_to_f64(&r).unwrap_or(0.0)),
                BinaryOp::Le => Value::Bool(val_to_f64(&l).unwrap_or(0.0) <= val_to_f64(&r).unwrap_or(0.0)),
                BinaryOp::Gt => Value::Bool(val_to_f64(&l).unwrap_or(0.0) > val_to_f64(&r).unwrap_or(0.0)),
                BinaryOp::Ge => Value::Bool(val_to_f64(&l).unwrap_or(0.0) >= val_to_f64(&r).unwrap_or(0.0)),
                BinaryOp::And => Value::Bool(is_truthy(&l) && is_truthy(&r)),
                BinaryOp::Or => Value::Bool(is_truthy(&l) || is_truthy(&r)),
                BinaryOp::Add => Value::from(val_to_f64(&l).unwrap_or(0.0) + val_to_f64(&r).unwrap_or(0.0)),
                BinaryOp::Sub => Value::from(val_to_f64(&l).unwrap_or(0.0) - val_to_f64(&r).unwrap_or(0.0)),
                BinaryOp::Mul => Value::from(val_to_f64(&l).unwrap_or(0.0) * val_to_f64(&r).unwrap_or(0.0)),
                BinaryOp::Div => {
                    let d = val_to_f64(&r).unwrap_or(0.0);
                    if d == 0.0 {
                        Value::from(0.0)
                    } else {
                        Value::from(val_to_f64(&l).unwrap_or(0.0) / d)
                    }
                }
            }
        }
        Expr::Filter { input, filter } => {
            let val = eval_expr(input, scopes);
            let args: Vec<Value> = filter.args.iter().map(|a| eval_expr(a, scopes)).collect();
            apply_filter(&filter.name, &val, &args)
        }
    }
}

fn lookup<'a>(scopes: &'a [Map<String, Value>], name: &str) -> Option<&'a Value> {
    for scope in scopes.iter().rev() {
        if let Some(v) = scope.get(name) {
            return Some(v);
        }
    }
    None
}

fn is_truthy(v: &Value) -> bool {
    match v {
        Value::Null => false,
        Value::Bool(b) => *b,
        Value::Number(n) => n.as_f64().is_some_and(|f| f != 0.0),
        Value::String(s) => !s.is_empty(),
        Value::Array(a) => !a.is_empty(),
        Value::Object(m) => !m.is_empty(),
    }
}
