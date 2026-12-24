import { describe, expect, it } from "vitest";
import {
  DEFAULT_SIZES,
  MIN_CENTER,
  MIN_FLOAT_H,
  MIN_FLOAT_W,
  SPLITTER_SIZE,
  applyPreset,
  clampFloatRect,
  computeDeskSizes,
  createDefaultLayout,
  deserializeLayout,
  dockPanel,
  floatPanel,
  getDockedPanels,
  hidePanel,
  movePanelInDock,
  resetPanelSize,
  showPanel,
  togglePanelCollapse,
} from "./layout";

describe("workspace layout state & persistence", () => {
  it("creates a valid default 4-zone layout", () => {
    const layout = createDefaultLayout();
    expect(layout.version).toBe(1);
    expect(layout.sizes).toEqual(DEFAULT_SIZES);
    expect(layout.panels.data.zone).toBe("left");
    expect(layout.panels.editor.zone).toBe("center");
    expect(layout.panels.preview.zone).toBe("right");
    expect(layout.panels.agent.zone).toBe("bottom");
    expect(layout.activeMobilePanel).toBe("editor");
  });

  it("defensively deserializes invalid, partial, or stale JSON", () => {
    expect(deserializeLayout(null)).toEqual(createDefaultLayout());
    expect(deserializeLayout("not-json{{{")).toEqual(createDefaultLayout());

    const partial = JSON.stringify({
      version: 1,
      sizes: { left: 260, right: "bad", bottom: -10 },
      activeMobilePanel: "unknown-panel",
      panels: {
        data: { zone: "right", hidden: true, collapsed: "yes", index: 2, height: 300 },
        ghost: { zone: "left", hidden: false },
      },
    });
    const loaded = deserializeLayout(partial);
    expect(loaded.sizes.left).toBe(260);
    expect(loaded.sizes.right).toBe(DEFAULT_SIZES.right);
    expect(loaded.sizes.bottom).toBe(DEFAULT_SIZES.bottom);
    expect(loaded.activeMobilePanel).toBe("editor");
    expect(loaded.panels.data.zone).toBe("right");
    expect(loaded.panels.data.hidden).toBe(true);
    expect(loaded.panels.data.collapsed).toBe(false);
    expect(loaded.panels.data.height).toBe(300);
    expect(loaded.panels.editor.zone).toBe("center");
    expect("ghost" in loaded.panels).toBe(false);
  });

  it("applies layout presets cleanly", () => {
    const focus = applyPreset("focus-editor");
    expect(focus.panels.editor.hidden).toBe(false);
    expect(focus.panels.data.hidden).toBe(true);
    expect(focus.panels.preview.hidden).toBe(true);
    expect(focus.panels.agent.hidden).toBe(true);

    const split = applyPreset("split-preview");
    expect(split.panels.editor.hidden).toBe(false);
    expect(split.panels.preview.hidden).toBe(false);
    expect(split.panels.data.hidden).toBe(true);
    expect(split.panels.agent.hidden).toBe(true);
  });

  it("proportionally clamps left + right dock widths to preserve MIN_CENTER", () => {
    const sizes = { left: 450, right: 500, bottom: 200 };
    const counts = { left: 1, center: 1, right: 1, bottom: 1 };
    const narrow = computeDeskSizes(sizes, counts, 800, 600);
    const maxAllowed = 800 - MIN_CENTER - 2 * SPLITTER_SIZE;
    expect(narrow.left + narrow.right).toBeLessThanOrEqual(maxAllowed + 1);
    expect(narrow.left).toBeGreaterThan(0);
    expect(narrow.right).toBeGreaterThan(0);

    const emptySides = computeDeskSizes(
      sizes,
      { left: 0, center: 1, right: 0, bottom: 0 },
      1200,
      800,
    );
    expect(emptySides).toEqual({ left: 0, right: 0, bottom: 0 });
  });

  it("clamps floating window rects to keep title bar reachable inside viewport", () => {
    const clamped = clampFloatRect({ x: 5000, y: -50, w: 100, h: 40 }, 1024, 768);
    expect(clamped.w).toBe(MIN_FLOAT_W);
    expect(clamped.h).toBe(MIN_FLOAT_H);
    expect(clamped.y).toBe(0);
    expect(clamped.x).toBeLessThanOrEqual(1024 - 120);
  });

  it("supports docking, floating, reordering, collapsing, hiding, showing, and size reset", () => {
    let layout = createDefaultLayout();
    layout = dockPanel(layout, "agent", "left", 0);
    expect(getDockedPanels(layout, "left")).toEqual(["agent", "data"]);
    expect(getDockedPanels(layout, "bottom")).toEqual([]);

    layout = movePanelInDock(layout, "agent", 1);
    expect(getDockedPanels(layout, "left")).toEqual(["data", "agent"]);

    layout = floatPanel(layout, "agent", { x: 100, y: 100, w: 480, h: 320 });
    expect(layout.panels.agent.floating).toBe(true);
    expect(getDockedPanels(layout, "left")).toEqual(["data"]);

    layout = togglePanelCollapse(layout, "agent");
    expect(layout.panels.agent.collapsed).toBe(true);

    layout = hidePanel(layout, "agent");
    expect(layout.panels.agent.hidden).toBe(true);

    layout = showPanel(layout, "agent");
    expect(layout.panels.agent.hidden).toBe(false);
    expect(layout.panels.agent.collapsed).toBe(false);

    layout = resetPanelSize(layout, "agent");
    expect(layout.panels.agent.rect?.w).toBe(460);
    expect(layout.panels.agent.rect?.h).toBe(360);
  });
});
