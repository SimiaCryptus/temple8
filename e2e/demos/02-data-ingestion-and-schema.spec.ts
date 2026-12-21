import { expect, test } from "@playwright/test";
import {
  defineEpisode,
  demoClick,
  demoFill,
  demoSelect,
  showIntroSplash,
  showOutroSplash,
} from "../fixtures/demoHarness";

const NARRATION = {
  intro: "Temple8 also runs 100 percent client-side as a standalone WebAssembly PWA. On launch, it loads a multi-source Q4 sales report combining CSV rows and YAML targets.",
  addOpen: "You can ingest additional data sources at any time—JSON, NDJSON, YAML, CSV, TOML, or even raw HTML tables.",
  ingestHtml: "Let's paste a small HTML table of regional notes and ingest it. Temple8 extracts the table headers and cells automatically and updates the Schema Explorer.",
  presets: "You can also switch between built-in presets like the Production Service SLO HTML Table or Release Changelog JSON to explore different report layouts.",
} as const;

defineEpisode(
  test,
  {
    slug: "02-data-ingestion-and-schema",
    title: "Episode 2 — Pluggable Data Ingestion & Schema Explorer",
    testTitle: "Episode 2: Multi-source ingestion, HTML table extraction, and Schema Explorer",
    narrationLines: Object.values(NARRATION),
  },
  async ({ page, demo, narrator, timeline, appUrl, paced }) => {
    await showIntroSplash(page, narrator, {
      badge: "Episode 2",
      title: "Data Ingestion & Schema Explorer",
      subtitle:
        "Combine CSV, YAML, JSON, TOML, and HTML tables into one unified schema-aware report context.",
      commands: ["Standalone WASM PWA", "HTML <table> Extractor", "JSON Schema Draft 2020-12"],
    });

    await page.goto(appUrl);
    await expect(page.getByText("Data Sources (2)")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText("Inferred Schema Explorer")).toBeVisible();

    await narrator.say(page, NARRATION.intro);
    timeline.mark("initial-studio");
    await demo.capture(
      page,
      "initial-studio",
      "Standalone WASM studio loaded with multi-source CSV + YAML datasets and live Markdown2 preview.",
    );

    await narrator.speakDuring(page, NARRATION.addOpen, async () => {
      await demoClick(page, page.getByRole("button", { name: "Add", exact: true }), { paced });
    });

    await narrator.speakDuring(page, NARRATION.ingestHtml, async () => {
      await demoFill(page, page.getByPlaceholder("Binding name"), "region_notes", { paced });
      await demoSelect(
        page,
        page.getByRole("main").getByRole("combobox"),
        "html-table",
        { paced },
      );
      await demoFill(
        page,
        page.getByPlaceholder("Paste CSV, JSON, YAML, HTML <table>, or TOML..."),
        "<table><tr><th>region</th><th>highlight</th></tr><tr><td>North America</td><td>Record renewal rate</td></tr></table>",
        { paced },
      );
      await demoClick(page, page.getByRole("button", { name: "Ingest", exact: true }), { paced });
      await expect(page.getByText("Data Sources (3)")).toBeVisible({ timeout: 10_000 });
    });
    timeline.mark("html-table-ingested");
    await demo.capture(
      page,
      "html-table-ingested",
      "HTML table parsed into a third named dataset and added to the Inferred Schema Explorer.",
    );

    await narrator.speakDuring(page, NARRATION.presets, async () => {
      await demoSelect(page, page.getByLabel("Load sample preset"), "service-slo", { paced });
      await expect(page.getByText("auth-gateway").first()).toBeVisible({ timeout: 10_000 });
    });
    timeline.mark("service-slo-preset");
    await demo.capture(
      page,
      "service-slo-preset",
      "Production Service SLO HTML table preset rendered live in Markdown2.",
    );

    await showOutroSplash(page, narrator);
  },
);
