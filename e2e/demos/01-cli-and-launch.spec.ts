import { writeFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import {
  defineEpisode,
  installDemoCursor,
  resolveTemple8BinDir,
  showIntroSplash,
  showOutroSplash,
} from "../fixtures/demoHarness";
import {
  getFreePort,
  openTtyd,
  runTerminalCommand,
  startTtydTerminal,
} from "../fixtures/ttydHelper";

const NARRATION = {
  help: "Temple8 ships as a single native Rust binary. Let's inspect the available subcommands for schema inference, synthesis, rendering, dialect conversion, and local serving.",
  infer: "Running temple8 infer on a CSV file produces a Draft 2020-12 JSON Schema along with numeric statistics, top categorical values, and compact summaries.",
  pipeline: "Next, we synthesize a starter Jinja2 template offline, render it with strict schema validation, and convert it cleanly to Handlebars via Temple8's portable IR.",
  serve: "Now let's launch temple8 serve to start the local Rust host with its embedded Monaco and Markdown2 web studio.",
  handoff: "Opening the local URL connects straight to the Local Rust Host, unlocking native SQLite queries and multi-provider genai agentic co-authoring.",
} as const;

defineEpisode(
  test,
  {
    slug: "01-cli-and-launch",
    title: "Episode 1 — CLI Pipeline & Local Studio Launch",
    testTitle: "Episode 1: CLI infer, synthesize, render, convert, and local serve handoff",
    narrationLines: Object.values(NARRATION),
    autoCursor: false,
  },
  async ({ page, demo, narrator, timeline, paced }) => {
    const servePort = await getFreePort();
    const ttyd = await startTtydTerminal({
      binDirs: [resolveTemple8BinDir()],
    });

    writeFileSync(
      path.join(ttyd.workDir, "sales.csv"),
      "region,rep,revenue\nNorth,Elena,142500\nEurope,Marcus,118200\nAPAC,Sora,96400\n",
      "utf8",
    );

    try {
      await showIntroSplash(page, narrator, {
        badge: "Episode 1",
        title: "CLI Pipeline & Local Launch",
        subtitle:
          "Infer schemas, synthesize templates, render strictly, swap dialects, and launch the embedded Rust studio.",
        commands: ["temple8 infer", "temple8 render --strict", "temple8 serve"],
      });

      await openTtyd(page, ttyd.url);

      await narrator.speakDuring(page, NARRATION.help, async () => {
        await runTerminalCommand(page, "temple8 --version && temple8 --help", {
          paced,
          waitFor: /Commands:/,
        });
      });
      demo.logCommand("temple8 --version && temple8 --help");
      timeline.mark("cli-help");
      await demo.capture(page, "cli-help", "Temple8 CLI version and subcommands.");

      await narrator.speakDuring(page, NARRATION.infer, async () => {
        await runTerminalCommand(page, "temple8 infer sales.csv --format report-md | head -n 14", {
          paced,
          waitFor: /sales\[\]\.revenue/,
        });
      });
      demo.logCommand("temple8 infer sales.csv --format report-md");
      timeline.mark("cli-infer");
      await demo.capture(
        page,
        "cli-infer",
        "Inferred JSON Schema and statistical profile rendered in the terminal.",
      );

      await narrator.speakDuring(page, NARRATION.pipeline, async () => {
        await runTerminalCommand(
          page,
          "temple8 synthesize -d sales.csv -o report.j2 && temple8 convert report.j2 --from jinja --to handlebars | head -n 8",
          {
            paced,
            waitFor: /Total Records:/,
          },
        );
      });
      demo.logCommand(
        "temple8 synthesize -d sales.csv -o report.j2 && temple8 convert report.j2 --from jinja --to handlebars",
      );
      timeline.mark("cli-convert");
      await demo.capture(
        page,
        "cli-convert",
        "Offline starter template synthesis and Jinja2-to-Handlebars conversion via t8ir.",
      );

      let localUrl = "";
      await narrator.speakDuring(page, NARRATION.serve, async () => {
        const out = await runTerminalCommand(
          page,
          `(trap '' HUP; exec temple8 serve --port ${servePort})`,
          {
            paced,
            waitFor: /Temple8 studio listening on http:\/\/127\.0\.0\.1:\d+/,
            timeoutMs: 15_000,
          },
        );
        const m = out.match(/Temple8 studio listening on (http:\/\/127\.0\.0\.1:\d+)/);
        if (!m) throw new Error("Could not find Temple8 serve URL in terminal output");
        localUrl = m[1];
      });
      demo.logCommand(`temple8 serve --port ${servePort}`);
      timeline.mark("cli-serve");
      await demo.capture(
        page,
        "cli-serve",
        "Starting the local Temple8 Rust server with embedded Web UI.",
      );

      // Seamless handoff to the live embedded Web UI
      await page.goto(localUrl);
      await installDemoCursor(page);
      await expect(page.getByText("Local Rust Host")).toBeVisible({ timeout: 15_000 });
      await expect(page.getByText("Q4 Regional Sales Performance").first()).toBeVisible({
        timeout: 15_000,
      });

      await narrator.say(page, NARRATION.handoff);
      timeline.mark("studio-handoff");
      await demo.capture(
        page,
        "studio-handoff",
        "Embedded Temple8 Web Studio running directly from the local Rust binary.",
      );

      await showOutroSplash(page, narrator);
    } finally {
      await ttyd.stop();
    }
  },
);
