import type { Dialect, OutputFormat } from "../types";

export interface SamplePreset {
  id: string;
  label: string;
  title: string;
  dialect?: Dialect;
  outputFormat?: OutputFormat;
  sources: { name: string; label: string; format: string; content: string }[];
  template: string;
}

export const SAMPLE_PRESETS: SamplePreset[] = [
  {
    id: "q4-sales",
    label: "Q4 Regional Sales (CSV + YAML)",
    title: "Q4 Regional Sales Performance",
    sources: [
      {
        name: "sales",
        label: "q4_sales.csv",
        format: "csv",
        content: `region,rep,deals,revenue,margin,closed_date,notes
North America,Elena Vance,18,142500.00,0.34,2026-10-18,Enterprise renewal
Europe,Marcus Chen,14,118200.50,0.31,2026-10-29,Strong DACH pipeline
Asia Pacific,Sora Takahashi,12,96400.00,0.29,2026-11-05,New partner channel
North America,Devon Brooks,11,88750.25,0.36,2026-11-19,
Europe,Claire Moreau,9,74300.00,0.28,2026-11-28,Mid-market expansion
Latin America,Mateo Silva,8,61900.75,0.33,2026-12-06,First annual contract
Asia Pacific,Priya Nair,10,84150.00,0.32,2026-12-14,Multi-year upsell`,
      },
      {
        name: "targets",
        label: "targets.yaml",
        format: "yaml",
        content: `quarter: Q4 2026
revenue_goal: 650000
owner: Revenue Operations
status: On Track`,
      },
    ],
    template: `# {{ _meta.title }}

> **Quarter:** {{ targets.quarter }} · **Owner:** {{ targets.owner }} · **Status:** {{ targets.status }}

## Executive Summary

- **Total Deals Closed:** {{ sales | sum("deals") | number(0) }}
- **Total Revenue:** {{ sales | sum("revenue") | currency("$") }} (Goal: {{ targets.revenue_goal | currency("$") }})
- **Average Deal Revenue:** {{ sales | avg("revenue") | currency("$") }}
- **Average Margin:** {{ sales | avg("margin") | percent(1) }}

## Revenue by Region

<<<CHART type="application/vnd.vegalite.v5+json" title="Q4 Revenue by Region"
{
  "$schema": "https://vega.github.io/schema/vega-lite/v5.json",
  "data": { "values": {{ sales | json }} },
  "mark": { "type": "bar", "cornerRadiusTopLeft": 4, "cornerRadiusTopRight": 4 },
  "encoding": {
    "x": { "field": "region", "type": "nominal", "title": "Region" },
    "y": { "aggregate": "sum", "field": "revenue", "type": "quantitative", "title": "Revenue (USD)" },
    "color": { "field": "region", "type": "nominal", "legend": null }
  }
}
CHART

## Rep Leaderboard (Sorted by Revenue)

| Rep | Region | Deals | Revenue | Margin | Closed | Notes |
| --- | --- | ---: | ---: | ---: | --- | --- |
{% for row in sales | sort_by("revenue") | reverse %}| {{ row.rep | escape_md }} | {{ row.region }} | {{ row.deals }} | {{ row.revenue | currency("$") }} | {{ row.margin | percent(1) }} | {{ row.closed_date }} | {{ row.notes | default("—") | escape_md }} |
{% else %}_No sales records found._
{% endfor %}
`,
  },
  {
    id: "service-slo",
    label: "Service SLO Matrix (HTML Table)",
    title: "Production Service SLO Report",
    sources: [
      {
        name: "services",
        label: "slo_table.html",
        format: "html-table",
        content: `<table>
  <caption>Production Services</caption>
  <thead>
    <tr><th>service</th><th>tier</th><th>availability</th><th>p95_ms</th><th>incidents</th></tr>
  </thead>
  <tbody>
    <tr><td>auth-gateway</td><td>tier-1</td><td>0.9998</td><td>42</td><td>0</td></tr>
    <tr><td>billing-api</td><td>tier-1</td><td>0.9994</td><td>118</td><td>1</td></tr>
    <tr><td>search-index</td><td>tier-2</td><td>0.9985</td><td>205</td><td>2</td></tr>
    <tr><td>report-worker</td><td>tier-2</td><td>0.9991</td><td>89</td><td>0</td></tr>
  </tbody>
</table>`,
      },
    ],
    template: `# {{ _meta.title }}

Monitoring **{{ services | length }}** production services with an average P95 latency of **{{ services | avg("p95_ms") | round(1) }} ms**.

| Service | Tier | Availability | P95 Latency (ms) | Incidents |
| --- | --- | ---: | ---: | ---: |
{% for svc in services | sort_by("p95_ms") | reverse %}| \`{{ svc.service }}\` | {{ svc.tier | upper }} | {{ svc.availability | percent(2) }} | {{ svc.p95_ms | number(0) }} | {{ svc.incidents }} |
{% endfor %}
`,
  },
  {
    id: "release-metrics",
    label: "Release Changelog (JSON)",
    title: "Release Readiness Brief",
    sources: [
      {
        name: "release",
        label: "release.json",
        format: "json",
        content: JSON.stringify(
          {
            version: "2.4.0",
            codename: "Athena",
            date: "2026-12-21",
            checks: [
              { suite: "Rust Unit Tests", passed: 148, failed: 0, duration_s: 4.2 },
              { suite: "WASM Parity Suite", passed: 36, failed: 0, duration_s: 2.8 },
              { suite: "Playwright E2E", passed: 24, failed: 0, duration_s: 19.5 },
            ],
          },
          null,
          2,
        ),
      },
    ],
    template: `# Release {{ release.version }} ("{{ release.codename }}")

- **Target Date:** {{ release.date }}
- **Total Passing Tests:** {{ release.checks | sum("passed") | number(0) }}
- **Total Failures:** {{ release.checks | sum("failed") | number(0) }}

| Test Suite | Passed | Failed | Duration (s) |
| --- | ---: | ---: | ---: |
{% for c in release.checks %}| {{ c.suite }} | {{ c.passed }} | {{ c.failed }} | {{ c.duration_s | number(1) }} |
{% endfor %}
`,
  },
  {
    id: "sales-etl-json",
    label: "Sales ETL Transform (DSL → JSON/YAML)",
    title: "Q4 Sales Rollup (Structured Data)",
    dialect: "transform",
    outputFormat: "json",
    sources: [
      {
        name: "sales",
        label: "q4_sales.csv",
        format: "csv",
        content: `region,rep,deals,revenue,margin,closed_date,notes
North America,Elena Vance,18,142500.00,0.34,2026-10-18,Enterprise renewal
Europe,Marcus Chen,14,118200.50,0.31,2026-10-29,Strong DACH pipeline
Asia Pacific,Sora Takahashi,12,96400.00,0.29,2026-11-05,New partner channel
North America,Devon Brooks,11,88750.25,0.36,2026-11-19,
Europe,Claire Moreau,9,74300.00,0.28,2026-11-28,Mid-market expansion
Latin America,Mateo Silva,8,61900.75,0.33,2026-12-06,First annual contract
Asia Pacific,Priya Nair,10,84150.00,0.32,2026-12-14,Multi-year upsell`,
      },
      {
        name: "targets",
        label: "targets.yaml",
        format: "yaml",
        content: `quarter: Q4 2026
revenue_goal: 650000
owner: Revenue Operations
status: On Track`,
      },
    ],
    template: `// Temple8 Data Transformation DSL (t8x)
// Switch Output Format (JSON / YAML / TOML) to serialize without changing code!
let total_rev = sales | sum("revenue") | round(2);
let by_region = sales | group_by("region");
let ranked = sales | sort_by("revenue") | reverse;

{
  quarter: targets.quarter,
  owner: targets.owner,
  summary: {
    total_deals: sales | sum("deals"),
    total_revenue: total_rev,
    goal: targets.revenue_goal,
    goal_met: total_rev >= targets.revenue_goal,
    avg_margin_pct: (sales | avg("margin") * 100) | round(1)
  },
  regions: [for g in by_region => {
    region: g.key,
    rep_count: g.count,
    deals: g.items | sum("deals"),
    revenue: g.items | sum("revenue") | round(2)
  }] | sort_by("revenue") | reverse,
  top_reps: [for r, idx in ranked if r.revenue >= 85000 => {
    rank: idx + 1,
    rep: r.rep,
    region: r.region,
    revenue: r.revenue,
    tier: if r.revenue >= 110000 then "platinum" else "gold",
    notes: r.notes ?? "none"
  }]
}
`,
  },
  {
    id: "sales-csv-export",
    label: "Sales Flat Projection (DSL → CSV/NDJSON)",
    title: "Normalized Sales Export",
    dialect: "transform",
    outputFormat: "csv",
    sources: [
      {
        name: "sales",
        label: "q4_sales.csv",
        format: "csv",
        content: `region,rep,deals,revenue,margin,closed_date,notes
North America,Elena Vance,18,142500.00,0.34,2026-10-18,Enterprise renewal
Europe,Marcus Chen,14,118200.50,0.31,2026-10-29,Strong DACH pipeline
Asia Pacific,Sora Takahashi,12,96400.00,0.29,2026-11-05,New partner channel
North America,Devon Brooks,11,88750.25,0.36,2026-11-19,
Europe,Claire Moreau,9,74300.00,0.28,2026-11-28,Mid-market expansion
Latin America,Mateo Silva,8,61900.75,0.33,2026-12-06,First annual contract
Asia Pacific,Priya Nair,10,84150.00,0.32,2026-12-14,Multi-year upsell`,
      },
    ],
    template: `// Return a flat array of objects for clean CSV or NDJSON output
[for r, i in sales | sort_by("revenue") | reverse => {
  rank: i + 1,
  ...r | pick("rep", "region", "deals", "revenue"),
  margin_pct: (r.margin * 100) | round(1),
  avg_deal_size: (r.revenue / r.deals) | round(2),
  tier: if r.revenue >= 110000 then "platinum" else if r.revenue >= 85000 then "gold" else "standard",
  notes: r.notes ?? ""
}]
`,
  },
];
