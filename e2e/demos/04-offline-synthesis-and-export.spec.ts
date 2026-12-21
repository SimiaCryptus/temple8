import { expect, test } from "@playwright/test";
import {
  defineEpisode,
  demoClick,
  demoSelect,
  showIntroSplash,
  showOutroSplash,
} from "../fixtures/demoHarness";

const NARRATION = {
  intro: "Agents are central to Temple8 when you want them, but never required. Let's switch to HTML output and synthesize a complete starter report completely offline.",
  synthesize: "Clicking Auto-Starter analyzes the inferred schema and proposes a verified template with zero API calls. One click applies it straight into Monaco.",
  preview: "The sandboxed HTML preview renders the generated table immediately, ready for export as a standalone file or print-ready report.",
  about: "Finally, open the About dialog to inspect the active engine mode, privacy guarantee, and copy diagnostics.",
} as const;

defineEpisode(
  test,
  {
    slug: "04-offline-synthesis-and-export",
    title: "Episode 4 — Offline Auto-Starter, HTML Output & Diagnostics",
    testTitle: "Episode 4: Offline template synthesis, HTML preview, and About diagnostics",
    narrationLines: Object.values(NARRATION),
  },
  async ({ page, demo, narrator, timeline, appUrl, paced }) => {
    await showIntroSplash(page, narrator, {
      badge: "Episode 4",
      title: "Offline Synthesis & HTML Export",
      subtitle:
        "Generate verified starter templates with zero API keys, preview sandboxed HTML, and inspect diagnostics.",
      commands: ["Auto-Starter (Offline)", "Sandboxed HTML Preview", "Save .t8proj.json"],
    });

    await page.goto(appUrl);
    await expect(page.getByText("Data Sources (2)")).toBeVisible({ timeout: 15_000 });

    await narrator.speakDuring(page, NARRATION.intro, async () => {
      await demoSelect(page, page.getByLabel("Output format"), "html", { paced });
    });

    await narrator.speakDuring(page, NARRATION.synthesize, async () => {
      await demoClick(page, page.getByRole("button", { name: /Auto-Starter \(Offline\)/i }), {
        paced,
      });
      await expect(page.getByText(/Proposal Ready:/)).toBeVisible({ timeout: 10_000 });
      await demo.capture(
        page,
        "offline-proposal",
        "Offline Auto-Starter proposal ready to apply into Monaco.",
      );
      await demoClick(page, page.getByRole("button", { name: /Apply Template/i }), { paced });
    });
    timeline.mark("html-synthesized");

    await narrator.say(page, NARRATION.preview);
    await expect(page.locator('iframe[title="HTML Report Preview"]')).toBeVisible({
      timeout: 10_000,
    });
    await demo.capture(
      page,
      "html-preview",
      "Synthesized HTML report rendered inside the sandboxed preview iframe.",
    );

    await narrator.speakDuring(page, NARRATION.about, async () => {
      await demoClick(page, page.getByRole("button", { name: "About Temple8" }), { paced });
      await expect(page.getByRole("dialog")).toBeVisible();
    });
    timeline.mark("about-modal");
    await demo.capture(
      page,
      "about-modal",
      "Standard Cognotik About dialog with privacy notice and Copy Diagnostics.",
    );

    await demoClick(page, page.getByRole("button", { name: "Close About dialog" }), { paced });
    await showOutroSplash(page, narrator);
  },
);
