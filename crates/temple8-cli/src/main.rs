mod server;

use anyhow::{bail, Context, Result};
use clap::{Parser, Subcommand};
use std::fs;
use std::path::PathBuf;
use temple8_agent::{run_agent_loop, AgentEvent, AgentRequest};
use temple8_core::{DataContext, Dialect, OutputFormat, Severity};
use temple8_ingest::{IngestOptions, InputRegistry};
use temple8_ir::{
    parse_dialect, synthesize_starter_template, transpile, validate_template_against_schema,
};
use temple8_render::{render_report, RenderOptions};
use temple8_schema::infer_context_schema;

#[derive(Parser)]
#[command(
    name = "temple8",
    version,
    about = "Temple8 — local-first, agent-assisted data report studio"
)]
struct Cli {
    #[command(subcommand)]
    command: Commands,
}

#[derive(Subcommand)]
enum Commands {
    /// Launch the local Temple8 web studio & HTTP/SSE API
    Serve {
        #[arg(long, default_value = "127.0.0.1")]
        host: String,
        #[arg(long, default_value_t = 7890)]
        port: u16,
    },
    /// Infer JSON Schema Draft 2020-12 and statistical profile from data inputs
    Infer {
        /// Data files (optional `name=path` binding syntax)
        #[arg(required = true)]
        data: Vec<String>,
        /// Output format: json-schema | report-md | full-json
        #[arg(long, default_value = "report-md")]
        format: String,
        #[arg(long, short)]
        out: Option<PathBuf>,
    },
    /// Render a template against one or more data inputs
    Render {
        #[arg(long, short)]
        template: PathBuf,
        #[arg(long, default_value = "jinja")]
        dialect: String,
        /// Data files (supports `name=path` or plain `path`)
        #[arg(long = "data", short = 'd', required = true)]
        data: Vec<String>,
        #[arg(long, default_value = "markdown2")]
        output_format: String,
        #[arg(long)]
        standalone_html: bool,
        #[arg(long)]
        strict: bool,
        #[arg(long, short)]
        out: Option<PathBuf>,
    },
    /// Run a Data Transformation DSL (`.t8x`) script and emit data-formatted output (JSON/YAML/CSV/NDJSON/TOML)
    Transform {
        #[arg(long, short)]
        script: PathBuf,
        /// Data files (supports `name=path` or plain `path`)
        #[arg(long = "data", short = 'd', required = true)]
        data: Vec<String>,
        #[arg(long, default_value = "json")]
        output_format: String,
        #[arg(long)]
        strict: bool,
        #[arg(long, short)]
        out: Option<PathBuf>,
    },
    /// Convert a template between dialects via Temple8 Portable IR (t8ir)
    Convert {
        input: PathBuf,
        #[arg(long)]
        from: String,
        #[arg(long)]
        to: String,
        #[arg(long, short)]
        out: Option<PathBuf>,
    },
    /// Validate a template statically against inferred data schema
    Validate {
        template: PathBuf,
        #[arg(long, default_value = "jinja")]
        dialect: String,
        #[arg(long = "data", short = 'd', required = true)]
        data: Vec<String>,
    },
    /// Synthesize a deterministic starter template offline from data inputs
    Synthesize {
        #[arg(long = "data", short = 'd', required = true)]
        data: Vec<String>,
        #[arg(long, default_value = "jinja")]
        dialect: String,
        #[arg(long, default_value = "markdown2")]
        output_format: String,
        #[arg(long, short)]
        out: Option<PathBuf>,
    },
    /// Run the genai agentic co-author to draft and validate a template
    Agent {
        #[arg(long = "data", short = 'd', required = true)]
        data: Vec<String>,
        #[arg(long, short)]
        prompt: String,
        #[arg(long, default_value = "gemini-2.5-flash")]
        model: String,
        #[arg(long, default_value = "jinja")]
        dialect: String,
        #[arg(long, default_value = "markdown2")]
        output_format: String,
        #[arg(long)]
        schema_only: bool,
        #[arg(long, short)]
        out: Option<PathBuf>,
    },
}

#[tokio::main]
async fn main() -> Result<()> {
    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| tracing_subscriber::EnvFilter::new("info")),
        )
        .init();

    let cli = Cli::parse();
    match cli.command {
        Commands::Serve { host, port } => {
            server::run_server(&host, port).await?;
        }
        Commands::Infer { data, format, out } => {
            let ctx = load_data_context(&data)?;
            let report = infer_context_schema(&ctx);
            let output = match format.as_str() {
                "json-schema" => serde_json::to_string_pretty(&report.json_schema)?,
                "full-json" => serde_json::to_string_pretty(&report)?,
                _ => report.markdown_summary,
            };
            write_or_print(out, &output)?;
        }
        Commands::Render {
            template,
            dialect,
            data,
            output_format,
            standalone_html,
            strict,
            out,
        } => {
            let dialect = Dialect::parse(&dialect)
                .ok_or_else(|| anyhow::anyhow!("unknown dialect: {dialect}"))?;
            let output_format = OutputFormat::parse(&output_format)
                .ok_or_else(|| anyhow::anyhow!("unknown output format: {output_format}"))?;
            let tmpl_src = fs::read_to_string(&template)
                .with_context(|| format!("failed to read {}", template.display()))?;
            let ctx = load_data_context(&data)?;

            if strict {
                let schema = infer_context_schema(&ctx);
                let ir = parse_dialect(&tmpl_src, dialect);
                let diags = validate_template_against_schema(&ir, &schema);
                let errs: Vec<_> = diags
                    .iter()
                    .filter(|d| d.severity == Severity::Error)
                    .collect();
                if !errs.is_empty() {
                    for e in errs {
                        eprintln!("[{}] {}", e.code, e.message);
                    }
                    bail!("strict validation failed");
                }
            }

            let res = render_report(
                &tmpl_src,
                &ctx,
                &RenderOptions {
                    dialect,
                    output_format,
                    generated_at: Some(chrono::Utc::now().to_rfc3339()),
                    wrap_standalone_html: standalone_html,
                    title: None,
                },
            )?;
            for d in &res.diagnostics {
                eprintln!("[{:?}:{}] {}", d.severity, d.code, d.message);
            }
            write_or_print(out, &res.output_content)?;
        }
        Commands::Transform {
            script,
            data,
            output_format,
            strict,
            out,
        } => {
            let output_format = OutputFormat::parse(&output_format)
                .ok_or_else(|| anyhow::anyhow!("unknown output format: {output_format}"))?;
            let script_src = fs::read_to_string(&script)
                .with_context(|| format!("failed to read {}", script.display()))?;
            let ctx = load_data_context(&data)?;

            if strict {
                let schema = infer_context_schema(&ctx);
                let ir = parse_dialect(&script_src, Dialect::Transform);
                let diags = validate_template_against_schema(&ir, &schema);
                let errs: Vec<_> = diags
                    .iter()
                    .filter(|d| d.severity == Severity::Error)
                    .collect();
                if !errs.is_empty() {
                    for e in errs {
                        eprintln!("[{}] {}", e.code, e.message);
                    }
                    bail!("strict validation failed");
                }
            }

            let res = render_report(
                &script_src,
                &ctx,
                &RenderOptions {
                    dialect: Dialect::Transform,
                    output_format,
                    generated_at: Some(chrono::Utc::now().to_rfc3339()),
                    wrap_standalone_html: false,
                    title: None,
                },
            )?;
            for d in &res.diagnostics {
                eprintln!("[{:?}:{}] {}", d.severity, d.code, d.message);
            }
            write_or_print(out, &res.output_content)?;
        }
        Commands::Convert {
            input,
            from,
            to,
            out,
        } => {
            let from_d =
                Dialect::parse(&from).ok_or_else(|| anyhow::anyhow!("unknown dialect: {from}"))?;
            let to_d =
                Dialect::parse(&to).ok_or_else(|| anyhow::anyhow!("unknown dialect: {to}"))?;
            let src = fs::read_to_string(&input)
                .with_context(|| format!("failed to read {}", input.display()))?;
            let res = transpile(&src, from_d, to_d);
            for d in &res.diagnostics {
                eprintln!("[{:?}:{}] {}", d.severity, d.code, d.message);
            }
            write_or_print(out, &res.source)?;
        }
        Commands::Validate {
            template,
            dialect,
            data,
        } => {
            let dialect = Dialect::parse(&dialect)
                .ok_or_else(|| anyhow::anyhow!("unknown dialect: {dialect}"))?;
            let src = fs::read_to_string(&template)?;
            let ctx = load_data_context(&data)?;
            let schema = infer_context_schema(&ctx);
            let ir = parse_dialect(&src, dialect);
            let diags = validate_template_against_schema(&ir, &schema);
            println!("{}", serde_json::to_string_pretty(&diags)?);
            if diags.iter().any(|d| d.severity == Severity::Error) {
                std::process::exit(1);
            }
        }
        Commands::Synthesize {
            data,
            dialect,
            output_format,
            out,
        } => {
            let dialect = Dialect::parse(&dialect)
                .ok_or_else(|| anyhow::anyhow!("unknown dialect: {dialect}"))?;
            let output_format = OutputFormat::parse(&output_format)
                .ok_or_else(|| anyhow::anyhow!("unknown output format: {output_format}"))?;
            let ctx = load_data_context(&data)?;
            let schema = infer_context_schema(&ctx);
            let tmpl = synthesize_starter_template(&schema, dialect, output_format);
            write_or_print(out, &tmpl)?;
        }
        Commands::Agent {
            data,
            prompt,
            model,
            dialect,
            output_format,
            schema_only,
            out,
        } => {
            let dialect = Dialect::parse(&dialect)
                .ok_or_else(|| anyhow::anyhow!("unknown dialect: {dialect}"))?;
            let output_format = OutputFormat::parse(&output_format)
                .ok_or_else(|| anyhow::anyhow!("unknown output format: {output_format}"))?;
            let ctx = load_data_context(&data)?;
            let template = run_agent_loop(
                AgentRequest {
                    prompt,
                    model,
                    dialect,
                    output_format,
                    context: ctx,
                    current_template: None,
                    schema_only,
                    max_iterations: 5,
                },
                |ev| match ev {
                    AgentEvent::Status { message } => eprintln!("• {message}"),
                    AgentEvent::ToolResult { summary, .. } => eprintln!("  ↳ {summary}"),
                    AgentEvent::Error { message } => eprintln!("! {message}"),
                    _ => {}
                },
            )
            .await?;
            write_or_print(out, &template)?;
        }
    }
    Ok(())
}

fn load_data_context(specs: &[String]) -> Result<DataContext> {
    let reg = InputRegistry::with_builtins();
    let mut ctx = DataContext::new();
    for spec in specs {
        let (name_override, path_str) = match spec.split_once('=') {
            Some((n, p)) => (Some(n.to_string()), p),
            None => (None, spec.as_str()),
        };
        let path = PathBuf::from(path_str);
        let content = fs::read_to_string(&path)
            .with_context(|| format!("failed to read data file {}", path.display()))?;
        let label = path
            .file_name()
            .and_then(|s| s.to_str())
            .unwrap_or(path_str);
        let ds = reg
            .ingest_str(
                &content,
                Some(label),
                &IngestOptions {
                    name: name_override,
                    ..Default::default()
                },
            )
            .map_err(|e| anyhow::anyhow!(e))?;
        ctx.add_dataset(ds);
    }
    Ok(ctx)
}

fn write_or_print(out: Option<PathBuf>, content: &str) -> Result<()> {
    if let Some(path) = out {
        fs::write(&path, content)
            .with_context(|| format!("failed to write {}", path.display()))?;
        eprintln!("Wrote {} ({} bytes)", path.display(), content.len());
    } else {
        print!("{content}");
    }
    Ok(())
}
