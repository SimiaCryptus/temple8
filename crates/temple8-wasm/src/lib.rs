use serde::Deserialize;
use std::alloc::{alloc, dealloc, Layout};
use std::cell::Cell;
use temple8_core::{DataContext, Dialect, OutputFormat};
use temple8_ingest::{IngestOptions, InputRegistry};
use temple8_ir::{
    parse_dialect, portable_filters, synthesize_starter_template, transpile,
    validate_template_against_schema,
};
use temple8_render::{render_report, RenderOptions};
use temple8_schema::infer_context_schema;

thread_local! {
    static LAST_OUT_LEN: Cell<usize> = const { Cell::new(0) };
}

#[no_mangle]
pub extern "C" fn temple8_alloc(len: usize) -> *mut u8 {
    if len == 0 {
        return std::ptr::null_mut();
    }
    let layout = Layout::from_size_align(len, 1).expect("valid layout");
    unsafe { alloc(layout) }
}

/// # Safety
/// `ptr` must have been allocated by `temple8_alloc` with the same `len`.
#[no_mangle]
pub unsafe extern "C" fn temple8_dealloc(ptr: *mut u8, len: usize) {
    if ptr.is_null() || len == 0 {
        return;
    }
    let layout = Layout::from_size_align(len, 1).expect("valid layout");
    dealloc(ptr, layout);
}

#[no_mangle]
pub extern "C" fn temple8_last_len() -> usize {
    LAST_OUT_LEN.with(|c| c.get())
}

fn read_input(ptr: *const u8, len: usize) -> String {
    if ptr.is_null() || len == 0 {
        return String::new();
    }
    let slice = unsafe { std::slice::from_raw_parts(ptr, len) };
    String::from_utf8_lossy(slice).into_owned()
}

fn write_output(bytes: &[u8]) -> *mut u8 {
    LAST_OUT_LEN.with(|c| c.set(bytes.len()));
    let ptr = temple8_alloc(bytes.len());
    if !ptr.is_null() {
        unsafe {
            std::ptr::copy_nonoverlapping(bytes.as_ptr(), ptr, bytes.len());
        }
    }
    ptr
}

fn write_json<T: serde::Serialize>(val: &T) -> *mut u8 {
    let bytes = serde_json::to_vec(val)
        .unwrap_or_else(|e| format!(r#"{{"error":"serialization failed: {e}"}}"#).into_bytes());
    write_output(&bytes)
}

fn write_error(msg: &str) -> *mut u8 {
    write_json(&serde_json::json!({ "error": msg }))
}

#[derive(Deserialize)]
struct IngestRequest {
    content: String,
    source_label: Option<String>,
    #[serde(default)]
    options: IngestOptions,
}

#[no_mangle]
pub extern "C" fn temple8_ingest(ptr: *const u8, len: usize) -> *mut u8 {
    let raw = read_input(ptr, len);
    match serde_json::from_str::<IngestRequest>(&raw) {
        Ok(req) => {
            let reg = InputRegistry::with_builtins();
            match reg.ingest_str(&req.content, req.source_label.as_deref(), &req.options) {
                Ok(ds) => write_json(&ds),
                Err(e) => write_error(&e.to_string()),
            }
        }
        Err(e) => write_error(&format!("invalid IngestRequest JSON: {e}")),
    }
}

#[no_mangle]
pub extern "C" fn temple8_infer(ptr: *const u8, len: usize) -> *mut u8 {
    let raw = read_input(ptr, len);
    match serde_json::from_str::<DataContext>(&raw) {
        Ok(ctx) => {
            let report = infer_context_schema(&ctx);
            write_json(&report)
        }
        Err(e) => write_error(&format!("invalid DataContext JSON: {e}")),
    }
}

#[derive(Deserialize)]
struct ValidateRequest {
    template: String,
    dialect: Dialect,
    context: DataContext,
}

#[no_mangle]
pub extern "C" fn temple8_validate(ptr: *const u8, len: usize) -> *mut u8 {
    let raw = read_input(ptr, len);
    match serde_json::from_str::<ValidateRequest>(&raw) {
        Ok(req) => {
            let schema = infer_context_schema(&req.context);
            let ir = parse_dialect(&req.template, req.dialect);
            let diagnostics = validate_template_against_schema(&ir, &schema);
            write_json(&serde_json::json!({
                "diagnostics": diagnostics,
                "ir": ir,
            }))
        }
        Err(e) => write_error(&format!("invalid ValidateRequest JSON: {e}")),
    }
}

#[derive(Deserialize)]
struct TranspileRequest {
    template: String,
    from: Dialect,
    to: Dialect,
}

#[no_mangle]
pub extern "C" fn temple8_transpile(ptr: *const u8, len: usize) -> *mut u8 {
    let raw = read_input(ptr, len);
    match serde_json::from_str::<TranspileRequest>(&raw) {
        Ok(req) => {
            let res = transpile(&req.template, req.from, req.to);
            write_json(&res)
        }
        Err(e) => write_error(&format!("invalid TranspileRequest JSON: {e}")),
    }
}

#[derive(Deserialize)]
struct SynthesizeRequest {
    context: DataContext,
    dialect: Dialect,
    output_format: OutputFormat,
}

#[no_mangle]
pub extern "C" fn temple8_synthesize(ptr: *const u8, len: usize) -> *mut u8 {
    let raw = read_input(ptr, len);
    match serde_json::from_str::<SynthesizeRequest>(&raw) {
        Ok(req) => {
            let schema = infer_context_schema(&req.context);
            let template = synthesize_starter_template(&schema, req.dialect, req.output_format);
            write_json(&serde_json::json!({ "template": template }))
        }
        Err(e) => write_error(&format!("invalid SynthesizeRequest JSON: {e}")),
    }
}

#[derive(Deserialize)]
struct RenderRequest {
    template: String,
    context: DataContext,
    options: RenderOptions,
}

#[no_mangle]
pub extern "C" fn temple8_render(ptr: *const u8, len: usize) -> *mut u8 {
    let raw = read_input(ptr, len);
    match serde_json::from_str::<RenderRequest>(&raw) {
        Ok(req) => match render_report(&req.template, &req.context, &req.options) {
            Ok(res) => write_json(&res),
            Err(e) => write_error(&e.to_string()),
        },
        Err(e) => write_error(&format!("invalid RenderRequest JSON: {e}")),
    }
}

#[no_mangle]
pub extern "C" fn temple8_filters() -> *mut u8 {
    write_json(&portable_filters())
}
