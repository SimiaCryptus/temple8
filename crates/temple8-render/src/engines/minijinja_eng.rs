use crate::filter_ops::apply_filter;
use crate::RenderError;
use minijinja::{Environment, Value as MjValue};
use serde_json::Value;
use temple8_core::Dialect;

fn to_json(v: &MjValue) -> Value {
    serde_json::to_value(v).unwrap_or(Value::Null)
}

fn from_json(v: Value) -> MjValue {
    MjValue::from_serialize(&v)
}

pub fn render(template: &str, binding: &Value) -> Result<String, RenderError> {
    let mut env = Environment::new();
    env.set_auto_escape_callback(|_| minijinja::AutoEscape::None);

    // Register Temple8 portable filter stdlib
    for name in [
        "upper",
        "lower",
        "title",
        "trim",
        "truncate",
        "default",
        "escape_md",
        "escape_html",
        "round",
        "number",
        "currency",
        "percent",
        "length",
        "first",
        "last",
        "join",
        "sort_by",
        "reverse",
        "take",
        "sum",
        "avg",
        "min",
        "max",
        "json",
        "json_pretty",
    ] {
        let fname = name;
        env.add_filter(
            fname,
            move |val: MjValue, rest: minijinja::value::Rest<MjValue>| -> MjValue {
                let input = to_json(&val);
                let args: Vec<Value> = rest.0.iter().map(to_json).collect();
                from_json(apply_filter(fname, &input, &args))
            },
        );
    }

    env.add_template("report", template)
        .map_err(|e| RenderError::Engine {
            dialect: Dialect::Jinja,
            message: e.to_string(),
        })?;
    let tmpl = env.get_template("report").map_err(|e| RenderError::Engine {
        dialect: Dialect::Jinja,
        message: e.to_string(),
    })?;
    tmpl.render(binding).map_err(|e| RenderError::Engine {
        dialect: Dialect::Jinja,
        message: e.to_string(),
    })
}
