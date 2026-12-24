use serde::{Deserialize, Serialize};
use temple8_core::{Diagnostic, Dialect, Span};

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct TemplateIr {
    pub source_dialect: Dialect,
    pub nodes: Vec<Node>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub diagnostics: Vec<Diagnostic>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum Node {
    Text {
        value: String,
    },
    Print {
        expr: Expr,
        span: Span,
    },
    If {
        branches: Vec<(Expr, Vec<Node>)>,
        else_body: Option<Vec<Node>>,
        span: Span,
    },
    For {
        item: String,
        index: Option<String>,
        iter: Expr,
        body: Vec<Node>,
        empty_body: Option<Vec<Node>>,
        span: Span,
    },
    Let {
        name: String,
        expr: Expr,
        span: Span,
    },
    Comment {
        text: String,
    },
    Raw {
        value: String,
    },
    /// Lossless escape hatch for non-portable engine-specific constructs.
    Opaque {
        dialect: Dialect,
        raw: String,
        reason: String,
        span: Span,
    },
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum Expr {
    Literal {
        value: Literal,
    },
    Path {
        root: String,
        segments: Vec<PathSegment>,
    },
    Unary {
        op: UnaryOp,
        operand: Box<Expr>,
    },
    Binary {
        left: Box<Expr>,
        op: BinaryOp,
        right: Box<Expr>,
    },
    Filter {
        input: Box<Expr>,
        filter: FilterCall,
    },
    /// Postfix field access on an arbitrary expression: `(sales | first).rep`
    Member {
        target: Box<Expr>,
        field: String,
    },
    /// Postfix dynamic indexing on an arbitrary expression: `items[idx]`
    Index {
        target: Box<Expr>,
        index: Box<Expr>,
    },
    /// Structured object literal: `{ a: 1, ...row, [dyn_key]: val }`
    Object {
        entries: Vec<ObjectEntry>,
    },
    /// Structured array literal: `[1, 2, ...rest]`
    Array {
        items: Vec<ArrayItem>,
    },
    /// List comprehension: `[for r, i in sales if r.revenue > 0 => { ... }]`
    ForComp {
        item: String,
        index: Option<String>,
        iter: Box<Expr>,
        filter: Option<Box<Expr>>,
        body: Box<Expr>,
        span: Span,
    },
    /// Conditional expression: `if cond then a else b`
    IfExpr {
        cond: Box<Expr>,
        then_branch: Box<Expr>,
        else_branch: Box<Expr>,
        span: Span,
    },
    /// Lexically scoped let bindings: `let x = ...; body`
    Block {
        lets: Vec<LetBinding>,
        body: Box<Expr>,
    },
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct LetBinding {
    pub name: String,
    pub expr: Expr,
    pub span: Span,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum ObjectEntry {
    Field {
        key: String,
        value: Expr,
        span: Span,
    },
    DynamicField {
        key: Expr,
        value: Expr,
        span: Span,
    },
    Spread {
        expr: Expr,
        span: Span,
    },
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum ArrayItem {
    Expr { expr: Expr },
    Spread { expr: Expr, span: Span },
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct FilterCall {
    pub name: String,
    #[serde(default)]
    pub args: Vec<Expr>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", content = "value", rename_all = "snake_case")]
pub enum PathSegment {
    Field(String),
    Index(usize),
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(untagged)]
pub enum Literal {
    Null,
    Bool(bool),
    Int(i64),
    Float(f64),
    String(String),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum UnaryOp {
    Not,
    Neg,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum BinaryOp {
    Eq,
    Ne,
    Lt,
    Le,
    Gt,
    Ge,
    And,
    Or,
    Add,
    Sub,
    Mul,
    Div,
    Mod,
    Coalesce,
}

impl BinaryOp {
    pub fn as_jinja(&self) -> &'static str {
        match self {
            BinaryOp::Eq => "==",
            BinaryOp::Ne => "!=",
            BinaryOp::Lt => "<",
            BinaryOp::Le => "<=",
            BinaryOp::Gt => ">",
            BinaryOp::Ge => ">=",
            BinaryOp::And => "and",
            BinaryOp::Or => "or",
            BinaryOp::Add => "+",
            BinaryOp::Sub => "-",
            BinaryOp::Mul => "*",
            BinaryOp::Div => "/",
            BinaryOp::Mod => "%",
            BinaryOp::Coalesce => "or",
        }
    }

    pub fn as_hbs_helper(&self) -> &'static str {
        match self {
            BinaryOp::Eq => "eq",
            BinaryOp::Ne => "ne",
            BinaryOp::Lt => "lt",
            BinaryOp::Le => "lte",
            BinaryOp::Gt => "gt",
            BinaryOp::Ge => "gte",
            BinaryOp::And => "and",
            BinaryOp::Or => "or",
            BinaryOp::Add => "add",
            BinaryOp::Sub => "sub",
            BinaryOp::Mul => "mul",
            BinaryOp::Div => "div",
            BinaryOp::Mod => "mod",
            BinaryOp::Coalesce => "default",
        }
    }

    pub fn as_transform(&self) -> &'static str {
        match self {
            BinaryOp::Eq => "==",
            BinaryOp::Ne => "!=",
            BinaryOp::Lt => "<",
            BinaryOp::Le => "<=",
            BinaryOp::Gt => ">",
            BinaryOp::Ge => ">=",
            BinaryOp::And => "and",
            BinaryOp::Or => "or",
            BinaryOp::Add => "+",
            BinaryOp::Sub => "-",
            BinaryOp::Mul => "*",
            BinaryOp::Div => "/",
            BinaryOp::Mod => "%",
            BinaryOp::Coalesce => "??",
        }
    }
}
