pub mod ast;
pub mod dialects;
pub mod expr;
pub mod filters;
pub mod synthesize;
pub mod validate;

pub use ast::{
    ArrayItem, BinaryOp, Expr, FilterCall, LetBinding, Literal, Node, ObjectEntry, PathSegment,
    TemplateIr, UnaryOp,
};
pub use dialects::{emit_dialect, parse_dialect, transpile, TranspileResult};
pub use filters::{portable_filters, FilterSpec};
pub use synthesize::synthesize_starter_template;
pub use validate::validate_template_against_schema;
