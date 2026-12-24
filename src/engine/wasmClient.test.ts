import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { WasmTemple8Client } from "./wasmClient";

const wasmPath = resolve(process.cwd(), "public", "temple8.wasm");

describe("WasmTemple8Client", () => {
  const client = WasmTemple8Client.fromBytes(readFileSync(wasmPath));

  it("ingests CSV, infers schema, validates, and renders Jinja2 to Markdown2", async () => {
    const csv = "region,rep,revenue\nNorth America,Ava,42000\nEurope,Liam,38500\n";
    const ds = await client.ingest(csv, "sales.csv");
    expect(ds.name).toBe("sales");
    expect(ds.row_count).toBe(2);

    const ctx = { datasets: [ds], title: "Q4 Sales" };
    const report = await client.infer(ctx);
    expect(report.markdown_summary).toContain("sales");
    expect(report.markdown_summary).toContain("revenue");

    const template =
      '# {{ _meta.title }}\nTotal: {{ sales | sum("revenue") | currency("$") }}';
    const val = await client.validate(template, "jinja", ctx);
    expect(val.diagnostics.filter((d) => d.severity === "error")).toHaveLength(0);

    const rendered = await client.render(template, ctx, {
      dialect: "jinja",
      output_format: "markdown2",
      title: "Q4 Sales",
    });
    expect(rendered.output_content).toContain("# Q4 Sales");
    expect(rendered.output_content).toContain("$80,500.00");
  });

  it("executes Transform DSL (.t8x) and emits structured JSON", async () => {
    const ds = await client.ingest(
      JSON.stringify([
        { region: "East", revenue: 100 },
        { region: "West", revenue: 250 },
      ]),
      "sales.json",
    );
    const ctx = { datasets: [ds], title: "Rollup" };
    const script = `let total = sales | sum("revenue");\n{ count: sales | length, total: total }`;
    const rendered = await client.render(script, ctx, {
      dialect: "transform",
      output_format: "json",
    });
    const parsed = JSON.parse(rendered.output_content) as { count: number; total: number };
    expect(parsed).toEqual({ count: 2, total: 350 });
  });

  it("exposes all portable filters", async () => {
    const filters = await client.filters();
    expect(filters.length).toBeGreaterThanOrEqual(40);
    expect(filters.some((f) => f.name === "group_by")).toBe(true);
    expect(filters.some((f) => f.name === "currency")).toBe(true);
  });
});
