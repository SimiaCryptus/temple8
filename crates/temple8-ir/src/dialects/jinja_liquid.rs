use crate::ast::{Expr, Literal, Node, PathSegment, TemplateIr, UnaryOp};
use crate::expr::parse_expr;
use temple8_core::{Dialect, Diagnostic, Span};

#[derive(Debug)]
enum TagKind {
    Print(String),
    Block(String),
    Comment(String),
}

struct TokenizedChunk {
    kind: ChunkKind,
    span: Span,
}

enum ChunkKind {
    Text(String),
    Tag(TagKind),
}

pub fn parse(source: &str, dialect: Dialect) -> TemplateIr {
    let mut diagnostics = Vec::new();
    let chunks = scan_chunks(source, &mut diagnostics);
    let mut idx = 0usize;
    let nodes = parse_nodes(&chunks, &mut idx, dialect, &[], &mut diagnostics);
    TemplateIr {
        source_dialect: dialect,
        nodes,
        diagnostics,
    }
}

fn scan_chunks(source: &str, diagnostics: &mut Vec<Diagnostic>) -> Vec<TokenizedChunk> {
    let mut out = Vec::new();
    let mut pos = 0usize;
    let bytes = source.as_bytes();
    while pos < bytes.len() {
        let rest = &source[pos..];
        let next_open = find_next_delim(rest);
        let Some((rel, delim)) = next_open else {
            out.push(TokenizedChunk {
                kind: ChunkKind::Text(rest.to_string()),
                span: Span::from_offsets(source, pos, source.len()),
            });
            break;
        };
        if rel > 0 {
            out.push(TokenizedChunk {
                kind: ChunkKind::Text(rest[..rel].to_string()),
                span: Span::from_offsets(source, pos, pos + rel),
            });
        }
        let tag_start = pos + rel;
        let close_delim = match delim {
            "{{" => "}}",
            "{%" => "%}",
            "{#" => "#}",
            _ => unreachable!(),
        };
        let after_open = tag_start + 2;
        if let Some(close_rel) = source[after_open..].find(close_delim) {
            let inner_raw = &source[after_open..after_open + close_rel];
            let inner = inner_raw
                .strip_prefix('-')
                .unwrap_or(inner_raw)
                .strip_suffix('-')
                .unwrap_or(inner_raw)
                .trim()
                .to_string();
            let tag_end = after_open + close_rel + 2;
            let span = Span::from_offsets(source, tag_start, tag_end);
            let kind = match delim {
                "{{" => TagKind::Print(inner),
                "{%" => TagKind::Block(inner),
                "{#" => TagKind::Comment(inner),
                _ => unreachable!(),
            };
            out.push(TokenizedChunk {
                kind: ChunkKind::Tag(kind),
                span,
            });
            pos = tag_end;
        } else {
            diagnostics.push(Diagnostic::error(
                "T8-PARSE-001",
                format!("unclosed '{delim}' tag"),
                Some(Span::from_offsets(source, tag_start, source.len())),
            ));
            out.push(TokenizedChunk {
                kind: ChunkKind::Text(source[tag_start..].to_string()),
                span: Span::from_offsets(source, tag_start, source.len()),
            });
            break;
        }
    }
    out
}

fn find_next_delim(s: &str) -> Option<(usize, &'static str)> {
    let mut best: Option<(usize, &'static str)> = None;
    for d in ["{{", "{%", "{#"] {
        if let Some(i) = s.find(d) {
            if best.is_none_or(|(bi, _)| i < bi) {
                best = Some((i, d));
            }
        }
    }
    best
}

fn parse_nodes(
    chunks: &[TokenizedChunk],
    idx: &mut usize,
    dialect: Dialect,
    stop_keywords: &[&str],
    diagnostics: &mut Vec<Diagnostic>,
) -> Vec<Node> {
    let mut nodes = Vec::new();
    while *idx < chunks.len() {
        let chunk = &chunks[*idx];
        match &chunk.kind {
            ChunkKind::Text(t) => {
                nodes.push(Node::Text { value: t.clone() });
                *idx += 1;
            }
            ChunkKind::Tag(TagKind::Comment(c)) => {
                nodes.push(Node::Comment { text: c.clone() });
                *idx += 1;
            }
            ChunkKind::Tag(TagKind::Print(expr_str)) => {
                match parse_expr(expr_str) {
                    Ok(expr) => nodes.push(Node::Print {
                        expr,
                        span: chunk.span,
                    }),
                    Err(e) => {
                        diagnostics.push(Diagnostic::warning(
                            "T8-PARSE-EXPR",
                            format!("non-portable or invalid expression '{expr_str}': {e}"),
                            Some(chunk.span),
                        ));
                        nodes.push(Node::Opaque {
                            dialect,
                            raw: format!("{{{{ {expr_str} }}}}"),
                            reason: e,
                            span: chunk.span,
                        });
                    }
                }
                *idx += 1;
            }
            ChunkKind::Tag(TagKind::Block(body)) => {
                let kw = body.split_whitespace().next().unwrap_or("");
                if stop_keywords.contains(&kw) {
                    return nodes;
                }
                match kw {
                    "if" => {
                        let start_span = chunk.span;
                        let cond_str = body.strip_prefix("if").unwrap_or("").trim();
                        let cond = match parse_expr(cond_str) {
                            Ok(e) => e,
                            Err(e) => {
                                diagnostics.push(Diagnostic::error(
                                    "T8-PARSE-IF",
                                    format!("invalid if condition '{cond_str}': {e}"),
                                    Some(start_span),
                                ));
                                Expr::Literal {
                                    value: Literal::Bool(false),
                                }
                            }
                        };
                        *idx += 1;
                        let mut branches = Vec::new();
                        let first_body = parse_nodes(
                            chunks,
                            idx,
                            dialect,
                            &["elif", "elsif", "else", "endif"],
                            diagnostics,
                        );
                        branches.push((cond, first_body));
                        let mut else_body = None;

                        while *idx < chunks.len() {
                            let next_kw = match &chunks[*idx].kind {
                                ChunkKind::Tag(TagKind::Block(b)) => {
                                    b.split_whitespace().next().unwrap_or("")
                                }
                                _ => "",
                            };
                            match next_kw {
                                "elif" | "elsif" => {
                                    let b = match &chunks[*idx].kind {
                                        ChunkKind::Tag(TagKind::Block(b)) => b.as_str(),
                                        _ => "",
                                    };
                                    let c_str = b
                                        .strip_prefix(next_kw)
                                        .unwrap_or("")
                                        .trim();
                                    let c = parse_expr(c_str).unwrap_or(Expr::Literal {
                                        value: Literal::Bool(false),
                                    });
                                    *idx += 1;
                                    let br_body = parse_nodes(
                                        chunks,
                                        idx,
                                        dialect,
                                        &["elif", "elsif", "else", "endif"],
                                        diagnostics,
                                    );
                                    branches.push((c, br_body));
                                }
                                "else" => {
                                    *idx += 1;
                                    let eb =
                                        parse_nodes(chunks, idx, dialect, &["endif"], diagnostics);
                                    else_body = Some(eb);
                                }
                                "endif" => {
                                    *idx += 1;
                                    break;
                                }
                                _ => break,
                            }
                        }
                        nodes.push(Node::If {
                            branches,
                            else_body,
                            span: start_span,
                        });
                    }
                    "for" => {
                        let start_span = chunk.span;
                        let rest = body.strip_prefix("for").unwrap_or("").trim();
                        if let Some((var_part, iter_part)) = rest.split_once(" in ") {
                            let item = var_part.trim().to_string();
                            let iter = parse_expr(iter_part.trim()).unwrap_or_else(|e| {
                                diagnostics.push(Diagnostic::error(
                                    "T8-PARSE-FOR",
                                    format!("invalid for iterable '{}': {e}", iter_part.trim()),
                                    Some(start_span),
                                ));
                                Expr::Path {
                                    root: iter_part.trim().to_string(),
                                    segments: vec![],
                                }
                            });
                            *idx += 1;
                            let loop_body = parse_nodes(
                                chunks,
                                idx,
                                dialect,
                                &["else", "endfor"],
                                diagnostics,
                            );
                            let mut empty_body = None;
                            if *idx < chunks.len() {
                                if let ChunkKind::Tag(TagKind::Block(b)) = &chunks[*idx].kind {
                                    if b.split_whitespace().next() == Some("else") {
                                        *idx += 1;
                                        empty_body = Some(parse_nodes(
                                            chunks,
                                            idx,
                                            dialect,
                                            &["endfor"],
                                            diagnostics,
                                        ));
                                    }
                                }
                            }
                            if *idx < chunks.len() {
                                if let ChunkKind::Tag(TagKind::Block(b)) = &chunks[*idx].kind {
                                    if b.split_whitespace().next() == Some("endfor") {
                                        *idx += 1;
                                    }
                                }
                            } else {
                                diagnostics.push(Diagnostic::error(
                                    "T8-PARSE-FOR-UNCLOSED",
                                    "unclosed {% for %} block (missing {% endfor %})",
                                    Some(start_span),
                                ));
                            }
                            nodes.push(Node::For {
                                item,
                                index: None,
                                iter,
                                body: loop_body,
                                empty_body,
                                span: start_span,
                            });
                        } else {
                            diagnostics.push(Diagnostic::error(
                                "T8-PARSE-FOR",
                                format!("malformed for tag: '{body}'"),
                                Some(start_span),
                            ));
                            *idx += 1;
                        }
                    }
                    "set" | "assign" => {
                        let start_span = chunk.span;
                        let rest = body.strip_prefix(kw).unwrap_or("").trim();
                        if let Some((name, val_str)) = rest.split_once('=') {
                            let name = name.trim().to_string();
                            match parse_expr(val_str.trim()) {
                                Ok(expr) => nodes.push(Node::Let {
                                    name,
                                    expr,
                                    span: start_span,
                                }),
                                Err(e) => {
                                    diagnostics.push(Diagnostic::warning(
                                        "T8-PARSE-LET",
                                        format!("non-portable assignment '{body}': {e}"),
                                        Some(start_span),
                                    ));
                                    nodes.push(Node::Opaque {
                                        dialect,
                                        raw: format!("{{% {body} %}}"),
                                        reason: e,
                                        span: start_span,
                                    });
                                }
                            }
                        } else {
                            nodes.push(Node::Opaque {
                                dialect,
                                raw: format!("{{% {body} %}}"),
                                reason: "unsupported block assignment".into(),
                                span: start_span,
                            });
                        }
                        *idx += 1;
                    }
                    "raw" => {
                        *idx += 1;
                        let mut raw_buf = String::new();
                        while *idx < chunks.len() {
                            if let ChunkKind::Tag(TagKind::Block(b)) = &chunks[*idx].kind {
                                if b.trim() == "endraw" {
                                    *idx += 1;
                                    break;
                                }
                            }
                            match &chunks[*idx].kind {
                                ChunkKind::Text(t) => raw_buf.push_str(t),
                                ChunkKind::Tag(TagKind::Print(p)) => {
                                    raw_buf.push_str(&format!("{{{{ {p} }}}}"))
                                }
                                ChunkKind::Tag(TagKind::Block(b)) => {
                                    raw_buf.push_str(&format!("{{% {b} %}}"))
                                }
                                ChunkKind::Tag(TagKind::Comment(c)) => {
                                    raw_buf.push_str(&format!("{{# {c} #}}"))
                                }
                            }
                            *idx += 1;
                        }
                        nodes.push(Node::Raw { value: raw_buf });
                    }
                    "comment" => {
                        *idx += 1;
                        let mut c_buf = String::new();
                        while *idx < chunks.len() {
                            if let ChunkKind::Tag(TagKind::Block(b)) = &chunks[*idx].kind {
                                if b.trim() == "endcomment" {
                                    *idx += 1;
                                    break;
                                }
                            }
                            if let ChunkKind::Text(t) = &chunks[*idx].kind {
                                c_buf.push_str(t);
                            }
                            *idx += 1;
                        }
                        nodes.push(Node::Comment {
                            text: c_buf.trim().to_string(),
                        });
                    }
                    _ => {
                        diagnostics.push(Diagnostic::warning(
                            "T8-PORT-001",
                            format!("engine-specific tag '{{% {body} %}}' preserved as opaque"),
                            Some(chunk.span),
                        ));
                        nodes.push(Node::Opaque {
                            dialect,
                            raw: format!("{{% {body} %}}"),
                            reason: format!("engine-specific tag '{kw}'"),
                            span: chunk.span,
                        });
                        *idx += 1;
                    }
                }
            }
        }
    }
    nodes
}

pub fn emit(ir: &TemplateIr, target: Dialect) -> (String, Vec<Diagnostic>) {
    let mut out = String::new();
    let mut diags = Vec::new();
    emit_nodes(&ir.nodes, target, &mut out, &mut diags);
    (out, diags)
}

fn emit_nodes(nodes: &[Node], target: Dialect, out: &mut String, diags: &mut Vec<Diagnostic>) {
    let is_liquid = target == Dialect::Liquid;
    for node in nodes {
        match node {
            Node::Text { value } => out.push_str(value),
            Node::Print { expr, .. } => {
                out.push_str("{{ ");
                out.push_str(&emit_expr(expr, is_liquid));
                out.push_str(" }}");
            }
            Node::If {
                branches,
                else_body,
                ..
            } => {
                for (i, (cond, body)) in branches.iter().enumerate() {
                    let kw = if i == 0 {
                        "if"
                    } else if is_liquid {
                        "elsif"
                    } else {
                        "elif"
                    };
                    out.push_str(&format!("{{% {kw} {} %}}", emit_expr(cond, is_liquid)));
                    emit_nodes(body, target, out, diags);
                }
                if let Some(eb) = else_body {
                    out.push_str("{% else %}");
                    emit_nodes(eb, target, out, diags);
                }
                out.push_str("{% endif %}");
            }
            Node::For {
                item,
                iter,
                body,
                empty_body,
                ..
            } => {
                out.push_str(&format!(
                    "{{% for {item} in {} %}}",
                    emit_expr(iter, is_liquid)
                ));
                emit_nodes(body, target, out, diags);
                if let Some(eb) = empty_body {
                    out.push_str("{% else %}");
                    emit_nodes(eb, target, out, diags);
                }
                out.push_str("{% endfor %}");
            }
            Node::Let { name, expr, .. } => {
                let kw = if is_liquid { "assign" } else { "set" };
                out.push_str(&format!(
                    "{{% {kw} {name} = {} %}}",
                    emit_expr(expr, is_liquid)
                ));
            }
            Node::Comment { text } => {
                if is_liquid {
                    out.push_str(&format!("{{% comment %}}{text}{{% endcomment %}}"));
                } else {
                    out.push_str(&format!("{{# {text} #}}"));
                }
            }
            Node::Raw { value } => {
                out.push_str("{% raw %}");
                out.push_str(value);
                out.push_str("{% endraw %}");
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

pub fn emit_expr(expr: &Expr, is_liquid: bool) -> String {
    match expr {
        Expr::Literal { value } => match value {
            Literal::Null => if is_liquid { "nil" } else { "none" }.to_string(),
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
                        s.push('[');
                        s.push_str(&i.to_string());
                        s.push(']');
                    }
                }
            }
            s
        }
        Expr::Unary { op, operand } => match op {
            UnaryOp::Not => format!("not {}", emit_expr(operand, is_liquid)),
            UnaryOp::Neg => format!("-{}", emit_expr(operand, is_liquid)),
        },
        Expr::Binary { left, op, right } => {
            format!(
                "{} {} {}",
                emit_expr(left, is_liquid),
                op.as_jinja(),
                emit_expr(right, is_liquid)
            )
        }
        Expr::Filter { input, filter } => {
            let base = emit_expr(input, is_liquid);
            if filter.args.is_empty() {
                format!("{base} | {}", filter.name)
            } else {
                let args = filter
                    .args
                    .iter()
                    .map(|a| emit_expr(a, is_liquid))
                    .collect::<Vec<_>>()
                    .join(", ");
                if is_liquid {
                    format!("{base} | {}: {args}", filter.name)
                } else {
                    format!("{base} | {}({args})", filter.name)
                }
            }
        }
        Expr::Member { target, field } => {
            format!("({}).{field}", emit_expr(target, is_liquid))
        }
        Expr::Index { target, index } => {
            format!(
                "{}[{}]",
                emit_expr(target, is_liquid),
                emit_expr(index, is_liquid)
            )
        }
        Expr::Object { .. }
        | Expr::Array { .. }
        | Expr::ForComp { .. }
        | Expr::IfExpr { .. }
        | Expr::Block { .. } => "data | json_pretty".to_string(),
    }
}
