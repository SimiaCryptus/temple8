mod handlebars_mustache;
mod jinja_liquid;
mod transform;

use crate::ast::TemplateIr;
use serde::{Deserialize, Serialize};
use temple8_core::{Dialect, Diagnostic};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TranspileResult {
    pub from: Dialect,
    pub to: Dialect,
    pub source: String,
    pub ir: TemplateIr,
    pub diagnostics: Vec<Diagnostic>,
}

pub fn parse_dialect(source: &str, dialect: Dialect) -> TemplateIr {
    match dialect {
        Dialect::Jinja | Dialect::Liquid => jinja_liquid::parse(source, dialect),
        Dialect::Handlebars | Dialect::Mustache => handlebars_mustache::parse(source, dialect),
        Dialect::Transform => transform::parse(source),
    }
}

pub fn emit_dialect(ir: &TemplateIr, target: Dialect) -> (String, Vec<Diagnostic>) {
    match target {
        Dialect::Jinja | Dialect::Liquid => jinja_liquid::emit(ir, target),
        Dialect::Handlebars | Dialect::Mustache => handlebars_mustache::emit(ir, target),
        Dialect::Transform => transform::emit(ir),
    }
}

pub fn transpile(source: &str, from: Dialect, to: Dialect) -> TranspileResult {
    let ir = parse_dialect(source, from);
    let mut diagnostics = ir.diagnostics.clone();
    if from == Dialect::Transform && to != Dialect::Transform {
        diagnostics.push(
            Diagnostic::warning(
                "T8-PORT-TRANSFORM",
                format!(
                    "converting from Data Transformation DSL (t8x) to text template dialect '{}' is not lossless; consider synthesizing a starter template for '{}'",
                    to.as_str(),
                    to.as_str()
                ),
                None,
            ),
        );
    }
    let (emitted, emit_diags) = emit_dialect(&ir, to);
    diagnostics.extend(emit_diags);
    TranspileResult {
        from,
        to,
        source: emitted,
        ir,
        diagnostics,
    }
}
