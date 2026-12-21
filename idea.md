Idea:

Nice UI with agentic tooling for creating data reports

data input -> schema inferrence -> template authoring -> data Binding + render -> output file creation

we want to support pluggably many input files: yaml, csv, json, sql query, html tables, etc
focus is on markdown and html output, but it probably doesn't matter much since we can add output renderers later
should support several major templating engines, and support an underlying model so we can just swap the template language at ill (we don't need the fancy features of any language, for now we can just not support those)
genai rust crate for agents. agents are not REQUIRED, but are central; autogenerates template from schema report and user requirements

Rust+Embedded Web UI w/ WASM+PWA app packaging option
monaco for template editor
Markdown2 for rendering
use genson-rs for schema inference?
