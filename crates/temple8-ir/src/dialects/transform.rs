use crate::ast::{
    ArrayItem, BinaryOp, Expr, FilterCall, LetBinding, Literal, Node, ObjectEntry, PathSegment,
    TemplateIr, UnaryOp,
};
use temple8_core::{Diagnostic, Dialect, Span};

/// Parse a Temple8 Data Transformation DSL (`.t8x`) program into a `TemplateIr`.
///
/// The parsed root expression is stored as a single `Node::Print { expr, span }`.
/// Any syntax errors are attached as `Severity::Error` diagnostics with accurate source spans.
pub fn parse(source: &str) -> TemplateIr {
    let mut diagnostics = Vec::new();
    let tokens = match tokenize(source) {
        Ok(t) => t,
        Err((msg, span)) => {
            diagnostics.push(Diagnostic::error("T8-TRANSFORM-LEX", msg, Some(span)));
            return TemplateIr {
                source_dialect: Dialect::Transform,
                nodes: vec![],
                diagnostics,
            };
        }
    };

    if tokens.is_empty() {
        return TemplateIr {
            source_dialect: Dialect::Transform,
            nodes: vec![Node::Print {
                expr: Expr::Literal {
                    value: Literal::Null,
                },
                span: Span::default(),
            }],
            diagnostics,
        };
    }

    let mut parser = Parser {
        source,
        tokens,
        pos: 0,
    };

    match parser.parse_program() {
        Ok(expr) => {
            if let Some(tok) = parser.peek() {
                diagnostics.push(Diagnostic::error(
                    "T8-TRANSFORM-PARSE",
                    format!("unexpected trailing token `{}`", tok.kind.describe()),
                    Some(tok.span),
                ));
            }
            let span = Span::from_offsets(source, 0, source.len());
            TemplateIr {
                source_dialect: Dialect::Transform,
                nodes: vec![Node::Print { expr, span }],
                diagnostics,
            }
        }
        Err((msg, span)) => {
            diagnostics.push(Diagnostic::error("T8-TRANSFORM-PARSE", msg, Some(span)));
            TemplateIr {
                source_dialect: Dialect::Transform,
                nodes: vec![],
                diagnostics,
            }
        }
    }
}

/// Emit a `TemplateIr` as Transform DSL source.
///
/// If the IR originated from `Dialect::Transform`, it is pretty-printed losslessly.
/// If it originated from a text template dialect, emits a portability diagnostic and
/// a scaffold transform expression.
pub fn emit(ir: &TemplateIr) -> (String, Vec<Diagnostic>) {
    let mut diags = Vec::new();
    if ir.source_dialect == Dialect::Transform {
        if let Some(Node::Print { expr, .. }) = ir.nodes.first() {
            return (format_expr(expr, 0), diags);
        }
        return ("null".to_string(), diags);
    }

    diags.push(
        Diagnostic::warning(
            "T8-PORT-TRANSFORM",
            format!(
                "converting from text template dialect '{}' to Data Transformation DSL (t8x) is not automatic; use 'Synthesize' to generate a schema-driven transform",
                ir.source_dialect.as_str()
            ),
            None,
        )
        .with_suggestion("click 'Generate Starter' in the Agent / Synthesis drawer or author a structured `{ ... }` / `[for row in data => ...]` transform"),
    );

    let scaffold = "// Converted from text template — edit this data transformation DSL expression\n{\n  meta: _meta,\n  data: data\n}\n".to_string();
    (scaffold, diags)
}

#[derive(Debug, Clone)]
struct SpannedTok {
    kind: TokKind,
    span: Span,
}

#[derive(Debug, Clone, PartialEq)]
enum TokKind {
    Ident(String),
    Int(i64),
    Float(f64),
    Str(String),
    LBrace,
    RBrace,
    LBracket,
    RBracket,
    LParen,
    RParen,
    Dot,
    DotDotDot,
    Comma,
    Colon,
    Semicolon,
    Pipe,
    FatArrow,
    QuestionQuestion,
    Assign,
    Eq,
    Ne,
    Lt,
    Le,
    Gt,
    Ge,
    AndAnd,
    OrOr,
    Bang,
    Plus,
    Minus,
    Star,
    Slash,
    Percent,
}

impl TokKind {
    fn describe(&self) -> String {
        match self {
            TokKind::Ident(s) => s.clone(),
            TokKind::Int(n) => n.to_string(),
            TokKind::Float(f) => f.to_string(),
            TokKind::Str(s) => format!("{s:?}"),
            TokKind::LBrace => "{".into(),
            TokKind::RBrace => "}".into(),
            TokKind::LBracket => "[".into(),
            TokKind::RBracket => "]".into(),
            TokKind::LParen => "(".into(),
            TokKind::RParen => ")".into(),
            TokKind::Dot => ".".into(),
            TokKind::DotDotDot => "...".into(),
            TokKind::Comma => ",".into(),
            TokKind::Colon => ":".into(),
            TokKind::Semicolon => ";".into(),
            TokKind::Pipe => "|".into(),
            TokKind::FatArrow => "=>".into(),
            TokKind::QuestionQuestion => "??".into(),
            TokKind::Assign => "=".into(),
            TokKind::Eq => "==".into(),
            TokKind::Ne => "!=".into(),
            TokKind::Lt => "<".into(),
            TokKind::Le => "<=".into(),
            TokKind::Gt => ">".into(),
            TokKind::Ge => ">=".into(),
            TokKind::AndAnd => "&&".into(),
            TokKind::OrOr => "||".into(),
            TokKind::Bang => "!".into(),
            TokKind::Plus => "+".into(),
            TokKind::Minus => "-".into(),
            TokKind::Star => "*".into(),
            TokKind::Slash => "/".into(),
            TokKind::Percent => "%".into(),
        }
    }
}

fn tokenize(source: &str) -> Result<Vec<SpannedTok>, (String, Span)> {
    let mut out = Vec::new();
    let bytes = source.as_bytes();
    let mut i = 0;

    while i < bytes.len() {
        let rest = &source[i..];
        let ch = rest.chars().next().unwrap();

        if ch.is_whitespace() {
            i += ch.len_utf8();
            continue;
        }

        // Line comments: // ... or # ...
        if rest.starts_with("//") || ch == '#' {
            if let Some(nl) = rest.find('\n') {
                i += nl + 1;
            } else {
                break;
            }
            continue;
        }

        // Block comments: /* ... */
        if let Some(after_open) = rest.strip_prefix("/*") {
            let start = i;
            if let Some(end_rel) = after_open.find("*/") {
                i += 2 + end_rel + 2;
                continue;
            } else {
                return Err((
                    "unterminated block comment".into(),
                    Span::from_offsets(source, start, source.len()),
                ));
            }
        }

        let start = i;
        if rest.starts_with("...") {
            i += 3;
            out.push(SpannedTok {
                kind: TokKind::DotDotDot,
                span: Span::from_offsets(source, start, i),
            });
            continue;
        }
        if rest.starts_with("=>") {
            i += 2;
            out.push(SpannedTok {
                kind: TokKind::FatArrow,
                span: Span::from_offsets(source, start, i),
            });
            continue;
        }
        if rest.starts_with("??") {
            i += 2;
            out.push(SpannedTok {
                kind: TokKind::QuestionQuestion,
                span: Span::from_offsets(source, start, i),
            });
            continue;
        }
        if rest.starts_with("==") {
            i += 2;
            out.push(SpannedTok {
                kind: TokKind::Eq,
                span: Span::from_offsets(source, start, i),
            });
            continue;
        }
        if rest.starts_with("!=") {
            i += 2;
            out.push(SpannedTok {
                kind: TokKind::Ne,
                span: Span::from_offsets(source, start, i),
            });
            continue;
        }
        if rest.starts_with("<=") {
            i += 2;
            out.push(SpannedTok {
                kind: TokKind::Le,
                span: Span::from_offsets(source, start, i),
            });
            continue;
        }
        if rest.starts_with(">=") {
            i += 2;
            out.push(SpannedTok {
                kind: TokKind::Ge,
                span: Span::from_offsets(source, start, i),
            });
            continue;
        }
        if rest.starts_with("&&") {
            i += 2;
            out.push(SpannedTok {
                kind: TokKind::AndAnd,
                span: Span::from_offsets(source, start, i),
            });
            continue;
        }
        if rest.starts_with("||") {
            i += 2;
            out.push(SpannedTok {
                kind: TokKind::OrOr,
                span: Span::from_offsets(source, start, i),
            });
            continue;
        }

        let single = match ch {
            '{' => Some(TokKind::LBrace),
            '}' => Some(TokKind::RBrace),
            '[' => Some(TokKind::LBracket),
            ']' => Some(TokKind::RBracket),
            '(' => Some(TokKind::LParen),
            ')' => Some(TokKind::RParen),
            '.' => Some(TokKind::Dot),
            ',' => Some(TokKind::Comma),
            ':' => Some(TokKind::Colon),
            ';' => Some(TokKind::Semicolon),
            '|' => Some(TokKind::Pipe),
            '=' => Some(TokKind::Assign),
            '<' => Some(TokKind::Lt),
            '>' => Some(TokKind::Gt),
            '!' => Some(TokKind::Bang),
            '+' => Some(TokKind::Plus),
            '-' => Some(TokKind::Minus),
            '*' => Some(TokKind::Star),
            '/' => Some(TokKind::Slash),
            '%' => Some(TokKind::Percent),
            _ => None,
        };
        if let Some(kind) = single {
            i += 1;
            out.push(SpannedTok {
                kind,
                span: Span::from_offsets(source, start, i),
            });
            continue;
        }

        if ch == '"' || ch == '\'' {
            let quote = ch;
            i += 1;
            let mut s = String::new();
            let mut closed = false;
            while i < bytes.len() {
                let c = source[i..].chars().next().unwrap();
                i += c.len_utf8();
                if c == '\\' && i < bytes.len() {
                    let esc = source[i..].chars().next().unwrap();
                    i += esc.len_utf8();
                    match esc {
                        'n' => s.push('\n'),
                        't' => s.push('\t'),
                        'r' => s.push('\r'),
                        '\\' => s.push('\\'),
                        '"' => s.push('"'),
                        '\'' => s.push('\''),
                        other => s.push(other),
                    }
                } else if c == quote {
                    closed = true;
                    break;
                } else {
                    s.push(c);
                }
            }
            if !closed {
                return Err((
                    "unterminated string literal".into(),
                    Span::from_offsets(source, start, source.len()),
                ));
            }
            out.push(SpannedTok {
                kind: TokKind::Str(s),
                span: Span::from_offsets(source, start, i),
            });
            continue;
        }

        if ch.is_ascii_digit() {
            let mut is_float = false;
            while i < bytes.len() {
                let c2 = bytes[i] as char;
                if c2.is_ascii_digit() {
                    i += 1;
                } else if c2 == '.'
                    && !is_float
                    && i + 1 < bytes.len()
                    && (bytes[i + 1] as char).is_ascii_digit()
                {
                    is_float = true;
                    i += 1;
                } else {
                    break;
                }
            }
            let raw = &source[start..i];
            let span = Span::from_offsets(source, start, i);
            if is_float {
                let f: f64 = raw
                    .parse()
                    .map_err(|_| (format!("invalid float literal '{raw}'"), span))?;
                out.push(SpannedTok {
                    kind: TokKind::Float(f),
                    span,
                });
            } else {
                let n: i64 = raw
                    .parse()
                    .map_err(|_| (format!("invalid integer literal '{raw}'"), span))?;
                out.push(SpannedTok {
                    kind: TokKind::Int(n),
                    span,
                });
            }
            continue;
        }

        if ch.is_ascii_alphabetic() || ch == '_' {
            while i < bytes.len() {
                let c2 = bytes[i] as char;
                if c2.is_ascii_alphanumeric() || c2 == '_' {
                    i += 1;
                } else {
                    break;
                }
            }
            let ident = source[start..i].to_string();
            out.push(SpannedTok {
                kind: TokKind::Ident(ident),
                span: Span::from_offsets(source, start, i),
            });
            continue;
        }

        return Err((
            format!("unexpected character '{ch}'"),
            Span::from_offsets(source, start, start + ch.len_utf8()),
        ));
    }

    Ok(out)
}

struct Parser<'a> {
    source: &'a str,
    tokens: Vec<SpannedTok>,
    pos: usize,
}

impl<'a> Parser<'a> {
    fn peek(&self) -> Option<&SpannedTok> {
        self.tokens.get(self.pos)
    }

    fn peek_kind(&self) -> Option<&TokKind> {
        self.tokens.get(self.pos).map(|t| &t.kind)
    }

    fn next(&mut self) -> Option<SpannedTok> {
        if self.pos < self.tokens.len() {
            let t = self.tokens[self.pos].clone();
            self.pos += 1;
            Some(t)
        } else {
            None
        }
    }

    fn eof_span(&self) -> Span {
        self.tokens
            .last()
            .map(|t| t.span)
            .unwrap_or_else(|| Span::from_offsets(self.source, 0, self.source.len()))
    }

    fn is_keyword(&self, kw: &str) -> bool {
        matches!(self.peek_kind(), Some(TokKind::Ident(s)) if s == kw)
    }

    fn expect_keyword(&mut self, kw: &str) -> Result<Span, (String, Span)> {
        match self.next() {
            Some(tok) if matches!(&tok.kind, TokKind::Ident(s) if s == kw) => Ok(tok.span),
            Some(tok) => Err((
                format!("expected keyword `{kw}`, found `{}`", tok.kind.describe()),
                tok.span,
            )),
            None => Err((
                format!("expected keyword `{kw}`, found end of input"),
                self.eof_span(),
            )),
        }
    }

    fn expect_kind(&mut self, expected: TokKind, label: &str) -> Result<Span, (String, Span)> {
        match self.next() {
            Some(tok) if tok.kind == expected => Ok(tok.span),
            Some(tok) => Err((
                format!("expected {label}, found `{}`", tok.kind.describe()),
                tok.span,
            )),
            None => Err((
                format!("expected {label}, found end of input"),
                self.eof_span(),
            )),
        }
    }

    fn parse_program(&mut self) -> Result<Expr, (String, Span)> {
        self.parse_expr()
    }

    fn parse_expr(&mut self) -> Result<Expr, (String, Span)> {
        if self.is_keyword("let") {
            let mut lets = Vec::new();
            while self.is_keyword("let") {
                let let_span = self.next().unwrap().span;
                let name = match self.next() {
                    Some(SpannedTok {
                        kind: TokKind::Ident(s),
                        ..
                    }) => s,
                    Some(tok) => {
                        return Err((
                            format!(
                                "expected variable name after `let`, found `{}`",
                                tok.kind.describe()
                            ),
                            tok.span,
                        ))
                    }
                    None => {
                        return Err(("expected variable name after `let`".into(), self.eof_span()))
                    }
                };
                self.expect_kind(TokKind::Assign, "'='")?;
                let expr = self.parse_expr()?;
                self.expect_kind(TokKind::Semicolon, "';' after let binding")?;
                lets.push(LetBinding {
                    name,
                    expr,
                    span: let_span,
                });
            }
            let body = self.parse_expr()?;
            return Ok(Expr::Block {
                lets,
                body: Box::new(body),
            });
        }

        if self.is_keyword("if") {
            return self.parse_if_expr();
        }

        self.parse_coalesce()
    }

    fn parse_if_expr(&mut self) -> Result<Expr, (String, Span)> {
        let start_span = self.expect_keyword("if")?;
        let cond = self.parse_coalesce()?;
        self.expect_keyword("then")?;
        let then_branch = self.parse_expr()?;
        self.expect_keyword("else")?;
        let else_branch = self.parse_expr()?;
        Ok(Expr::IfExpr {
            cond: Box::new(cond),
            then_branch: Box::new(then_branch),
            else_branch: Box::new(else_branch),
            span: start_span,
        })
    }

    fn parse_pipe(&mut self) -> Result<Expr, (String, Span)> {
        let mut expr = self.parse_postfix()?;
        while matches!(self.peek_kind(), Some(TokKind::Pipe)) {
            self.next();
            let name = match self.next() {
                Some(SpannedTok {
                    kind: TokKind::Ident(s),
                    ..
                }) => s,
                Some(tok) => {
                    return Err((
                        format!(
                            "expected filter name after '|', found `{}`",
                            tok.kind.describe()
                        ),
                        tok.span,
                    ))
                }
                None => return Err(("expected filter name after '|'".into(), self.eof_span())),
            };
            let mut args = Vec::new();
            if matches!(self.peek_kind(), Some(TokKind::LParen)) {
                self.next();
                if !matches!(self.peek_kind(), Some(TokKind::RParen)) {
                    loop {
                        args.push(self.parse_expr()?);
                        if matches!(self.peek_kind(), Some(TokKind::Comma)) {
                            self.next();
                            if matches!(self.peek_kind(), Some(TokKind::RParen)) {
                                break;
                            }
                        } else {
                            break;
                        }
                    }
                }
                self.expect_kind(TokKind::RParen, "')'")?;
            }
            expr = Expr::Filter {
                input: Box::new(expr),
                filter: FilterCall { name, args },
            };
        }
        Ok(expr)
    }

    fn parse_coalesce(&mut self) -> Result<Expr, (String, Span)> {
        let mut left = self.parse_or()?;
        while matches!(self.peek_kind(), Some(TokKind::QuestionQuestion)) {
            self.next();
            let right = self.parse_or()?;
            left = Expr::Binary {
                left: Box::new(left),
                op: BinaryOp::Coalesce,
                right: Box::new(right),
            };
        }
        Ok(left)
    }

    fn parse_or(&mut self) -> Result<Expr, (String, Span)> {
        let mut left = self.parse_and()?;
        while matches!(self.peek_kind(), Some(TokKind::OrOr)) || self.is_keyword("or") {
            self.next();
            let right = self.parse_and()?;
            left = Expr::Binary {
                left: Box::new(left),
                op: BinaryOp::Or,
                right: Box::new(right),
            };
        }
        Ok(left)
    }

    fn parse_and(&mut self) -> Result<Expr, (String, Span)> {
        let mut left = self.parse_cmp()?;
        while matches!(self.peek_kind(), Some(TokKind::AndAnd)) || self.is_keyword("and") {
            self.next();
            let right = self.parse_cmp()?;
            left = Expr::Binary {
                left: Box::new(left),
                op: BinaryOp::And,
                right: Box::new(right),
            };
        }
        Ok(left)
    }

    fn parse_cmp(&mut self) -> Result<Expr, (String, Span)> {
        let mut left = self.parse_add()?;
        loop {
            let op = match self.peek_kind() {
                Some(TokKind::Eq) => BinaryOp::Eq,
                Some(TokKind::Ne) => BinaryOp::Ne,
                Some(TokKind::Lt) => BinaryOp::Lt,
                Some(TokKind::Le) => BinaryOp::Le,
                Some(TokKind::Gt) => BinaryOp::Gt,
                Some(TokKind::Ge) => BinaryOp::Ge,
                _ => break,
            };
            self.next();
            let right = self.parse_add()?;
            left = Expr::Binary {
                left: Box::new(left),
                op,
                right: Box::new(right),
            };
        }
        Ok(left)
    }

    fn parse_add(&mut self) -> Result<Expr, (String, Span)> {
        let mut left = self.parse_mul()?;
        loop {
            let op = match self.peek_kind() {
                Some(TokKind::Plus) => BinaryOp::Add,
                Some(TokKind::Minus) => BinaryOp::Sub,
                _ => break,
            };
            self.next();
            let right = self.parse_mul()?;
            left = Expr::Binary {
                left: Box::new(left),
                op,
                right: Box::new(right),
            };
        }
        Ok(left)
    }

    fn parse_mul(&mut self) -> Result<Expr, (String, Span)> {
        let mut left = self.parse_unary()?;
        loop {
            let op = match self.peek_kind() {
                Some(TokKind::Star) => BinaryOp::Mul,
                Some(TokKind::Slash) => BinaryOp::Div,
                Some(TokKind::Percent) => BinaryOp::Mod,
                _ => break,
            };
            self.next();
            let right = self.parse_unary()?;
            left = Expr::Binary {
                left: Box::new(left),
                op,
                right: Box::new(right),
            };
        }
        Ok(left)
    }

    fn parse_unary(&mut self) -> Result<Expr, (String, Span)> {
        if matches!(self.peek_kind(), Some(TokKind::Bang)) || self.is_keyword("not") {
            self.next();
            let operand = self.parse_unary()?;
            return Ok(Expr::Unary {
                op: UnaryOp::Not,
                operand: Box::new(operand),
            });
        }
        if matches!(self.peek_kind(), Some(TokKind::Minus)) {
            self.next();
            let operand = self.parse_unary()?;
            return Ok(Expr::Unary {
                op: UnaryOp::Neg,
                operand: Box::new(operand),
            });
        }
        self.parse_pipe()
    }

    fn parse_postfix(&mut self) -> Result<Expr, (String, Span)> {
        let mut expr = self.parse_primary()?;
        loop {
            if matches!(self.peek_kind(), Some(TokKind::Dot)) {
                self.next();
                match self.next() {
                    Some(SpannedTok {
                        kind: TokKind::Ident(field),
                        ..
                    }) => {
                        if let Expr::Path { segments, .. } = &mut expr {
                            segments.push(PathSegment::Field(field));
                        } else {
                            expr = Expr::Member {
                                target: Box::new(expr),
                                field,
                            };
                        }
                    }
                    Some(SpannedTok {
                        kind: TokKind::Int(idx),
                        ..
                    }) if idx >= 0 => {
                        if let Expr::Path { segments, .. } = &mut expr {
                            segments.push(PathSegment::Index(idx as usize));
                        } else {
                            expr = Expr::Index {
                                target: Box::new(expr),
                                index: Box::new(Expr::Literal {
                                    value: Literal::Int(idx),
                                }),
                            };
                        }
                    }
                    Some(tok) => {
                        return Err((
                            format!(
                                "expected field name after '.', found `{}`",
                                tok.kind.describe()
                            ),
                            tok.span,
                        ))
                    }
                    None => return Err(("expected field name after '.'".into(), self.eof_span())),
                }
            } else if matches!(self.peek_kind(), Some(TokKind::LBracket)) {
                self.next();
                let idx_expr = self.parse_expr()?;
                self.expect_kind(TokKind::RBracket, "']'")?;
                match (&mut expr, &idx_expr) {
                    (
                        Expr::Path { segments, .. },
                        Expr::Literal {
                            value: Literal::Int(i),
                        },
                    ) if *i >= 0 => {
                        segments.push(PathSegment::Index(*i as usize));
                    }
                    (
                        Expr::Path { segments, .. },
                        Expr::Literal {
                            value: Literal::String(k),
                        },
                    ) => {
                        segments.push(PathSegment::Field(k.clone()));
                    }
                    _ => {
                        expr = Expr::Index {
                            target: Box::new(expr),
                            index: Box::new(idx_expr),
                        };
                    }
                }
            } else {
                break;
            }
        }
        Ok(expr)
    }

    fn parse_primary(&mut self) -> Result<Expr, (String, Span)> {
        let tok = match self.peek() {
            Some(t) => t.clone(),
            None => return Err(("unexpected end of input".into(), self.eof_span())),
        };

        match tok.kind {
            TokKind::Int(n) => {
                self.next();
                Ok(Expr::Literal {
                    value: Literal::Int(n),
                })
            }
            TokKind::Float(f) => {
                self.next();
                Ok(Expr::Literal {
                    value: Literal::Float(f),
                })
            }
            TokKind::Str(s) => {
                self.next();
                Ok(Expr::Literal {
                    value: Literal::String(s),
                })
            }
            TokKind::LParen => {
                self.next();
                let inner = self.parse_expr()?;
                self.expect_kind(TokKind::RParen, "')'")?;
                Ok(inner)
            }
            TokKind::LBrace => self.parse_object(),
            TokKind::LBracket => self.parse_array_or_comp(),
            TokKind::Ident(ident) => {
                self.next();
                match ident.as_str() {
                    "true" => Ok(Expr::Literal {
                        value: Literal::Bool(true),
                    }),
                    "false" => Ok(Expr::Literal {
                        value: Literal::Bool(false),
                    }),
                    "null" => Ok(Expr::Literal {
                        value: Literal::Null,
                    }),
                    _ => Ok(Expr::Path {
                        root: ident,
                        segments: Vec::new(),
                    }),
                }
            }
            _ => Err((
                format!("unexpected token `{}`", tok.kind.describe()),
                tok.span,
            )),
        }
    }

    fn parse_object(&mut self) -> Result<Expr, (String, Span)> {
        self.expect_kind(TokKind::LBrace, "'{'")?;
        let mut entries = Vec::new();
        while !matches!(self.peek_kind(), Some(TokKind::RBrace)) {
            if matches!(self.peek_kind(), Some(TokKind::DotDotDot)) {
                let sp = self.next().unwrap().span;
                let expr = self.parse_expr()?;
                entries.push(ObjectEntry::Spread { expr, span: sp });
            } else if matches!(self.peek_kind(), Some(TokKind::LBracket)) {
                let sp = self.next().unwrap().span;
                let key_expr = self.parse_expr()?;
                self.expect_kind(TokKind::RBracket, "']'")?;
                self.expect_kind(TokKind::Colon, "':'")?;
                let val_expr = self.parse_expr()?;
                entries.push(ObjectEntry::DynamicField {
                    key: key_expr,
                    value: val_expr,
                    span: sp,
                });
            } else {
                let key_tok = self
                    .next()
                    .ok_or_else(|| ("expected object key or '}'".to_string(), self.eof_span()))?;
                let (key, key_is_ident) = match key_tok.kind {
                    TokKind::Ident(s) => (s, true),
                    TokKind::Str(s) => (s, false),
                    other => {
                        return Err((
                            format!("expected object key, found `{}`", other.describe()),
                            key_tok.span,
                        ))
                    }
                };
                if matches!(self.peek_kind(), Some(TokKind::Colon)) {
                    self.next();
                    let val = self.parse_expr()?;
                    entries.push(ObjectEntry::Field {
                        key,
                        value: val,
                        span: key_tok.span,
                    });
                } else if key_is_ident {
                    // Shorthand `{ rep }` => `{ rep: rep }`
                    entries.push(ObjectEntry::Field {
                        key: key.clone(),
                        value: Expr::Path {
                            root: key,
                            segments: vec![],
                        },
                        span: key_tok.span,
                    });
                } else {
                    return Err(("expected ':' after quoted object key".into(), key_tok.span));
                }
            }

            if matches!(self.peek_kind(), Some(TokKind::Comma)) {
                self.next();
            } else {
                break;
            }
        }
        self.expect_kind(TokKind::RBrace, "'}'")?;
        Ok(Expr::Object { entries })
    }

    fn parse_array_or_comp(&mut self) -> Result<Expr, (String, Span)> {
        let open_span = self.expect_kind(TokKind::LBracket, "'['")?;

        // List comprehension: `[for item (, index)? in iter (if cond)? => body]`
        if self.is_keyword("for") {
            self.next();
            let item = match self.next() {
                Some(SpannedTok {
                    kind: TokKind::Ident(s),
                    ..
                }) => s,
                Some(tok) => {
                    return Err((
                        format!(
                            "expected loop variable after `for`, found `{}`",
                            tok.kind.describe()
                        ),
                        tok.span,
                    ))
                }
                None => return Err(("expected loop variable after `for`".into(), self.eof_span())),
            };
            let index = if matches!(self.peek_kind(), Some(TokKind::Comma)) {
                self.next();
                match self.next() {
                    Some(SpannedTok {
                        kind: TokKind::Ident(s),
                        ..
                    }) => Some(s),
                    Some(tok) => {
                        return Err((
                            format!(
                                "expected index variable name after ',', found `{}`",
                                tok.kind.describe()
                            ),
                            tok.span,
                        ))
                    }
                    None => {
                        return Err((
                            "expected index variable name after ','".into(),
                            self.eof_span(),
                        ))
                    }
                }
            } else {
                None
            };
            self.expect_keyword("in")?;
            let iter = self.parse_coalesce()?;
            let filter = if self.is_keyword("if") {
                self.next();
                Some(Box::new(self.parse_coalesce()?))
            } else {
                None
            };
            self.expect_kind(TokKind::FatArrow, "'=>'")?;
            let body = self.parse_expr()?;
            self.expect_kind(TokKind::RBracket, "']'")?;
            return Ok(Expr::ForComp {
                item,
                index,
                iter: Box::new(iter),
                filter,
                body: Box::new(body),
                span: open_span,
            });
        }

        let mut items = Vec::new();
        while !matches!(self.peek_kind(), Some(TokKind::RBracket)) {
            if matches!(self.peek_kind(), Some(TokKind::DotDotDot)) {
                let sp = self.next().unwrap().span;
                let expr = self.parse_expr()?;
                items.push(ArrayItem::Spread { expr, span: sp });
            } else {
                let expr = self.parse_expr()?;
                items.push(ArrayItem::Expr { expr });
            }
            if matches!(self.peek_kind(), Some(TokKind::Comma)) {
                self.next();
            } else {
                break;
            }
        }
        self.expect_kind(TokKind::RBracket, "']'")?;
        Ok(Expr::Array { items })
    }
}

fn format_expr(expr: &Expr, indent: usize) -> String {
    let pad = "  ".repeat(indent);
    let inner_pad = "  ".repeat(indent + 1);
    match expr {
        Expr::Literal { value } => match value {
            Literal::Null => "null".into(),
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
                        s.push_str(&format!("[{i}]"));
                    }
                }
            }
            s
        }
        Expr::Unary { op, operand } => match op {
            UnaryOp::Not => format!("not {}", format_expr(operand, indent)),
            UnaryOp::Neg => format!("-{}", format_expr(operand, indent)),
        },
        Expr::Binary { left, op, right } => format!(
            "{} {} {}",
            format_expr(left, indent),
            op.as_transform(),
            format_expr(right, indent)
        ),
        Expr::Filter { input, filter } => {
            let base = format_expr(input, indent);
            if filter.args.is_empty() {
                format!("{base} | {}", filter.name)
            } else {
                let args: Vec<String> =
                    filter.args.iter().map(|a| format_expr(a, indent)).collect();
                format!("{base} | {}({})", filter.name, args.join(", "))
            }
        }
        Expr::Member { target, field } => {
            format!("({}).{field}", format_expr(target, indent))
        }
        Expr::Index { target, index } => {
            format!(
                "{}[{}]",
                format_expr(target, indent),
                format_expr(index, indent)
            )
        }
        Expr::Object { entries } => {
            if entries.is_empty() {
                return "{}".into();
            }
            let mut lines = Vec::with_capacity(entries.len());
            for entry in entries {
                match entry {
                    ObjectEntry::Field { key, value, .. } => {
                        let k = if is_bare_ident(key) {
                            key.clone()
                        } else {
                            serde_json::to_string(key).unwrap_or_else(|_| format!("\"{key}\""))
                        };
                        lines.push(format!(
                            "{inner_pad}{k}: {}",
                            format_expr(value, indent + 1)
                        ));
                    }
                    ObjectEntry::DynamicField { key, value, .. } => {
                        lines.push(format!(
                            "{inner_pad}[{}]: {}",
                            format_expr(key, indent + 1),
                            format_expr(value, indent + 1)
                        ));
                    }
                    ObjectEntry::Spread { expr, .. } => {
                        lines.push(format!("{inner_pad}...{}", format_expr(expr, indent + 1)));
                    }
                }
            }
            format!("{{\n{}\n{pad}}}", lines.join(",\n"))
        }
        Expr::Array { items } => {
            if items.is_empty() {
                return "[]".into();
            }
            let parts: Vec<String> = items
                .iter()
                .map(|it| match it {
                    ArrayItem::Expr { expr } => format_expr(expr, indent + 1),
                    ArrayItem::Spread { expr, .. } => {
                        format!("...{}", format_expr(expr, indent + 1))
                    }
                })
                .collect();
            format!("[{}]", parts.join(", "))
        }
        Expr::ForComp {
            item,
            index,
            iter,
            filter,
            body,
            ..
        } => {
            let bind = match index {
                Some(idx) => format!("{item}, {idx}"),
                None => item.clone(),
            };
            let filt = match filter {
                Some(f) => format!(" if {}", format_expr(f, indent)),
                None => String::new(),
            };
            format!(
                "[for {bind} in {}{filt} => {}]",
                format_expr(iter, indent),
                format_expr(body, indent)
            )
        }
        Expr::IfExpr {
            cond,
            then_branch,
            else_branch,
            ..
        } => format!(
            "if {} then {} else {}",
            format_expr(cond, indent),
            format_expr(then_branch, indent),
            format_expr(else_branch, indent)
        ),
        Expr::Block { lets, body } => {
            let mut out = String::new();
            for lb in lets {
                out.push_str(&format!(
                    "{pad}let {} = {};\n",
                    lb.name,
                    format_expr(&lb.expr, indent)
                ));
            }
            out.push_str(&format_expr(body, indent));
            out
        }
    }
}

fn is_bare_ident(s: &str) -> bool {
    let mut chars = s.chars();
    let Some(first) = chars.next() else {
        return false;
    };
    (first.is_ascii_alphabetic() || first == '_')
        && chars.all(|c| c.is_ascii_alphanumeric() || c == '_')
}
