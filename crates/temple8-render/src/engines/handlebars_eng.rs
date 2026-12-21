use crate::filter_ops::{apply_filter, val_to_f64, val_to_string};
use crate::RenderError;
use handlebars::{
    Context, Handlebars, Helper, HelperDef, HelperResult, Output, RenderContext, RenderError as HbsErr,
    ScopedJson,
};
use serde_json::Value;
use temple8_core::Dialect;

struct PortableFilterHelper {
    name: &'static str,
}

impl HelperDef for PortableFilterHelper {
    fn call_inner<'reg: 'rc, 'rc>(
        &self,
        h: &Helper<'rc>,
        _: &'reg Handlebars<'reg>,
        _: &'rc Context,
        _: &mut RenderContext<'reg, 'rc>,
    ) -> Result<ScopedJson<'rc>, HbsErr> {
        let params = h.params();
        let input = params
            .first()
            .map(|p| p.value().clone())
            .unwrap_or(Value::Null);
        let args: Vec<Value> = params.iter().skip(1).map(|p| p.value().clone()).collect();
        let res = apply_filter(self.name, &input, &args);
        Ok(ScopedJson::Derived(res))
    }

    fn call<'reg: 'rc, 'rc>(
        &self,
        h: &Helper<'rc>,
        r: &'reg Handlebars<'reg>,
        ctx: &'rc Context,
        rc: &mut RenderContext<'reg, 'rc>,
        out: &mut dyn Output,
    ) -> HelperResult {
        let val = self.call_inner(h, r, ctx, rc)?;
        out.write(&val_to_string(val.as_json()))?;
        Ok(())
    }
}

struct BinaryOpHelper {
    op: &'static str,
}

impl HelperDef for BinaryOpHelper {
    fn call_inner<'reg: 'rc, 'rc>(
        &self,
        h: &Helper<'rc>,
        _: &'reg Handlebars<'reg>,
        _: &'rc Context,
        _: &mut RenderContext<'reg, 'rc>,
    ) -> Result<ScopedJson<'rc>, HbsErr> {
        let a = h.param(0).map(|p| p.value()).unwrap_or(&Value::Null);
        let b = h.param(1).map(|p| p.value()).unwrap_or(&Value::Null);
        let res = match self.op {
            "eq" => Value::Bool(a == b || val_to_string(a) == val_to_string(b)),
            "ne" => Value::Bool(a != b && val_to_string(a) != val_to_string(b)),
            "lt" => Value::Bool(val_to_f64(a).unwrap_or(0.0) < val_to_f64(b).unwrap_or(0.0)),
            "lte" => Value::Bool(val_to_f64(a).unwrap_or(0.0) <= val_to_f64(b).unwrap_or(0.0)),
            "gt" => Value::Bool(val_to_f64(a).unwrap_or(0.0) > val_to_f64(b).unwrap_or(0.0)),
            "gte" => Value::Bool(val_to_f64(a).unwrap_or(0.0) >= val_to_f64(b).unwrap_or(0.0)),
            "and" => Value::Bool(is_truthy(a) && is_truthy(b)),
            "or" => Value::Bool(is_truthy(a) || is_truthy(b)),
            "not" => Value::Bool(!is_truthy(a)),
            "add" => Value::from(val_to_f64(a).unwrap_or(0.0) + val_to_f64(b).unwrap_or(0.0)),
            "sub" => Value::from(val_to_f64(a).unwrap_or(0.0) - val_to_f64(b).unwrap_or(0.0)),
            "mul" => Value::from(val_to_f64(a).unwrap_or(0.0) * val_to_f64(b).unwrap_or(0.0)),
            "div" => {
                let denom = val_to_f64(b).unwrap_or(0.0);
                if denom == 0.0 {
                    Value::from(0.0)
                } else {
                    Value::from(val_to_f64(a).unwrap_or(0.0) / denom)
                }
            }
            _ => Value::Null,
        };
        Ok(ScopedJson::Derived(res))
    }
}

fn is_truthy(v: &Value) -> bool {
    match v {
        Value::Null => false,
        Value::Bool(b) => *b,
        Value::Number(n) => n.as_f64().is_some_and(|f| f != 0.0),
        Value::String(s) => !s.is_empty(),
        Value::Array(a) => !a.is_empty(),
        Value::Object(m) => !m.is_empty(),
    }
}

pub fn render(template: &str, binding: &Value) -> Result<String, RenderError> {
    let mut reg = Handlebars::new();
    reg.register_escape_fn(handlebars::no_escape);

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
        reg.register_helper(name, Box::new(PortableFilterHelper { name }));
    }

    for op in [
        "eq", "ne", "lt", "lte", "gt", "gte", "and", "or", "not", "add", "sub", "mul", "div",
    ] {
        reg.register_helper(op, Box::new(BinaryOpHelper { op }));
    }

    reg.render_template(template, binding)
        .map_err(|e| RenderError::Engine {
            dialect: Dialect::Handlebars,
            message: e.to_string(),
        })
}
