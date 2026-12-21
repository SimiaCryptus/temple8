import { expect, test } from "@playwright/test";
import {
  defineEpisode,
  demoClick,
  demoSelect,
  showIntroSplash,
  showOutroSplash,
} from "../fixtures/demoHarness";

const NARRATION = {
  intro: "Temple8 decouples your report from any single template language using its portable intermediate representation, t8ir.",
  handlebars: "Watch as we switch the dialect from Jinja2 to Handlebars. Temple8 transpiles the template live and re-renders the exact same Markdown2 report.",
  liquid: "Switching to Liquid updates filters and loops automatically while preserving identical output.",
  mustache: "If a target dialect like Mustache does not support filters, Temple8 surfaces an explicit portability warning instead of silently dropping logic.",
  outputs: "Finally, switch between rendered Markdown2, Raw Source, standalone HTML preview, and color themes at any time.",
} as const;

defineEpisode(
  test,
  {
    slug: "03-portable-dialects-and-markdown2",
    title: "Episode 3 — Portable Template Dialects & Live Outputs",
    testTitle: "Episode 3: Live Jinja2 -> Handlebars -> Liquid -> Mustache swapping and output modes",
    narrationLines: Object.values(NARRATION),
  },
  async ({ page, demo, narrator, timeline, appUrl, paced }) => {
    await showIntroSplash(page, narrator, {
      badge: "Episode 3",
      title: "Portable Template IR & Outputs",
      subtitle:
        "Swap between Jinja2, Handlebars, Liquid, and Mustache at will with live Markdown2 and HTML previews.",
      commands: ["Jinja2 ⇄ Handlebars ⇄ Liquid", "Portability Warnings", "Markdown2 & HTML"],
    });

    await page.goto(appUrl);
    await expect(page.getByText("Data Sources (2)")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText("Elena Vance").first()).toBeVisible({ timeout: 15_000 });

    await narrator.say(page, NARRATION.intro);

    await narrator.speakDuring(page, NARRATION.handlebars, async () => {
      await demoSelect(page, page.getByLabel("Template dialect"), "handlebars", { paced });
      await expect(page.getByText("Elena Vance").first()).toBeVisible({ timeout: 10_000 });
    });
    timeline.mark("dialect-handlebars");
    await demo.capture(
      page,
      "dialect-handlebars",
      "Live Jinja2-to-Handlebars transpilation with identical Markdown2 output.",
    );

    await narrator.speakDuring(page, NARRATION.liquid, async () => {
      await demoSelect(page, page.getByLabel("Template dialect"), "liquid", { paced });
      await expect(page.getByText("Elena Vance").first()).toBeVisible({ timeout: 10_000 });
    });
    timeline.mark("dialect-liquid");
    await demo.capture(
      page,
      "dialect-liquid",
      "Transpiled to Liquid syntax while preserving all portable filter outputs.",
    );

    await narrator.speakDuring(page, NARRATION.mustache, async () => {
      await demoSelect(page, page.getByLabel("Template dialect"), "mustache", { paced });
      await expect(page.getByText(/Dialect swap note:/)).toBeVisible({ timeout: 10_000 });
    });
    timeline.mark("dialect-mustache-warning");
    await demo.capture(
      page,
      "dialect-mustache-warning",
      "Explicit Portability Report banner flagging Mustache filter limitations.",
    );

    await narrator.speakDuring(page, NARRATION.outputs, async () => {
      await demoSelect(page, page.getByLabel("Template dialect"), "jinja", { paced });
      await demoClick(page, page.getByRole("button", { name: /Raw Source/i }), { paced });
      await demoSelect(page, page.getByLabel("Color theme"), "synthwave", { paced });
    });
    timeline.mark("raw-source-synthwave");
    await demo.capture(
      page,
      "raw-source-synthwave",
      "Raw Markdown2 source view with Synthwave ThemeCAD palette.",
    );

    await showOutroSplash(page, narrator);
  },
);
