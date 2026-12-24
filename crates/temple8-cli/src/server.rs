use anyhow::Result;
use axum::extract::Json;
use axum::http::{header, Method, StatusCode, Uri};
use axum::response::sse::{Event, KeepAlive, Sse};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::Router;
use futures::stream::Stream;
use serde::Deserialize;
use serde_json::json;
use std::convert::Infallible;
use std::net::SocketAddr;
use std::path::PathBuf;
use temple8_agent::{discover_providers, run_agent_loop, AgentEvent, AgentRequest};
use temple8_core::{DataContext, Dialect, OutputFormat};
use temple8_ingest::sql_native::ingest_sqlite_query;
use temple8_ingest::{IngestOptions, InputRegistry};
use temple8_ir::{
    parse_dialect, portable_filters, synthesize_starter_template, transpile,
    validate_template_against_schema,
};
use temple8_render::{render_report, RenderOptions};
use temple8_schema::infer_context_schema;
use tokio_stream::wrappers::ReceiverStream;
use tokio_stream::StreamExt;
use tower_http::cors::{Any, CorsLayer};

include!(concat!(env!("OUT_DIR"), "/temple8_assets.rs"));

pub async fn run_server(host: &str, port: u16) -> Result<()> {
    let cors = CorsLayer::new()
        .allow_origin(Any)
        .allow_methods([Method::GET, Method::POST, Method::OPTIONS])
        .allow_headers([header::CONTENT_TYPE, header::ACCEPT]);

    let app = Router::new()
        .route("/api/health", get(api_health))
        .route("/api/filters", get(api_filters))
        .route("/api/agent/providers", get(api_providers))
        .route("/api/ingest", post(api_ingest))
        .route("/api/ingest/sqlite", post(api_ingest_sqlite))
        .route("/api/schema/infer", post(api_infer))
        .route("/api/template/validate", post(api_validate))
        .route("/api/template/convert", post(api_convert))
        .route("/api/template/synthesize", post(api_synthesize))
        .route("/api/render", post(api_render))
        .route("/api/agent/stream", post(api_agent_stream))
        .fallback(serve_embedded_ui)
        .layer(cors);

    let addr: SocketAddr = format!("{host}:{port}").parse()?;
    tracing::info!(
        "Temple8 studio listening on http://{addr} (embedded UI: {EMBEDDED_UI_AVAILABLE})"
    );
    let listener = tokio::net::TcpListener::bind(addr).await?;
    axum::serve(listener, app).await?;
    Ok(())
}

async fn api_health() -> impl IntoResponse {
    Json(json!({
        "status": "ok",
        "version": env!("CARGO_PKG_VERSION"),
        "mode": "local-rust",
        "embedded_ui": EMBEDDED_UI_AVAILABLE,
        "capabilities": {
            "sqlite_native": true,
            "genai_agent": true,
            "dialects": ["jinja", "handlebars", "liquid", "mustache", "transform"],
            "outputs": ["markdown2", "html", "text", "json", "ndjson", "yaml", "csv", "toml"]
        }
    }))
}

async fn api_filters() -> impl IntoResponse {
    Json(portable_filters())
}

async fn api_providers() -> impl IntoResponse {
    Json(discover_providers())
}

#[derive(Deserialize)]
struct IngestPayload {
    content: String,
    source_label: Option<String>,
    #[serde(default)]
    options: IngestOptions,
}

async fn api_ingest(Json(req): Json<IngestPayload>) -> Response {
    let reg = InputRegistry::with_builtins();
    match reg.ingest_str(&req.content, req.source_label.as_deref(), &req.options) {
        Ok(ds) => Json(ds).into_response(),
        Err(e) => (
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": e.to_string() })),
        )
            .into_response(),
    }
}

#[derive(Deserialize)]
struct SqlitePayload {
    db_path: String,
    query: String,
    name: Option<String>,
}

async fn api_ingest_sqlite(Json(req): Json<SqlitePayload>) -> Response {
    let path = PathBuf::from(&req.db_path);
    match ingest_sqlite_query(&path, &req.query, req.name.as_deref()) {
        Ok(ds) => Json(ds).into_response(),
        Err(e) => (
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": e.to_string() })),
        )
            .into_response(),
    }
}

async fn api_infer(Json(ctx): Json<DataContext>) -> impl IntoResponse {
    Json(infer_context_schema(&ctx))
}

#[derive(Deserialize)]
struct ValidatePayload {
    template: String,
    dialect: Dialect,
    context: DataContext,
}

async fn api_validate(Json(req): Json<ValidatePayload>) -> impl IntoResponse {
    let schema = infer_context_schema(&req.context);
    let ir = parse_dialect(&req.template, req.dialect);
    let diagnostics = validate_template_against_schema(&ir, &schema);
    Json(json!({ "diagnostics": diagnostics, "ir": ir }))
}

#[derive(Deserialize)]
struct ConvertPayload {
    template: String,
    from: Dialect,
    to: Dialect,
}

async fn api_convert(Json(req): Json<ConvertPayload>) -> impl IntoResponse {
    Json(transpile(&req.template, req.from, req.to))
}

#[derive(Deserialize)]
struct SynthesizePayload {
    context: DataContext,
    dialect: Dialect,
    output_format: OutputFormat,
}

async fn api_synthesize(Json(req): Json<SynthesizePayload>) -> impl IntoResponse {
    let schema = infer_context_schema(&req.context);
    let template = synthesize_starter_template(&schema, req.dialect, req.output_format);
    Json(json!({ "template": template }))
}

#[derive(Deserialize)]
struct RenderPayload {
    template: String,
    context: DataContext,
    options: RenderOptions,
}

async fn api_render(Json(mut req): Json<RenderPayload>) -> Response {
    if req.options.generated_at.is_none() {
        req.options.generated_at = Some(chrono::Utc::now().to_rfc3339());
    }
    match render_report(&req.template, &req.context, &req.options) {
        Ok(res) => Json(res).into_response(),
        Err(e) => (
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": e.to_string() })),
        )
            .into_response(),
    }
}

async fn api_agent_stream(
    Json(req): Json<AgentRequest>,
) -> Sse<impl Stream<Item = Result<Event, Infallible>>> {
    let (tx, rx) = tokio::sync::mpsc::channel::<AgentEvent>(32);

    tokio::spawn(async move {
        let tx_ev = tx.clone();
        let result = run_agent_loop(req, move |ev| {
            let _ = tx_ev.try_send(ev);
        })
        .await;
        if let Err(err) = result {
            let _ = tx
                .send(AgentEvent::Error {
                    message: format!("{err:#}"),
                })
                .await;
            let _ = tx.send(AgentEvent::Done).await;
        }
    });

    let stream = ReceiverStream::new(rx).map(|ev| {
        let payload = serde_json::to_string(&ev).unwrap_or_else(|_| r#"{"type":"error"}"#.into());
        Ok(Event::default().data(payload))
    });

    Sse::new(stream).keep_alive(KeepAlive::default())
}

async fn serve_embedded_ui(uri: Uri) -> Response {
    let raw_path = uri.path();
    let lookup_path = if raw_path == "/" {
        "/index.html"
    } else {
        raw_path
    };

    if let Some((mime, bytes)) = lookup_embedded_asset(lookup_path) {
        return ([(header::CONTENT_TYPE, mime)], bytes).into_response();
    }
    if let Some((mime, bytes)) = lookup_embedded_asset("/index.html") {
        return ([(header::CONTENT_TYPE, mime)], bytes).into_response();
    }
    (
        StatusCode::SERVICE_UNAVAILABLE,
        [(header::CONTENT_TYPE, "text/plain; charset=utf-8")],
        "Temple8 local API is running, but the embedded Web UI is not built. Run `npm run build:server && cargo build` to embed it.",
    )
        .into_response()
}
