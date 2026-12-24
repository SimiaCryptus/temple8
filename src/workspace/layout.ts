export type DockZone = "left" | "center" | "right" | "bottom";
export type SideZone = "left" | "right" | "bottom";
export type PanelId = "data" | "editor" | "preview" | "agent";
export type LayoutPresetId = "default" | "focus-editor" | "split-preview";

export const DOCK_ZONES: readonly DockZone[] = ["left", "center", "right", "bottom"];
export const SIDE_ZONES: readonly SideZone[] = ["left", "right", "bottom"];
export const PANEL_IDS: readonly PanelId[] = ["data", "editor", "preview", "agent"];

export const STORAGE_KEY = "temple8.layout.v1";

export const SPLITTER_SIZE = 6;
export const MIN_CENTER = 320;
export const MIN_LEFT = 180;
export const MIN_RIGHT = 220;
export const MIN_BOTTOM = 110;
export const MIN_FLOAT_W = 260;
export const MIN_FLOAT_H = 140;

export const DEFAULT_SIZES: Record<SideZone, number> = {
  left: 290,
  right: 420,
  bottom: 185,
};

export interface FloatRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PersistedPanelState {
  zone: DockZone;
  index: number;
  floating: boolean;
  hidden: boolean;
  collapsed: boolean;
  height: number | null;
  rect: FloatRect | null;
}

export interface PersistedWorkspaceLayout {
  version: 1;
  preset?: LayoutPresetId;
  sizes: Record<SideZone, number>;
  activeMobilePanel: PanelId;
  panels: Record<PanelId, PersistedPanelState>;
}

export interface PanelMeta {
  id: PanelId;
  title: string;
  shortTitle: string;
  icon: string;
  defaultZone: DockZone;
  grow?: boolean;
}

export const PANEL_META: Record<PanelId, PanelMeta> = {
  data: {
    id: "data",
    title: "Data & Schema",
    shortTitle: "Data",
    icon: "⛁",
    defaultZone: "left",
    grow: true,
  },
  editor: {
    id: "editor",
    title: "Template Editor",
    shortTitle: "Editor",
    icon: "✎",
    defaultZone: "center",
    grow: true,
  },
  preview: {
    id: "preview",
    title: "Live Preview",
    shortTitle: "Preview",
    icon: "◉",
    defaultZone: "right",
    grow: true,
  },
  agent: {
    id: "agent",
    title: "Agent Co-Author",
    shortTitle: "Agent",
    icon: "✦",
    defaultZone: "bottom",
    grow: true,
  },
};

export function clamp(v: number, lo: number, hi: number): number {
  return Math.min(Math.max(v, lo), Math.max(lo, hi));
}

function isZone(v: unknown): v is DockZone {
  return typeof v === "string" && (DOCK_ZONES as readonly string[]).includes(v);
}

function isPanelId(v: unknown): v is PanelId {
  return typeof v === "string" && (PANEL_IDS as readonly string[]).includes(v);
}

function finiteNum(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

function asRecord(v: unknown): Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : {};
}

function readRect(v: unknown): FloatRect | null {
  const r = asRecord(v);
  const x = finiteNum(r.x);
  const y = finiteNum(r.y);
  const w = finiteNum(r.w);
  const h = finiteNum(r.h);
  if (x === null || y === null || w === null || h === null) return null;
  if (w <= 0 || h <= 0) return null;
  return { x, y, w, h };
}

function defaultPanelState(id: PanelId): PersistedPanelState {
  return {
    zone: PANEL_META[id].defaultZone,
    index: 0,
    floating: false,
    hidden: false,
    collapsed: false,
    height: null,
    rect: null,
  };
}

export function createDefaultLayout(): PersistedWorkspaceLayout {
  return {
    version: 1,
    preset: "default",
    sizes: { ...DEFAULT_SIZES },
    activeMobilePanel: "editor",
    panels: {
      data: defaultPanelState("data"),
      editor: defaultPanelState("editor"),
      preview: defaultPanelState("preview"),
      agent: defaultPanelState("agent"),
    },
  };
}

export function applyPreset(preset: LayoutPresetId): PersistedWorkspaceLayout {
  const base = createDefaultLayout();
  base.preset = preset;
  if (preset === "focus-editor") {
    base.panels.data.hidden = true;
    base.panels.preview.hidden = true;
    base.panels.agent.hidden = true;
    base.panels.editor.hidden = false;
    base.panels.editor.collapsed = false;
    base.panels.editor.floating = false;
    base.panels.editor.zone = "center";
  } else if (preset === "split-preview") {
    base.panels.data.hidden = true;
    base.panels.agent.hidden = true;
    base.panels.editor.hidden = false;
    base.panels.editor.zone = "center";
    base.panels.preview.hidden = false;
    base.panels.preview.zone = "right";
    base.sizes.right = 560;
  }
  return base;
}

export function deserializeLayout(raw: string | null): PersistedWorkspaceLayout {
  const def = createDefaultLayout();
  if (!raw) return def;
  try {
    const parsed = asRecord(JSON.parse(raw) as unknown);
    const rawPanels = asRecord(parsed.panels);
    const rawSizes = asRecord(parsed.sizes);

    const panels = {} as Record<PanelId, PersistedPanelState>;
    for (const id of PANEL_IDS) {
      const pDef = def.panels[id];
      const r = asRecord(rawPanels[id]);
      const h = finiteNum(r.height);
      panels[id] = {
        zone: isZone(r.zone) ? r.zone : pDef.zone,
        index: finiteNum(r.index) ?? pDef.index,
        floating: typeof r.floating === "boolean" ? r.floating : pDef.floating,
        hidden: typeof r.hidden === "boolean" ? r.hidden : pDef.hidden,
        collapsed: typeof r.collapsed === "boolean" ? r.collapsed : pDef.collapsed,
        height: h !== null && h >= MIN_FLOAT_H ? h : null,
        rect: readRect(r.rect),
      };
    }

    const sizes: Record<SideZone, number> = { ...DEFAULT_SIZES };
    for (const s of SIDE_ZONES) {
      const n = finiteNum(rawSizes[s]);
      if (n !== null && n >= 0) sizes[s] = n;
    }

    const activeMobilePanel: PanelId = isPanelId(parsed.activeMobilePanel)
      ? parsed.activeMobilePanel
      : def.activeMobilePanel;

    const preset =
      parsed.preset === "default" ||
      parsed.preset === "focus-editor" ||
      parsed.preset === "split-preview"
        ? parsed.preset
        : undefined;

    return {
      version: 1,
      preset,
      sizes,
      activeMobilePanel,
      panels,
    };
  } catch {
    return def;
  }
}

export function loadLayout(): PersistedWorkspaceLayout {
  try {
    return deserializeLayout(localStorage.getItem(STORAGE_KEY));
  } catch {
    return createDefaultLayout();
  }
}

export function saveLayout(layout: PersistedWorkspaceLayout): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(layout));
  } catch {
    // Ignore quota / sandboxed storage errors
  }
}

export function clampFloatRect(rect: FloatRect, vw: number, vh: number): FloatRect {
  const safeVw = Math.max(vw, MIN_FLOAT_W + 16);
  const safeVh = Math.max(vh, MIN_FLOAT_H + 16);
  const w = clamp(rect.w, MIN_FLOAT_W, safeVw - 16);
  const h = clamp(rect.h, MIN_FLOAT_H, safeVh - 16);
  const x = clamp(rect.x, 120 - w, safeVw - 120);
  const y = clamp(rect.y, 0, Math.max(0, safeVh - 40));
  return { x, y, w, h };
}

export function computeDeskSizes(
  sizes: Record<SideZone, number>,
  counts: Record<DockZone, number>,
  deskWidth: number,
  deskHeight: number,
): Record<SideZone, number> {
  const W = Math.max(0, deskWidth);
  const H = Math.max(0, deskHeight);

  let left = counts.left > 0 ? clamp(sizes.left, MIN_LEFT, W * 0.45) : 0;
  let right = counts.right > 0 ? clamp(sizes.right, MIN_RIGHT, W * 0.5) : 0;

  const avail = W - MIN_CENTER - (left > 0 ? SPLITTER_SIZE : 0) - (right > 0 ? SPLITTER_SIZE : 0);
  if (left + right > avail && left + right > 0) {
    const k = Math.max(avail, 0) / (left + right);
    left *= k;
    right *= k;
  }

  const bottom = counts.bottom > 0 ? clamp(sizes.bottom, MIN_BOTTOM, H * 0.7) : 0;
  return {
    left: Math.round(left),
    right: Math.round(right),
    bottom: Math.round(bottom),
  };
}

export function getDockedPanels(layout: PersistedWorkspaceLayout, zone: DockZone): PanelId[] {
  return PANEL_IDS.filter((id) => {
    const p = layout.panels[id];
    return p.zone === zone && !p.floating && !p.hidden;
  }).sort((a, b) => layout.panels[a].index - layout.panels[b].index);
}

export function getZonePanelOrder(layout: PersistedWorkspaceLayout, zone: DockZone): PanelId[] {
  return PANEL_IDS.filter((id) => layout.panels[id].zone === zone).sort(
    (a, b) => layout.panels[a].index - layout.panels[b].index,
  );
}

function reindexZone(
  panels: Record<PanelId, PersistedPanelState>,
  zone: DockZone,
  order: PanelId[],
): Record<PanelId, PersistedPanelState> {
  const next = { ...panels };
  order.forEach((id, idx) => {
    next[id] = { ...next[id], zone, index: idx };
  });
  return next;
}

export function dockPanel(
  layout: PersistedWorkspaceLayout,
  id: PanelId,
  zone: DockZone,
  insertIndex?: number,
): PersistedWorkspaceLayout {
  const prevZone = layout.panels[id].zone;
  const targetOrder = getZonePanelOrder(layout, zone).filter((pid) => pid !== id);
  const clampedIdx =
    insertIndex === undefined ? targetOrder.length : clamp(insertIndex, 0, targetOrder.length);
  targetOrder.splice(clampedIdx, 0, id);

  let panels: Record<PanelId, PersistedPanelState> = {
    ...layout.panels,
    [id]: {
      ...layout.panels[id],
      zone,
      floating: false,
      hidden: false,
    },
  };
  panels = reindexZone(panels, zone, targetOrder);
  if (prevZone !== zone) {
    const prevOrder = getZonePanelOrder(layout, prevZone).filter((pid) => pid !== id);
    panels = reindexZone(panels, prevZone, prevOrder);
  }
  return { ...layout, preset: undefined, panels };
}

export function floatPanel(
  layout: PersistedWorkspaceLayout,
  id: PanelId,
  rect: FloatRect,
): PersistedWorkspaceLayout {
  return {
    ...layout,
    preset: undefined,
    panels: {
      ...layout.panels,
      [id]: {
        ...layout.panels[id],
        floating: true,
        hidden: false,
        rect,
      },
    },
  };
}

export function movePanelInDock(
  layout: PersistedWorkspaceLayout,
  id: PanelId,
  dir: -1 | 1,
): PersistedWorkspaceLayout {
  const p = layout.panels[id];
  if (p.floating || p.hidden) return layout;
  const visible = getDockedPanels(layout, p.zone);
  const idx = visible.indexOf(id);
  const swapWith = visible[idx + dir];
  if (idx < 0 || !swapWith) return layout;

  const fullOrder = getZonePanelOrder(layout, p.zone);
  const a = fullOrder.indexOf(id);
  const b = fullOrder.indexOf(swapWith);
  if (a < 0 || b < 0) return layout;
  const nextOrder = [...fullOrder];
  [nextOrder[a], nextOrder[b]] = [nextOrder[b], nextOrder[a]];

  return {
    ...layout,
    preset: undefined,
    panels: reindexZone(layout.panels, p.zone, nextOrder),
  };
}

export function togglePanelCollapse(
  layout: PersistedWorkspaceLayout,
  id: PanelId,
): PersistedWorkspaceLayout {
  return {
    ...layout,
    panels: {
      ...layout.panels,
      [id]: {
        ...layout.panels[id],
        collapsed: !layout.panels[id].collapsed,
      },
    },
  };
}

export function hidePanel(
  layout: PersistedWorkspaceLayout,
  id: PanelId,
): PersistedWorkspaceLayout {
  return {
    ...layout,
    preset: undefined,
    panels: {
      ...layout.panels,
      [id]: {
        ...layout.panels[id],
        hidden: true,
      },
    },
  };
}

export function showPanel(
  layout: PersistedWorkspaceLayout,
  id: PanelId,
): PersistedWorkspaceLayout {
  return {
    ...layout,
    preset: undefined,
    panels: {
      ...layout.panels,
      [id]: {
        ...layout.panels[id],
        hidden: false,
        collapsed: false,
      },
    },
  };
}

export function resetPanelSize(
  layout: PersistedWorkspaceLayout,
  id: PanelId,
): PersistedWorkspaceLayout {
  const p = layout.panels[id];
  return {
    ...layout,
    panels: {
      ...layout.panels,
      [id]: {
        ...p,
        height: null,
        rect: p.rect ? { ...p.rect, w: 460, h: 360 } : null,
      },
    },
  };
}
