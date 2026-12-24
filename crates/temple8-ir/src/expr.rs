use crate::ast::{BinaryOp, Expr, FilterCall, Literal, PathSegment, UnaryOp};

/// Recursive-descent expression parser supporting Jinja/Liquid pipe syntax.
pub fn parse_expr(input: &str) -> Result<Expr, String> {
    let tokens = tokenize(input)?;
    let mut parser = ExprParser { tokens, pos: 0 };
    let expr = parser.parse_filter_pipe()?;
    if parser.pos < parser.tokens.len() {
        return Err(format!(
            "unexpected token {:?} in expression",
            parser.tokens[parser.pos]
        ));
    }
    Ok(expr)
}

#[derive(Debug, Clone, PartialEq)]
enum Tok {
    Ident(String),
    Int(i64),
    Float(f64),
    Str(String),
    Dot,
    Comma,
    Pipe,
    Colon,
    LParen,
    RParen,
    LBracket,
    RBracket,
    Eq,
    Ne,
    Lt,
    Le,
    Gt,
    Ge,
    Plus,
    Minus,
    Star,
    Slash,
    Bang,
}

fn tokenize(input: &str) -> Result<Vec<Tok>, String> {
    let mut out = Vec::new();
    let bytes = input.as_bytes();
    let mut i = 0;
    while i < bytes.len() {
        let ch = input[i..].chars().next().unwrap();
        if ch.is_whitespace() {
            i += ch.len_utf8();
            continue;
        }
        match ch {
            '.' => {
                out.push(Tok::Dot);
                i += 1;
            }
            ',' => {
                out.push(Tok::Comma);
                i += 1;
            }
            '|' => {
                out.push(Tok::Pipe);
                i += 1;
            }
            ':' => {
                out.push(Tok::Colon);
                i += 1;
            }
            '(' => {
                out.push(Tok::LParen);
                i += 1;
            }
            ')' => {
                out.push(Tok::RParen);
                i += 1;
            }
            '[' => {
                out.push(Tok::LBracket);
                i += 1;
            }
            ']' => {
                out.push(Tok::RBracket);
                i += 1;
            }
            '+' => {
                out.push(Tok::Plus);
                i += 1;
            }
            '-' => {
                out.push(Tok::Minus);
                i += 1;
            }
            '*' => {
                out.push(Tok::Star);
                i += 1;
            }
            '/' => {
                out.push(Tok::Slash);
                i += 1;
            }
            '=' if input[i..].starts_with("==") => {
                out.push(Tok::Eq);
                i += 2;
            }
            '!' if input[i..].starts_with("!=") => {
                out.push(Tok::Ne);
                i += 2;
            }
            '!' => {
                out.push(Tok::Bang);
                i += 1;
            }
            '<' if input[i..].starts_with("<=") => {
                out.push(Tok::Le);
                i += 2;
            }
            '<' => {
                out.push(Tok::Lt);
                i += 1;
            }
            '>' if input[i..].starts_with(">=") => {
                out.push(Tok::Ge);
                i += 2;
            }
            '>' => {
                out.push(Tok::Gt);
                i += 1;
            }
            '"' | '\'' => {
                let quote = ch;
                i += 1;
                let mut s = String::new();
                let mut closed = false;
                while i < bytes.len() {
                    let c = input[i..].chars().next().unwrap();
                    i += c.len_utf8();
                    if c == '\\' && i < bytes.len() {
                        let esc = input[i..].chars().next().unwrap();
                        i += esc.len_utf8();
                        match esc {
                            'n' => s.push('\n'),
                            't' => s.push('\t'),
                            'r' => s.push('\r'),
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
                    return Err("unterminated string literal".into());
                }
                out.push(Tok::Str(s));
            }
            c if c.is_ascii_digit() => {
                let start = i;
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
                let raw = &input[start..i];
                if is_float {
                    let f: f64 = raw.parse().map_err(|_| format!("invalid float {raw}"))?;
                    out.push(Tok::Float(f));
                } else {
                    let n: i64 = raw.parse().map_err(|_| format!("invalid int {raw}"))?;
                    out.push(Tok::Int(n));
                }
            }
            c if c.is_ascii_alphabetic() || c == '_' => {
                let start = i;
                while i < bytes.len() {
                    let c2 = bytes[i] as char;
                    if c2.is_ascii_alphanumeric() || c2 == '_' {
                        i += 1;
                    } else {
                        break;
                    }
                }
                out.push(Tok::Ident(input[start..i].to_string()));
            }
            other => return Err(format!("unexpected character '{other}' in expression")),
        }
    }
    Ok(out)
}

struct ExprParser {
    tokens: Vec<Tok>,
    pos: usize,
}

impl ExprParser {
    fn peek(&self) -> Option<&Tok> {
        self.tokens.get(self.pos)
    }

    fn next(&mut self) -> Option<Tok> {
        if self.pos < self.tokens.len() {
            let t = self.tokens[self.pos].clone();
            self.pos += 1;
            Some(t)
        } else {
            None
        }
    }

    fn parse_filter_pipe(&mut self) -> Result<Expr, String> {
        let mut expr = self.parse_or()?;
        while matches!(self.peek(), Some(Tok::Pipe)) {
            self.next();
            let name = match self.next() {
                Some(Tok::Ident(s)) => s,
                other => return Err(format!("expected filter name after '|', got {other:?}")),
            };
            let mut args = Vec::new();
            if matches!(self.peek(), Some(Tok::LParen)) {
                self.next();
                if !matches!(self.peek(), Some(Tok::RParen)) {
                    loop {
                        args.push(self.parse_or()?);
                        if matches!(self.peek(), Some(Tok::Comma)) {
                            self.next();
                        } else {
                            break;
                        }
                    }
                }
                if !matches!(self.next(), Some(Tok::RParen)) {
                    return Err(format!("expected ')' after filter '{name}' arguments"));
                }
            } else if matches!(self.peek(), Some(Tok::Colon)) {
                // Liquid style: `| currency: "$"`
                self.next();
                loop {
                    args.push(self.parse_primary()?);
                    if matches!(self.peek(), Some(Tok::Comma)) {
                        self.next();
                    } else {
                        break;
                    }
                }
            }
            expr = Expr::Filter {
                input: Box::new(expr),
                filter: FilterCall { name, args },
            };
        }
        Ok(expr)
    }

    fn parse_or(&mut self) -> Result<Expr, String> {
        let mut left = self.parse_and()?;
        while matches!(self.peek(), Some(Tok::Ident(s)) if s == "or") {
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

    fn parse_and(&mut self) -> Result<Expr, String> {
        let mut left = self.parse_cmp()?;
        while matches!(self.peek(), Some(Tok::Ident(s)) if s == "and") {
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

    fn parse_cmp(&mut self) -> Result<Expr, String> {
        let mut left = self.parse_add()?;
        loop {
            let op = match self.peek() {
                Some(Tok::Eq) => BinaryOp::Eq,
                Some(Tok::Ne) => BinaryOp::Ne,
                Some(Tok::Lt) => BinaryOp::Lt,
                Some(Tok::Le) => BinaryOp::Le,
                Some(Tok::Gt) => BinaryOp::Gt,
                Some(Tok::Ge) => BinaryOp::Ge,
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

    fn parse_add(&mut self) -> Result<Expr, String> {
        let mut left = self.parse_mul()?;
        loop {
            let op = match self.peek() {
                Some(Tok::Plus) => BinaryOp::Add,
                Some(Tok::Minus) => BinaryOp::Sub,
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

    fn parse_mul(&mut self) -> Result<Expr, String> {
        let mut left = self.parse_unary()?;
        loop {
            let op = match self.peek() {
                Some(Tok::Star) => BinaryOp::Mul,
                Some(Tok::Slash) => BinaryOp::Div,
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

    fn parse_unary(&mut self) -> Result<Expr, String> {
        if matches!(self.peek(), Some(Tok::Bang))
            || matches!(self.peek(), Some(Tok::Ident(s)) if s == "not")
        {
            self.next();
            let operand = self.parse_unary()?;
            return Ok(Expr::Unary {
                op: UnaryOp::Not,
                operand: Box::new(operand),
            });
        }
        if matches!(self.peek(), Some(Tok::Minus)) {
            self.next();
            let operand = self.parse_unary()?;
            return Ok(Expr::Unary {
                op: UnaryOp::Neg,
                operand: Box::new(operand),
            });
        }
        self.parse_primary()
    }

    fn parse_primary(&mut self) -> Result<Expr, String> {
        match self.next() {
            Some(Tok::Int(n)) => Ok(Expr::Literal {
                value: Literal::Int(n),
            }),
            Some(Tok::Float(f)) => Ok(Expr::Literal {
                value: Literal::Float(f),
            }),
            Some(Tok::Str(s)) => Ok(Expr::Literal {
                value: Literal::String(s),
            }),
            Some(Tok::LParen) => {
                let inner = self.parse_filter_pipe()?;
                if !matches!(self.next(), Some(Tok::RParen)) {
                    return Err("expected ')'".into());
                }
                Ok(inner)
            }
            Some(Tok::Ident(ident)) => match ident.as_str() {
                "true" | "True" => Ok(Expr::Literal {
                    value: Literal::Bool(true),
                }),
                "false" | "False" => Ok(Expr::Literal {
                    value: Literal::Bool(false),
                }),
                "null" | "none" | "None" | "nil" => Ok(Expr::Literal {
                    value: Literal::Null,
                }),
                _ => {
                    let mut segments = Vec::new();
                    loop {
                        if matches!(self.peek(), Some(Tok::Dot)) {
                            self.next();
                            match self.next() {
                                Some(Tok::Ident(field)) => segments.push(PathSegment::Field(field)),
                                Some(Tok::Int(idx)) if idx >= 0 => {
                                    segments.push(PathSegment::Index(idx as usize))
                                }
                                other => {
                                    return Err(format!(
                                        "expected field name after '.', got {other:?}"
                                    ))
                                }
                            }
                        } else if matches!(self.peek(), Some(Tok::LBracket)) {
                            self.next();
                            match self.next() {
                                Some(Tok::Int(idx)) if idx >= 0 => {
                                    segments.push(PathSegment::Index(idx as usize))
                                }
                                Some(Tok::Str(field)) => segments.push(PathSegment::Field(field)),
                                other => {
                                    return Err(format!(
                                        "expected index/key inside '[]', got {other:?}"
                                    ))
                                }
                            }
                            if !matches!(self.next(), Some(Tok::RBracket)) {
                                return Err("expected ']'".into());
                            }
                        } else {
                            break;
                        }
                    }
                    Ok(Expr::Path {
                        root: ident,
                        segments,
                    })
                }
            },
            other => Err(format!("unexpected token {other:?}")),
        }
    }
}
