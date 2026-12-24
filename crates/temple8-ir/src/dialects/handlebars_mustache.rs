use crate::ast::{BinaryOp, Expr, FilterCall, Literal, Node, PathSegment, TemplateIr, UnaryOp};
use crate::expr::parse_expr;
use temple8_core::{Diagnostic, Dialect, Span};

struct HbsChunk {
    is_tag: bool,
    raw: String,
    span: Span,
}

pub fn parse(source: &str, dialect: Dialect) -> TemplateIr {
    let mut diagnostics = Vec::new();
    let chunks = scan_hbs(source, &mut diagnostics);
    let mut idx = 0usize;
    let nodes = parse_hbs_nodes(&chunks, &mut idx, dialect, false, &mut diagnostics);
    TemplateIr {
        source_dialect: dialect,
        nodes,
        diagnostics,
    }
}

fn scan_hbs(source: &str, diagnostics: &mut Vec<Diagnostic>) -> Vec<HbsChunk> {
    let mut out = Vec::new();
    let mut pos = 0usize;
    while pos < source.len() {
        let rest = &source[pos..];
        let Some(rel) = rest.find("{{") else {
            out.push(HbsChunk {
                is_tag: false,
                raw: rest.to_string(),
                span: Span::from_offsets(source, pos, source.len()),
            });
            break;
        };
        if rel > 0 {
            out.push(HbsChunk {
                is_tag: false,
                raw: rest[..rel].to_string(),
                span: Span::from_offsets(source, pos, pos + rel),
            });
        }
        let start = pos + rel;
        // Handle {{{ triple-stash }}} or {{ double-stash }}
        let (open_len, close_delim) = if source[start..].starts_with("{{{") {
            (3, "}}}")
        } else {
            (2, "}}")
        };
        let after = start + open_len;
        if let Some(close_rel) = source[after..].find(close_delim) {
            let inner = source[after..after + close_rel].trim().to_string();
            let end = after + close_rel + close_delim.len();
            out.push(HbsChunk {
                is_tag: true,
                raw: inner,
                span: Span::from_offsets(source, start, end),
            });
            pos = end;
        } else {
            diagnostics.push(Diagnostic::error(
                "T8-HBS-001",
                "unclosed '{{' tag",
                Some(Span::from_offsets(source, start, source.len())),
            ));
            out.push(HbsChunk {
                is_tag: false,
                raw: source[start..].to_string(),
                span: Span::from_offsets(source, start, source.len()),
            });
            break;
        }
    }
    out
}

fn parse_hbs_nodes(
    chunks: &[HbsChunk],
    idx: &mut usize,
    dialect: Dialect,
    in_block: bool,
    diagnostics: &mut Vec<Diagnostic>,
) -> Vec<Node> {
    let mut nodes = Vec::new();
    while *idx < chunks.len() {
        let ch = &chunks[*idx];
        if !ch.is_tag {
            nodes.push(Node::Text {
                value: ch.raw.clone(),
            });
            *idx += 1;
            continue;
        }
        let raw = ch.raw.trim();
        if raw.starts_with('!') {
            let comment = raw
                .trim_start_matches('!')
                .trim_start_matches("--")
                .trim_end_matches("--")
                .trim()
                .to_string();
            nodes.push(Node::Comment { text: comment });
            *idx += 1;
            continue;
        }
        if in_block && (raw == "else" || raw.starts_with('/') || raw.starts_with("else if ")) {
            return nodes;
        }

        if let Some(rest) = raw.strip_prefix("#if ") {
            let start_span = ch.span;
            let cond = parse_hbs_expr(rest.trim()).unwrap_or_else(|e| {
                diagnostics.push(Diagnostic::warning(
                    "T8-HBS-IF",
                    format!("could not parse #if expression '{rest}': {e}"),
                    Some(start_span),
                ));
                Expr::Literal {
                    value: Literal::Bool(false),
                }
            });
            *idx += 1;
            let mut branches = Vec::new();
            let body = parse_hbs_nodes(chunks, idx, dialect, true, diagnostics);
            branches.push((cond, body));
            let mut else_body = None;
            while *idx < chunks.len() {
                let tag = chunks[*idx].raw.trim();
                if let Some(elif_rest) = tag.strip_prefix("else if ") {
                    let c = parse_hbs_expr(elif_rest.trim()).unwrap_or(Expr::Literal {
                        value: Literal::Bool(false),
                    });
                    *idx += 1;
                    let b = parse_hbs_nodes(chunks, idx, dialect, true, diagnostics);
                    branches.push((c, b));
                } else if tag == "else" {
                    *idx += 1;
                    else_body = Some(parse_hbs_nodes(chunks, idx, dialect, true, diagnostics));
                } else if tag.starts_with('/') {
                    *idx += 1;
                    break;
                } else {
                    break;
                }
            }
            nodes.push(Node::If {
                branches,
                else_body,
                span: start_span,
            });
        } else if let Some(rest) = raw.strip_prefix("#each ") {
            let start_span = ch.span;
            let (iter_str, item_name) = if let Some((left, right)) = rest.split_once(" as |") {
                let item = right.trim().trim_end_matches('|').trim().to_string();
                (left.trim(), item)
            } else {
                (rest.trim(), "this".to_string())
            };
            let iter = parse_hbs_expr(iter_str).unwrap_or(Expr::Path {
                root: iter_str.to_string(),
                segments: vec![],
            });
            *idx += 1;
            let body = parse_hbs_nodes(chunks, idx, dialect, true, diagnostics);
            let mut empty_body = None;
            if *idx < chunks.len() && chunks[*idx].raw.trim() == "else" {
                *idx += 1;
                empty_body = Some(parse_hbs_nodes(chunks, idx, dialect, true, diagnostics));
            }
            if *idx < chunks.len() && chunks[*idx].raw.trim().starts_with('/') {
                *idx += 1;
            }
            nodes.push(Node::For {
                item: item_name,
                index: None,
                iter,
                body,
                empty_body,
                span: start_span,
            });
        } else if let Some(section) = raw.strip_prefix('#') {
            // Mustache section `{{#items}}...{{/items}}`
            let start_span = ch.span;
            let name = section.trim();
            let iter = parse_expr(name).unwrap_or(Expr::Path {
                root: name.to_string(),
                segments: vec![],
            });
            *idx += 1;
            let body = parse_hbs_nodes(chunks, idx, dialect, true, diagnostics);
            if *idx < chunks.len() && chunks[*idx].raw.trim().starts_with('/') {
                *idx += 1;
            }
            nodes.push(Node::For {
                item: "this".to_string(),
                index: None,
                iter,
                body,
                empty_body: None,
                span: start_span,
            });
        } else if let Some(inv) = raw.strip_prefix('^') {
            let start_span = ch.span;
            let name = inv.trim();
            let cond = Expr::Unary {
                op: UnaryOp::Not,
                operand: Box::new(parse_expr(name).unwrap_or(Expr::Path {
                    root: name.to_string(),
                    segments: vec![],
                })),
            };
            *idx += 1;
            let body = parse_hbs_nodes(chunks, idx, dialect, true, diagnostics);
            if *idx < chunks.len() && chunks[*idx].raw.trim().starts_with('/') {
                *idx += 1;
            }
            nodes.push(Node::If {
                branches: vec![(cond, body)],
                else_body: None,
                span: start_span,
            });
        } else {
            match parse_hbs_expr(raw) {
                Ok(expr) => nodes.push(Node::Print {
                    expr,
                    span: ch.span,
                }),
                Err(e) => {
                    diagnostics.push(Diagnostic::warning(
                        "T8-HBS-EXPR",
                        format!("opaque Handlebars expression '{{{{{raw}}}}}': {e}"),
                        Some(ch.span),
                    ));
                    nodes.push(Node::Opaque {
                        dialect,
                        raw: format!("{{{{{raw}}}}}"),
                        reason: e,
                        span: ch.span,
                    });
                }
            }
            *idx += 1;
        }
    }
    nodes
}

/// Parse Handlebars helper calls like `currency row.total "$"` or `(gt x 0)` or plain paths.
fn parse_hbs_expr(raw: &str) -> Result<Expr, String> {
    let trimmed = raw.trim();
    let unwrapped = trimmed
        .strip_prefix('(')
        .and_then(|s| s.strip_suffix(')'))
        .unwrap_or(trimmed)
        .trim();

    let parts = split_hbs_args(unwrapped);
    if parts.is_empty() {
        return Err("empty expression".into());
    }
    if parts.len() == 1 {
        return parse_expr(&parts[0]);
    }

    let head = parts[0].as_str();
    // Binary helper forms: (eq a b), (gt a b), etc.
    let bin_op = match head {
        "eq" => Some(BinaryOp::Eq),
        "ne" => Some(BinaryOp::Ne),
        "lt" => Some(BinaryOp::Lt),
        "lte" => Some(BinaryOp::Le),
        "gt" => Some(BinaryOp::Gt),
        "gte" => Some(BinaryOp::Ge),
        "and" => Some(BinaryOp::And),
        "or" => Some(BinaryOp::Or),
        "add" => Some(BinaryOp::Add),
        "sub" => Some(BinaryOp::Sub),
        "mul" => Some(BinaryOp::Mul),
        "div" => Some(BinaryOp::Div),
        _ => None,
    };
    if let Some(op) = bin_op {
        if parts.len() == 3 {
            return Ok(Expr::Binary {
                left: Box::new(parse_hbs_expr(&parts[1])?),
                op,
                right: Box::new(parse_hbs_expr(&parts[2])?),
            });
        }
    }
    if head == "not" && parts.len() == 2 {
        return Ok(Expr::Unary {
            op: UnaryOp::Not,
            operand: Box::new(parse_hbs_expr(&parts[1])?),
        });
    }

    // Filter helper call: `currency row.total "$"` -> Filter(input: row.total, filter: currency("$"))
    let input = parse_hbs_expr(&parts[1])?;
    let mut args = Vec::new();
    for p in &parts[2..] {
        args.push(parse_hbs_expr(p)?);
    }
    Ok(Expr::Filter {
        input: Box::new(input),
        filter: FilterCall {
            name: head.to_string(),
            args,
        },
    })
}

fn split_hbs_args(s: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut cur = String::new();
    let mut depth = 0usize;
    let mut in_quote: Option<char> = None;
    for ch in s.chars() {
        if let Some(q) = in_quote {
            cur.push(ch);
            if ch == q {
                in_quote = None;
            }
            continue;
        }
        match ch {
            '"' | '\'' => {
                in_quote = Some(ch);
                cur.push(ch);
            }
            '(' => {
                depth += 1;
                cur.push(ch);
            }
            ')' => {
                depth = depth.saturating_sub(1);
                cur.push(ch);
            }
            c if c.is_whitespace() && depth == 0 => {
                if !cur.is_empty() {
                    out.push(std::mem::take(&mut cur));
                }
            }
            _ => cur.push(ch),
        }
    }
    if !cur.is_empty() {
        out.push(cur);
    }
    out
}

pub fn emit(ir: &TemplateIr, target: Dialect) -> (String, Vec<Diagnostic>) {
    let mut out = String::new();
    let mut diags = Vec::new();
    emit_hbs_nodes(&ir.nodes, target, &mut out, &mut diags);
    (out, diags)
}

fn emit_hbs_nodes(nodes: &[Node], target: Dialect, out: &mut String, diags: &mut Vec<Diagnostic>) {
    let is_mustache = target == Dialect::Mustache;
    for node in nodes {
        match node {
            Node::Text { value } => out.push_str(value),
            Node::Print { expr, span } => {
                if is_mustache && has_filter_or_op(expr) {
                    diags.push(Diagnostic::warning(
                        "T8-PORT-MUSTACHE-FILTER",
                        "Mustache does not support filters/operators; emitting base path only",
                        Some(*span),
                    ));
                    out.push_str(&format!("{{{{{}}}}}", emit_mustache_base(expr)));
                } else {
                    // Use triple-stash for Markdown/text safety in Handlebars to avoid HTML-escaping quotes/JSON
                    out.push_str(&format!("{{{{{{{}}}}}}}", emit_hbs_expr(expr, false)));
                }
            }
            Node::If {
                branches,
                else_body,
                span,
            } => {
                if is_mustache {
                    if let Some((cond, body)) = branches.first() {
                        if has_filter_or_op(cond) {
                            diags.push(Diagnostic::warning(
                                "T8-PORT-MUSTACHE-IF",
                                "Mustache only supports truthy section checks, not complex conditions",
                                Some(*span),
                            ));
                        }
                        let key = emit_mustache_base(cond);
                        out.push_str(&format!("{{{{#{key}}}}}"));
                        emit_hbs_nodes(body, target, out, diags);
                        out.push_str(&format!("{{{{/{key}}}}}"));
                        if let Some(eb) = else_body {
                            out.push_str(&format!("{{{{^{key}}}}}"));
                            emit_hbs_nodes(eb, target, out, diags);
                            out.push_str(&format!("{{{{/{key}}}}}"));
                        }
                    }
                } else {
                    for (i, (cond, body)) in branches.iter().enumerate() {
                        let cond_s = emit_hbs_expr(cond, true);
                        if i == 0 {
                            out.push_str(&format!("{{{{#if {cond_s}}}}}"));
                        } else {
                            out.push_str(&format!("{{{{else if {cond_s}}}}}"));
                        }
                        emit_hbs_nodes(body, target, out, diags);
                    }
                    if let Some(eb) = else_body {
                        out.push_str("{{else}}");
                        emit_hbs_nodes(eb, target, out, diags);
                    }
                    out.push_str("{{/if}}");
                }
            }
            Node::For {
                item,
                iter,
                body,
                empty_body,
                ..
            } => {
                if is_mustache {
                    let key = emit_mustache_base(iter);
                    out.push_str(&format!("{{{{#{key}}}}}"));
                    emit_hbs_nodes(body, target, out, diags);
                    out.push_str(&format!("{{{{/{key}}}}}"));
                    if let Some(eb) = empty_body {
                        out.push_str(&format!("{{{{^{key}}}}}"));
                        emit_hbs_nodes(eb, target, out, diags);
                        out.push_str(&format!("{{{{/{key}}}}}"));
                    }
                } else {
                    let iter_s = emit_hbs_expr(iter, true);
                    if item == "this" {
                        out.push_str(&format!("{{{{#each {iter_s}}}}}"));
                    } else {
                        out.push_str(&format!("{{{{#each {iter_s} as |{item}|}}}}"));
                    }
                    emit_hbs_nodes(body, target, out, diags);
                    if let Some(eb) = empty_body {
                        out.push_str("{{else}}");
                        emit_hbs_nodes(eb, target, out, diags);
                    }
                    out.push_str("{{/each}}");
                }
            }
            Node::Let { name, expr, span } => {
                diags.push(Diagnostic::warning(
                    "T8-PORT-LET",
                    format!(
                        "'let {name}' binding has no direct equivalent in {}; emitted as comment",
                        target.as_str()
                    ),
                    Some(*span),
                ));
                out.push_str(&format!(
                    "{{{{! let {name} = {} }}}}",
                    emit_hbs_expr(expr, false)
                ));
            }
            Node::Comment { text } => {
                out.push_str(&format!("{{{{! {text} }}}}"));
            }
            Node::Raw { value } => {
                if is_mustache {
                    out.push_str(value);
                } else {
                    out.push_str(&value.replace("{{", "\\{{"));
                }
            }
            Node::Opaque {
                dialect,
                raw,
                reason,
                span,
            } => {
                if *dialect != target {
                    diags.push(Diagnostic::warning(
                        "T8-PORT-OPAQUE",
                        format!(
                            "opaque {} construct kept verbatim in {} output ({reason})",
                            dialect.as_str(),
                            target.as_str()
                        ),
                        Some(*span),
                    ));
                }
                out.push_str(raw);
            }
        }
    }
}

fn has_filter_or_op(expr: &Expr) -> bool {
    matches!(
        expr,
        Expr::Filter { .. } | Expr::Binary { .. } | Expr::Unary { .. }
    )
}

fn emit_mustache_base(expr: &Expr) -> String {
    match expr {
        Expr::Filter { input, .. } => emit_mustache_base(input),
        Expr::Unary { operand, .. } => emit_mustache_base(operand),
        Expr::Binary { left, .. } => emit_mustache_base(left),
        other => emit_hbs_expr(other, false),
    }
}

fn emit_hbs_expr(expr: &Expr, subexpr: bool) -> String {
    match expr {
        Expr::Literal { value } => match value {
            Literal::Null => "null".to_string(),
            Literal::Bool(b) => b.to_string(),
            Literal::Int(i) => i.to_string(),
            Literal::Float(f) => f.to_string(),
            Literal::String(s) => serde_json::to_string(s).unwrap_or_else(|_| format!("\"{s}\"")),
        },
        Expr::Path { root, segments } => {
            let mut s = root.clone();
            for seg in segments {
                match seg {
                    PathSegment::Field(f) => {
                        s.push('.');
                        s.push_str(f);
                    }
                    PathSegment::Index(i) => {
                        s.push('.');
                        s.push_str(&i.to_string());
                    }
                }
            }
            s
        }
        Expr::Unary { op, operand } => {
            let inner = emit_hbs_expr(operand, true);
            let call = match op {
                UnaryOp::Not => format!("not {inner}"),
                UnaryOp::Neg => format!("sub 0 {inner}"),
            };
            if subexpr {
                format!("({call})")
            } else {
                call
            }
        }
        Expr::Binary { left, op, right } => {
            let call = format!(
                "{} {} {}",
                op.as_hbs_helper(),
                emit_hbs_expr(left, true),
                emit_hbs_expr(right, true)
            );
            if subexpr {
                format!("({call})")
            } else {
                call
            }
        }
        Expr::Filter { input, filter } => {
            let mut parts = vec![filter.name.clone(), emit_hbs_expr(input, true)];
            for a in &filter.args {
                parts.push(emit_hbs_expr(a, true));
            }
            let call = parts.join(" ");
            if subexpr {
                format!("({call})")
            } else {
                call
            }
        }
        Expr::Member { target, field } => {
            format!("{}.{field}", emit_hbs_expr(target, false))
        }
        Expr::Index { target, index } => {
            format!(
                "{}.{}",
                emit_hbs_expr(target, false),
                emit_hbs_expr(index, false)
            )
        }
        Expr::Object { .. }
        | Expr::Array { .. }
        | Expr::ForComp { .. }
        | Expr::IfExpr { .. }
        | Expr::Block { .. } => "json_pretty data".to_string(),
    }
}
