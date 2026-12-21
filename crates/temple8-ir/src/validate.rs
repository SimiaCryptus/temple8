use crate::ast::{ArrayItem, Expr, Node, ObjectEntry, PathSegment, TemplateIr};
use crate::filters::find_filter;
use std::collections::HashMap;
use temple8_core::{Diagnostic, Span};
use temple8_schema::{SchemaNode, SchemaReport, SchemaType};

/// Statically validate a parsed `TemplateIr` against the inferred `SchemaReport`.
pub fn validate_template_against_schema(ir: &TemplateIr, schema: &SchemaReport) -> Vec<Diagnostic> {
    let mut diags = ir.diagnostics.clone();
    let mut scopes: Vec<HashMap<String, SchemaNode>> = Vec::new();
    let mut root_scope = HashMap::new();
    for (k, v) in &schema.root.properties {
        root_scope.insert(k.clone(), v.clone());
    }
    scopes.push(root_scope);

    let warn_nullable = !ir.source_dialect.is_data_dsl();
    validate_nodes(&ir.nodes, &mut scopes, &mut diags, warn_nullable);
    diags
}

fn validate_nodes(
    nodes: &[Node],
    scopes: &mut Vec<HashMap<String, SchemaNode>>,
    diags: &mut Vec<Diagnostic>,
    warn_nullable: bool,
) {
    for node in nodes {
        match node {
            Node::Print { expr, span } => {
                if let Some(resolved) = check_expr(expr, scopes, *span, diags) {
                    if warn_nullable && resolved.is_nullable() && !expr_handles_null(expr) {
                        diags.push(
                            Diagnostic::warning(
                                "T8-SCHEMA-NULLABLE",
                                "expression may evaluate to null; consider adding a `default(...)` filter or `if` guard",
                                Some(*span),
                            )
                            .with_suggestion("append `| default(\"N/A\")`"),
                        );
                    }
                }
            }
            Node::If {
                branches,
                else_body,
                span,
            } => {
                for (cond, body) in branches {
                    let _ = check_expr(cond, scopes, *span, diags);
                    validate_nodes(body, scopes, diags, warn_nullable);
                }
                if let Some(eb) = else_body {
                    validate_nodes(eb, scopes, diags, warn_nullable);
                }
            }
            Node::For {
                item,
                iter,
                body,
                empty_body,
                span,
                ..
            } => {
                let iter_schema = check_expr(iter, scopes, *span, diags);
                let mut loop_scope = HashMap::new();
                if let Some(s) = iter_schema {
                    if !s.is_array() && !s.is_object() {
                        diags.push(Diagnostic::error(
                            "T8-SCHEMA-NOT-ITERABLE",
                            format!(
                                "cannot iterate over non-collection value (inferred types: {:?})",
                                s.types
                            ),
                            Some(*span),
                        ));
                    } else if let Some(item_node) = s.items {
                        loop_scope.insert(item.clone(), *item_node);
                    } else {
                        loop_scope.insert(item.clone(), SchemaNode::default());
                    }
                } else {
                    loop_scope.insert(item.clone(), SchemaNode::default());
                }
                // Also bind `loop` helper metadata for Jinja/Liquid
                loop_scope.insert("loop".to_string(), SchemaNode::default());
                loop_scope.insert("forloop".to_string(), SchemaNode::default());
                scopes.push(loop_scope);
                validate_nodes(body, scopes, diags, warn_nullable);
                scopes.pop();

                if let Some(eb) = empty_body {
                    validate_nodes(eb, scopes, diags, warn_nullable);
                }
            }
            Node::Let { name, expr, span } => {
                let val_schema = check_expr(expr, scopes, *span, diags).unwrap_or_default();
                if let Some(top) = scopes.last_mut() {
                    top.insert(name.clone(), val_schema);
                }
            }
            Node::Text { .. } | Node::Comment { .. } | Node::Raw { .. } | Node::Opaque { .. } => {}
        }
    }
}

fn check_expr(
    expr: &Expr,
    scopes: &mut Vec<HashMap<String, SchemaNode>>,
    span: Span,
    diags: &mut Vec<Diagnostic>,
) -> Option<SchemaNode> {
    match expr {
        Expr::Literal { .. } => None,
        Expr::Unary { operand, .. } => check_expr(operand, scopes, span, diags),
        Expr::Binary { left, right, .. } => {
            let _ = check_expr(left, scopes, span, diags);
            let _ = check_expr(right, scopes, span, diags);
            None
        }
        Expr::Member { target, field } => {
            let base = check_expr(target, scopes, span, diags)?;
            if base.properties.is_empty() {
                return None;
            }
            if let Some(next) = base.property(field) {
                Some(next.clone())
            } else {
                let names = base.property_names();
                let mut d = Diagnostic::error(
                    "T8-SCHEMA-UNDEF-FIELD",
                    format!("unknown field '{field}'"),
                    Some(span),
                );
                if let Some(best) = nearest_match(field, &names) {
                    d = d.with_suggestion(format!("did you mean `{best}`?"));
                }
                diags.push(d);
                None
            }
        }
        Expr::Index { target, index } => {
            let base = check_expr(target, scopes, span, diags);
            let _ = check_expr(index, scopes, span, diags);
            base.and_then(|b| b.items.map(|i| *i))
        }
        Expr::Object { entries } => {
            let mut props = Vec::new();
            for entry in entries {
                match entry {
                    ObjectEntry::Field {
                        key,
                        value,
                        span: sp,
                    } => {
                        let s = check_expr(value, scopes, *sp, diags).unwrap_or_default();
                        props.push((key.clone(), s));
                    }
                    ObjectEntry::DynamicField {
                        key,
                        value,
                        span: sp,
                    } => {
                        let _ = check_expr(key, scopes, *sp, diags);
                        let _ = check_expr(value, scopes, *sp, diags);
                    }
                    ObjectEntry::Spread { expr, span: sp } => {
                        if let Some(s) = check_expr(expr, scopes, *sp, diags) {
                            for (k, v) in s.properties {
                                props.push((k, v));
                            }
                        }
                    }
                }
            }
            Some(SchemaNode {
                types: vec![SchemaType::Object],
                properties: props,
                ..Default::default()
            })
        }
        Expr::Array { items } => {
            let mut item_schema = None;
            for item in items {
                match item {
                    ArrayItem::Expr { expr } => {
                        let s = check_expr(expr, scopes, span, diags);
                        if item_schema.is_none() {
                            item_schema = s;
                        }
                    }
                    ArrayItem::Spread { expr, span: sp } => {
                        let s = check_expr(expr, scopes, *sp, diags);
                        if item_schema.is_none() {
                            item_schema = s.and_then(|n| n.items.map(|i| *i));
                        }
                    }
                }
            }
            Some(SchemaNode {
                types: vec![SchemaType::Array],
                items: item_schema.map(Box::new),
                ..Default::default()
            })
        }
        Expr::ForComp {
            item,
            index,
            iter,
            filter,
            body,
            span: sp,
        } => {
            let iter_schema = check_expr(iter, scopes, *sp, diags);
            let mut loop_scope = HashMap::new();
            if let Some(s) = iter_schema {
                if !s.types.is_empty() && !s.is_array() && !s.is_object() {
                    diags.push(Diagnostic::error(
                        "T8-SCHEMA-NOT-ITERABLE",
                        format!(
                            "cannot iterate over non-collection value (inferred types: {:?})",
                            s.types
                        ),
                        Some(*sp),
                    ));
                } else if let Some(item_node) = s.items {
                    loop_scope.insert(item.clone(), *item_node);
                } else {
                    loop_scope.insert(item.clone(), SchemaNode::default());
                }
            } else {
                loop_scope.insert(item.clone(), SchemaNode::default());
            }
            if let Some(idx_name) = index {
                loop_scope.insert(
                    idx_name.clone(),
                    SchemaNode {
                        types: vec![SchemaType::Integer],
                        ..Default::default()
                    },
                );
            }
            scopes.push(loop_scope);
            if let Some(f) = filter {
                let _ = check_expr(f, scopes, *sp, diags);
            }
            let body_schema = check_expr(body, scopes, *sp, diags);
            scopes.pop();
            Some(SchemaNode {
                types: vec![SchemaType::Array],
                items: body_schema.map(Box::new),
                ..Default::default()
            })
        }
        Expr::IfExpr {
            cond,
            then_branch,
            else_branch,
            span: sp,
        } => {
            let _ = check_expr(cond, scopes, *sp, diags);
            let t = check_expr(then_branch, scopes, *sp, diags);
            let e = check_expr(else_branch, scopes, *sp, diags);
            t.or(e)
        }
        Expr::Block { lets, body } => {
            scopes.push(HashMap::new());
            for lb in lets {
                let s = check_expr(&lb.expr, scopes, lb.span, diags).unwrap_or_default();
                if let Some(top) = scopes.last_mut() {
                    top.insert(lb.name.clone(), s);
                }
            }
            let res = check_expr(body, scopes, span, diags);
            scopes.pop();
            res
        }
        Expr::Filter { input, filter } => {
            let inner = check_expr(input, scopes, span, diags);
            for arg in &filter.args {
                let _ = check_expr(arg, scopes, span, diags);
            }
            if let Some(spec) = find_filter(&filter.name) {
                if let Some(ref node) = inner {
                    if spec.expects_numeric && !node.types.is_empty() && !node.is_numeric() {
                        diags.push(Diagnostic::warning(
                            "T8-SCHEMA-FILTER-TYPE",
                            format!(
                                "filter '{}' expects a numeric input, but inferred type is {:?}",
                                filter.name, node.types
                            ),
                            Some(span),
                        ));
                    }
                    if spec.expects_collection && !node.types.is_empty() && !node.is_array() {
                        diags.push(Diagnostic::warning(
                            "T8-SCHEMA-FILTER-TYPE",
                            format!(
                                "filter '{}' expects an array input, but inferred type is {:?}",
                                filter.name, node.types
                            ),
                            Some(span),
                        ));
                    }
                }
            } else {
                diags.push(Diagnostic::warning(
                    "T8-FILTER-UNKNOWN",
                    format!(
                        "filter '{}' is not in the Temple8 portable filter stdlib",
                        filter.name
                    ),
                    Some(span),
                ));
            }
            // Preserve array item schema through array-preserving filters so downstream `for` loops
            // still get field autocomplete & static validation!
            match filter.name.as_str() {
                "where" | "sort_by" | "reverse" | "take" | "skip" | "unique" => inner,
                _ => None,
            }
        }
        Expr::Path { root, segments } => {
            if root == "this" || root == "loop" || root == "forloop" {
                return None;
            }
            let Some(mut cur) = lookup_scope(scopes, root).cloned() else {
                let candidates: Vec<&str> = scopes
                    .iter()
                    .rev()
                    .flat_map(|s| s.keys().map(String::as_str))
                    .collect();
                let mut d = Diagnostic::error(
                    "T8-SCHEMA-UNDEF-ROOT",
                    format!("unknown variable '{root}'"),
                    Some(span),
                );
                if let Some(best) = nearest_match(root, &candidates) {
                    d = d.with_suggestion(format!("did you mean `{best}`?"));
                }
                diags.push(d);
                return None;
            };

            for seg in segments {
                match seg {
                    PathSegment::Field(field) => {
                        if cur.properties.is_empty() {
                            // Dynamic or untyped object; stop descending without false positives
                            return None;
                        }
                        if let Some(next) = cur.property(field) {
                            cur = next.clone();
                        } else {
                            let names = cur.property_names();
                            let mut d = Diagnostic::error(
                                "T8-SCHEMA-UNDEF-FIELD",
                                format!("unknown field '{field}' on '{root}'"),
                                Some(span),
                            );
                            if let Some(best) = nearest_match(field, &names) {
                                d = d.with_suggestion(format!("did you mean `{best}`?"));
                            }
                            diags.push(d);
                            return None;
                        }
                    }
                    PathSegment::Index(_) => {
                        if let Some(items) = cur.items {
                            cur = *items;
                        } else {
                            return None;
                        }
                    }
                }
            }
            Some(cur)
        }
    }
}

fn expr_handles_null(expr: &Expr) -> bool {
    match expr {
        Expr::Filter { filter, input } => {
            find_filter(&filter.name).is_some_and(|f| f.handles_null) || expr_handles_null(input)
        }
        _ => false,
    }
}

fn lookup_scope<'a>(
    scopes: &'a [HashMap<String, SchemaNode>],
    name: &str,
) -> Option<&'a SchemaNode> {
    for scope in scopes.iter().rev() {
        if let Some(n) = scope.get(name) {
            return Some(n);
        }
    }
    None
}

fn nearest_match<'a>(needle: &str, candidates: &[&'a str]) -> Option<&'a str> {
    candidates
        .iter()
        .copied()
        .map(|c| (levenshtein(needle, c), c))
        .filter(|(dist, _)| *dist <= 3)
        .min_by_key(|(dist, _)| *dist)
        .map(|(_, c)| c)
}

fn levenshtein(a: &str, b: &str) -> usize {
    let a: Vec<char> = a.chars().collect();
    let b: Vec<char> = b.chars().collect();
    let mut prev: Vec<usize> = (0..=b.len()).collect();
    let mut cur = vec![0; b.len() + 1];
    for (i, ca) in a.iter().enumerate() {
        cur[0] = i + 1;
        for (j, cb) in b.iter().enumerate() {
            let cost = usize::from(ca != cb);
            cur[j + 1] = (prev[j + 1] + 1).min(cur[j] + 1).min(prev[j] + cost);
        }
        std::mem::swap(&mut prev, &mut cur);
    }
    prev[b.len()]
}
