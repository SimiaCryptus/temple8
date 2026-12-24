pub mod engines;
pub mod filter_ops;
pub mod outputs;

use serde::{Deserialize, Serialize};
use serde_json::Value;
use temple8_core::{DataContext, Diagnostic, Dialect, OutputFormat};
use thiserror::Error;

#[derive(Debug, Error)]
pub enum RenderError {
    #[error("template render error ({dialect}): {message}")]
    Engine { dialect: Dialect, message: String },
    #[error("output finalize error: {0}")]
    Output(String),
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct RenderOptions {
    pub dialect: Dialect,
    pub output_format: OutputFormat,
    #[serde(default)]
    pub generated_at: Option<String>,
    #[serde(default)]
    pub wrap_standalone_html: bool,
    #[serde(default)]
    pub title: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RenderResult {
    pub rendered_body: String,
    pub output_content: String,
    pub output_format: OutputFormat,
    pub file_extension: String,
    pub mime_type: String,
    /// Structured JSON value produced by Data Transformation DSL or parsed from data-formatted output.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub output_value: Option<Value>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub diagnostics: Vec<Diagnostic>,
}

/// Execute a template against a `DataContext` using the chosen dialect engine and output renderer.
pub fn render_report(
    template: &str,
    ctx: &DataContext,
    options: &RenderOptions,
) -> Result<RenderResult, RenderError> {
    let binding = ctx.to_binding_value(options.dialect, options.generated_at.as_deref());
    render_with_value(template, &binding, options)
}

pub fn render_with_value(
    template: &str,
    binding: &Value,
    options: &RenderOptions,
) -> Result<RenderResult, RenderError> {
    let title = options
        .title
        .clone()
        .or_else(|| {
            binding
                .get("_meta")
                .and_then(|m| m.get("title"))
                .and_then(|v| v.as_str())
                .map(str::to_string)
        })
        .unwrap_or_else(|| "Temple8 Report".to_string());

    if options.dialect == Dialect::Transform {
        let value = engines::ir_eval::eval_transform(template, binding)?;
        let (output_content, diagnostics) = outputs::finalize_value(
            &value,
            options.output_format,
            &title,
            options.wrap_standalone_html,
        )?;
        return Ok(RenderResult {
            rendered_body: output_content.clone(),
            output_content,
            output_format: options.output_format,
            file_extension: options.output_format.file_extension().to_string(),
            mime_type: options.output_format.mime_type().to_string(),
            output_value: Some(value),
            diagnostics,
        });
    }

    let rendered_body = match options.dialect {
        Dialect::Jinja => engines::minijinja_eng::render(template, binding)?,
        Dialect::Handlebars => engines::handlebars_eng::render(template, binding)?,
        Dialect::Liquid | Dialect::Mustache => {
            engines::ir_eval::render(template, options.dialect, binding)?
        }
        Dialect::Transform => unreachable!(),
    };

    let (output_content, output_value, diagnostics) = outputs::finalize_output(
        &rendered_body,
        options.output_format,
        &title,
        options.wrap_standalone_html,
    )?;

    Ok(RenderResult {
        rendered_body,
        output_content,
        output_format: options.output_format,
        file_extension: options.output_format.file_extension().to_string(),
        mime_type: options.output_format.mime_type().to_string(),
        output_value,
        diagnostics,
    })
}
