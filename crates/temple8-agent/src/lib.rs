use anyhow::{Context, Result};
use genai::chat::{ChatMessage, ChatRequest, Tool, ToolResponse};
use genai::Client;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use temple8_core::{DataContext, Dialect, OutputFormat, Severity};
use temple8_ir::{parse_dialect, portable_filters, validate_template_against_schema};
use temple8_render::{render_report, RenderOptions};
use temple8_schema::{format_schema_report_markdown, infer_context_schema, SchemaReportOptions};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AgentRequest {
    pub prompt: String,
    pub model: String,
    pub dialect: Dialect,
    pub output_format: OutputFormat,
    pub context: DataContext,
    #[serde(default)]
    pub current_template: Option<String>,
    /// When true, omits sample data rows from the prompt (schema structure & stats only).
    #[serde(default)]
    pub schema_only: bool,
    #[serde(default = "default_max_iterations")]
    pub max_iterations: usize,
}

fn default_max_iterations() -> usize {
    5
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum AgentEvent {
    Status {
        message: String,
    },
    ToolCall {
        name: String,
        arguments: Value,
    },
    ToolResult {
        name: String,
        summary: String,
    },
    Proposal {
        template: String,
        summary: String,
        validation_errors: usize,
        validation_warnings: usize,
    },
    Error {
        message: String,
    },
    Done,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProviderStatus {
    pub provider: String,
    pub configured: bool,
    pub default_model: String,
}

/// Detect which `genai` providers have environment credentials configured.
pub fn discover_providers() -> Vec<ProviderStatus> {
    let specs = [
        ("openai", "OPENAI_API_KEY", "gpt-4o-mini"),
        ("anthropic", "ANTHROPIC_API_KEY", "claude-3-5-sonnet-latest"),
        ("gemini", "GEMINI_API_KEY", "gemini-2.5-flash"),
        ("groq", "GROQ_API_KEY", "llama-3.3-70b-versatile"),
        ("deepseek", "DEEPSEEK_API_KEY", "deepseek-chat"),
        ("xai", "XAI_API_KEY", "grok-3-mini"),
        ("ollama", "OLLAMA_HOST", "llama3.2"),
    ];
    specs
        .into_iter()
        .map(|(provider, env_key, default_model)| ProviderStatus {
            provider: provider.to_string(),
            configured: std::env::var(env_key).is_ok_and(|v| !v.trim().is_empty()),
            default_model: default_model.to_string(),
        })
        .collect()
}

/// Run the bounded, self-repairing agentic template authoring loop using `genai`.
pub async fn run_agent_loop<F>(req: AgentRequest, mut on_event: F) -> Result<String>
where
    F: FnMut(AgentEvent),
{
    let schema_report = infer_context_schema(&req.context);
    let schema_md = format_schema_report_markdown(
        &schema_report.root,
        &schema_report.sample_rows,
        &SchemaReportOptions {
            include_samples: !req.schema_only,
            max_depth: 5,
        },
    );

    let filter_list: String = portable_filters()
        .iter()
        .map(|f| format!("- `{}`: {}", f.signature, f.description))
        .collect::<Vec<_>>()
        .join("\n");

    let dsl_guidance = if req.dialect == Dialect::Transform {
        r#"
You are authoring a **Temple8 Data Transformation DSL (`.t8x`)** program that evaluates directly to a typed JSON value and is serialized cleanly into the target data format (`json`, `ndjson`, `yaml`, `csv`, or `toml`).

Transform DSL syntax:
- Comments: `// line comment` or `/* block comment */`
- Local bindings: `let total = sales | sum("revenue");` (end each `let` with `;`)
- Objects: `{ key: expr, "quoted": expr, [dynamic_key]: expr, ...spread_obj, shorthand_ident }`
- Arrays: `[a, b, ...rest]`
- List comprehensions: `[for row in sales if row.revenue > 1000 => { rep: row.rep, rev: row.revenue }]` (optional index: `for row, idx in sales`)
- Conditionals: `if cond then expr1 else expr2`
- Null coalescing: `row.notes ?? "none"`
- Pipes: `sales | where("region", "==", "Europe") | sort_by("revenue") | reverse | take(5)`
- Output format tips:
  - For `csv` or `ndjson`, return a flat array of objects `[for row in ... => { ... }]`.
  - For `toml`, return a top-level object `{ ... }` (avoid `null` values).
  - For `json` or `yaml`, return any structured object or array."#
    } else if req.output_format.is_data_format() {
        r#"
The target output format is a structured data format (`json`, `ndjson`, `yaml`, `csv`, or `toml`). Ensure the rendered output is strictly valid in that format (e.g., use `| json` for JSON string escaping and avoid trailing commas)."#
    } else {
        r#"
When output format is `markdown2`, you may use CommonMark, GFM tables, and Markdown2 opaque blocks like:
   <<<CHART type="application/vnd.vegalite.v5+json" title="..."
   { ... }
   CHART
   Ensure every `<<<TOKEN` block is closed with a matching `TOKEN` line on its own line."#
    };

    let system_prompt = format!(
        r#"You are Temple8's expert data-report and data-transformation author.
Your job is to author a clean, portable {dialect} script/template that produces {output_format} output from the user's inferred data schema.

Rules:
1. Only use field paths that exist in the provided Schema Report.
2. Prefer Temple8's portable filters so logic stays concise and portable:
{filter_list}
3. {dsl_guidance}
4. ALWAYS call `validate_template` and `test_render` before calling `propose_template`.
   If validation or rendering returns errors, fix them and re-validate.
5. Finish by calling `propose_template` with the verified source and a concise summary."#,
        dialect = req.dialect.display_name(),
        output_format = req.output_format.as_str(),
    );

    let mut user_msg = format!("## User Requirements\n{}\n\n{}", req.prompt, schema_md);
    if let Some(cur) = &req.current_template {
        if !cur.trim().is_empty() {
            user_msg.push_str("\n## Current Template\n```\n");
            user_msg.push_str(cur);
            user_msg.push_str("\n```\n");
        }
    }

    let tools = build_tools();
    let client = Client::new().context("failed to initialize genai client")?;
    let mut chat_req = ChatRequest::new(vec![
        ChatMessage::system(system_prompt),
        ChatMessage::user(user_msg),
    ])
    .with_tools(tools);

    on_event(AgentEvent::Status {
        message: format!("Consulting {} ({})...", req.model, req.dialect.as_str()),
    });

    let max_iters = req.max_iterations.clamp(1, 8);
    let mut last_proposal: Option<String> = None;

    for iter in 0..max_iters {
        let chat_res = client
            .exec_chat(&req.model, chat_req.clone(), None)
            .await
            .with_context(|| format!("genai chat call failed for model '{}'", req.model))?;

        let tool_calls = chat_res.tool_calls();
        if tool_calls.is_empty() {
            if let Some(text) = chat_res.first_text() {
                let extracted = extract_code_block(text).unwrap_or_else(|| text.to_string());
                let ir = parse_dialect(&extracted, req.dialect);
                let diags = validate_template_against_schema(&ir, &schema_report);
                let errors = diags
                    .iter()
                    .filter(|d| d.severity == Severity::Error)
                    .count();
                let warnings = diags
                    .iter()
                    .filter(|d| d.severity == Severity::Warning)
                    .count();
                on_event(AgentEvent::Proposal {
                    template: extracted.clone(),
                    summary: "Generated template from model response.".into(),
                    validation_errors: errors,
                    validation_warnings: warnings,
                });
                on_event(AgentEvent::Done);
                return Ok(extracted);
            }
            break;
        }

        // Append assistant tool-call turn
        let owned_calls: Vec<_> = tool_calls.into_iter().cloned().collect();
        chat_req = chat_req.append_message(ChatMessage::from(owned_calls.clone()));

        for call in owned_calls {
            on_event(AgentEvent::ToolCall {
                name: call.fn_name.clone(),
                arguments: call.fn_arguments.clone(),
            });

            let (tool_output, summary, proposed) =
                execute_tool(&call.fn_name, &call.fn_arguments, &req, &schema_report);

            on_event(AgentEvent::ToolResult {
                name: call.fn_name.clone(),
                summary,
            });

            if let Some((tmpl, prop_summary, errs, warns)) = proposed {
                last_proposal = Some(tmpl.clone());
                on_event(AgentEvent::Proposal {
                    template: tmpl,
                    summary: prop_summary,
                    validation_errors: errs,
                    validation_warnings: warns,
                });
                on_event(AgentEvent::Done);
                return Ok(last_proposal.unwrap());
            }

            let resp = ToolResponse::new(call.call_id, tool_output.to_string());
            chat_req = chat_req.append_message(ChatMessage::from(resp));
        }

        on_event(AgentEvent::Status {
            message: format!("Refining template (pass {}/{})...", iter + 2, max_iters),
        });
    }

    on_event(AgentEvent::Done);
    last_proposal.ok_or_else(|| anyhow::anyhow!("agent completed without proposing a template"))
}

fn build_tools() -> Vec<Tool> {
    vec![
        Tool::new("validate_template")
            .with_description("Parse and statically validate a template against the inferred JSON Schema.")
            .with_schema(json!({
                "type": "object",
                "properties": {
                    "source": { "type": "string", "description": "Full template source code" }
                },
                "required": ["source"]
            })),
        Tool::new("test_render")
            .with_description("Render the template against the dataset and verify there are no runtime or Markdown2 fence errors.")
            .with_schema(json!({
                "type": "object",
                "properties": {
                    "source": { "type": "string", "description": "Full template source code" }
                },
                "required": ["source"]
            })),
        Tool::new("propose_template")
            .with_description("Submit the final verified template and summary to the user.")
            .with_schema(json!({
                "type": "object",
                "properties": {
                    "source": { "type": "string", "description": "Final verified template source code" },
                    "summary": { "type": "string", "description": "Brief summary of what the template produces" }
                },
                "required": ["source", "summary"]
            })),
    ]
}

type ToolProposal = (String, String, usize, usize);

fn execute_tool(
    name: &str,
    args: &Value,
    req: &AgentRequest,
    schema_report: &temple8_schema::SchemaReport,
) -> (Value, String, Option<ToolProposal>) {
    let source = args.get("source").and_then(|v| v.as_str()).unwrap_or("");

    match name {
        "validate_template" => {
            let ir = parse_dialect(source, req.dialect);
            let diags = validate_template_against_schema(&ir, schema_report);
            let errs = diags
                .iter()
                .filter(|d| d.severity == Severity::Error)
                .count();
            let warns = diags
                .iter()
                .filter(|d| d.severity == Severity::Warning)
                .count();
            (
                json!({ "errors": errs, "warnings": warns, "diagnostics": diags }),
                format!("validate_template: {errs} errors, {warns} warnings"),
                None,
            )
        }
        "test_render" => {
            let opts = RenderOptions {
                dialect: req.dialect,
                output_format: req.output_format,
                ..Default::default()
            };
            match render_report(source, &req.context, &opts) {
                Ok(res) => {
                    let preview: String = res.output_content.chars().take(600).collect();
                    (
                        json!({
                            "ok": true,
                            "output_chars": res.output_content.len(),
                            "diagnostics": res.diagnostics,
                            "preview": preview
                        }),
                        format!(
                            "test_render succeeded ({} chars, {} diagnostics)",
                            res.output_content.len(),
                            res.diagnostics.len()
                        ),
                        None,
                    )
                }
                Err(e) => (
                    json!({ "ok": false, "error": e.to_string() }),
                    format!("test_render failed: {e}"),
                    None,
                ),
            }
        }
        "propose_template" => {
            let summary = args
                .get("summary")
                .and_then(|v| v.as_str())
                .unwrap_or("Proposed report template")
                .to_string();
            let ir = parse_dialect(source, req.dialect);
            let diags = validate_template_against_schema(&ir, schema_report);
            let errs = diags
                .iter()
                .filter(|d| d.severity == Severity::Error)
                .count();
            let warns = diags
                .iter()
                .filter(|d| d.severity == Severity::Warning)
                .count();
            (
                json!({ "accepted": true }),
                format!("Proposed template ({errs} errors, {warns} warnings)"),
                Some((source.to_string(), summary, errs, warns)),
            )
        }
        other => (
            json!({ "error": format!("unknown tool '{other}'") }),
            format!("unknown tool '{other}'"),
            None,
        ),
    }
}

fn extract_code_block(text: &str) -> Option<String> {
    let start = text.find("```")?;
    let after_fence = &text[start + 3..];
    let newline = after_fence.find('\n')?;
    let body = &after_fence[newline + 1..];
    let end = body.find("```")?;
    Some(body[..end].to_string())
}
