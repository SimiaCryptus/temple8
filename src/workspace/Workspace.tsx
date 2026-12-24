import {
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { LayoutGrid } from "lucide-react";
import {
  DEFAULT_SIZES,
  DOCK_ZONES,
  type DockZone,
  type FloatRect,
  type LayoutPresetId,
  MIN_BOTTOM,
  MIN_FLOAT_H,
  MIN_LEFT,
  MIN_RIGHT,
  PANEL_IDS,
  PANEL_META,
  type PanelId,
  type PersistedWorkspaceLayout,
  SIDE_ZONES,
  SPLITTER_SIZE,
  type SideZone,
  applyPreset,
  clamp,
  clampFloatRect,
  computeDeskSizes,
  createDefaultLayout,
  dockPanel,
  floatPanel,
  getDockedPanels,
  getZonePanelOrder,
  hidePanel,
  loadLayout,
  movePanelInDock,
  resetPanelSize,
  saveLayout,
  showPanel,
  togglePanelCollapse,
} from "./layout";

const MOBILE_QUERY = "(max-width: 760px)";
const HIT_ORDER: readonly DockZone[] = ["left", "right", "bottom", "center"];
const DROP_EDGE = 72;

export type MenuEntry =
  | {
      label: string;
      action: () => void;
      checked?: boolean;
      disabled?: boolean;
    }
  | "separator";

interface OpenMenuState {
  owner: HTMLElement;
  items: MenuEntry[];
  left: number;
  top: number;
}

interface DropHintsState {
  rects: Record<DockZone, FloatRect>;
  target: DockZone | null;
}

function isInteractiveControl(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest("button, input, select, textarea, a, label") !== null;
}

function px(n: number): string {
  return `${Math.round(n)}px`;
}

function createHostEl(id: PanelId): HTMLDivElement {
  const el = document.createElement("div");
  el.className = "panel-host";
  el.dataset.panelHost = id;
  return el;
}

export interface WorkspaceController {
  layout: PersistedWorkspaceLayout;
  isMobile: boolean;
  maximizedPanel: PanelId | null;
  zMap: Record<PanelId, number>;
  menu: OpenMenuState | null;
  dropHints: DropHintsState | null;
  deskRef: React.RefObject<HTMLElement | null>;
  dockRefs: React.MutableRefObject<Record<DockZone, HTMLDivElement | null>>;
  panelRefs: React.MutableRefObject<Record<PanelId, HTMLElement | null>>;
  windowsButtonRef: React.RefObject<HTMLButtonElement | null>;
  deskSize: { width: number; height: number };
  shownSizes: Record<SideZone, number>;
  dockCounts: Record<DockZone, number>;
  raisePanel: (id: PanelId) => void;
  openMenu: (owner: HTMLElement, items: MenuEntry[]) => void;
  closeMenu: (restoreFocus?: boolean) => void;
  toggleWindowsMenu: () => void;
  openPanelMenu: (id: PanelId, owner: HTMLElement) => void;
  handleToggleCollapse: (id: PanelId) => void;
  handleToggleMaximize: (id: PanelId) => void;
  handleHidePanel: (id: PanelId) => void;
  handleSelectMobilePanel: (id: PanelId) => void;
  handleResetLayout: () => void;
  handleSplitterPointerDown: (side: SideZone, e: ReactPointerEvent<HTMLDivElement>) => void;
  handleSplitterKeyDown: (side: SideZone, e: ReactKeyboardEvent<HTMLDivElement>) => void;
  handleSplitterReset: (side: SideZone) => void;
  handleHeadPointerDown: (id: PanelId, e: ReactPointerEvent<HTMLElement>) => void;
  handleGripPointerDown: (id: PanelId, e: ReactPointerEvent<HTMLDivElement>) => void;
  handleGripReset: (id: PanelId) => void;
}

export function useWorkspace(): WorkspaceController {
  const [layout, setLayout] = useState<PersistedWorkspaceLayout>(() => loadLayout());
  const layoutRef = useRef(layout);
  layoutRef.current = layout;

  const [isMobile, setIsMobile] = useState<boolean>(() =>
    typeof window !== "undefined" ? window.matchMedia(MOBILE_QUERY).matches : false,
  );
  const [maximizedPanel, setMaximizedPanel] = useState<PanelId | null>(null);
  const [menu, setMenu] = useState<OpenMenuState | null>(null);
  const [dropHints, setDropHints] = useState<DropHintsState | null>(null);
  const [deskSize, setDeskSize] = useState<{ width: number; height: number }>({
    width: typeof window !== "undefined" ? window.innerWidth : 1280,
    height: typeof window !== "undefined" ? Math.max(400, window.innerHeight - 48) : 720,
  });

  const zCounterRef = useRef(60);
  const [zMap, setZMap] = useState<Record<PanelId, number>>({
    data: 61,
    editor: 62,
    preview: 63,
    agent: 64,
  });

  const deskRef = useRef<HTMLElement | null>(null);
  const dockRefs = useRef<Record<DockZone, HTMLDivElement | null>>({
    left: null,
    center: null,
    right: null,
    bottom: null,
  });
  const panelRefs = useRef<Record<PanelId, HTMLElement | null>>({
    data: null,
    editor: null,
    preview: null,
    agent: null,
  });
  const windowsButtonRef = useRef<HTMLButtonElement | null>(null);

  const commitLayout = useCallback((next: PersistedWorkspaceLayout) => {
    layoutRef.current = next;
    setLayout(next);
    saveLayout(next);
  }, []);

  const updateLayoutLive = useCallback((next: PersistedWorkspaceLayout) => {
    layoutRef.current = next;
    setLayout(next);
  }, []);

  // Sync body.is-mobile and matchMedia listener
  useEffect(() => {
    document.body.classList.toggle("is-mobile", isMobile);
    return () => {
      document.body.classList.remove("is-mobile");
    };
  }, [isMobile]);

  useEffect(() => {
    const mq = window.matchMedia(MOBILE_QUERY);
    const onChange = () => {
      setIsMobile(mq.matches);
      setMenu(null);
      if (mq.matches) setMaximizedPanel(null);
    };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  // Measure desk & re-clamp floating panels on window resize (rAF-debounced)
  useEffect(() => {
    let raf = 0;
    const measure = () => {
      const desk = deskRef.current;
      if (desk) {
        setDeskSize({ width: desk.clientWidth, height: desk.clientHeight });
      }
      // Clamp floating panel rects to current viewport
      const cur = layoutRef.current;
      let changed = false;
      const nextPanels = { ...cur.panels };
      for (const id of PANEL_IDS) {
        const p = cur.panels[id];
        if (p.floating && p.rect) {
          const clamped = clampFloatRect(p.rect, window.innerWidth, window.innerHeight);
          if (
            clamped.x !== p.rect.x ||
            clamped.y !== p.rect.y ||
            clamped.w !== p.rect.w ||
            clamped.h !== p.rect.h
          ) {
            nextPanels[id] = { ...p, rect: clamped };
            changed = true;
          }
        }
      }
      if (changed) {
        const next = { ...cur, panels: nextPanels };
        layoutRef.current = next;
        setLayout(next);
      }
    };
    const schedule = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(measure);
    };
    schedule();
    window.addEventListener("resize", schedule);
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(schedule) : null;
    if (ro && deskRef.current) ro.observe(deskRef.current);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", schedule);
      ro?.disconnect();
    };
  }, []);

  // Escape restores maximized panel (when no menu or dialog is open)
  useEffect(() => {
    if (!maximizedPanel) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (menu) return;
      if (document.querySelector('[role="dialog"]')) return;
      e.preventDefault();
      setMaximizedPanel(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [maximizedPanel, menu]);

  const dockCounts = useMemo<Record<DockZone, number>>(() => {
    return {
      left: getDockedPanels(layout, "left").length,
      center: getDockedPanels(layout, "center").length,
      right: getDockedPanels(layout, "right").length,
      bottom: getDockedPanels(layout, "bottom").length,
    };
  }, [layout]);

  const shownSizes = useMemo<Record<SideZone, number>>(() => {
    return computeDeskSizes(layout.sizes, dockCounts, deskSize.width, deskSize.height);
  }, [layout.sizes, dockCounts, deskSize.width, deskSize.height]);

  const shownSizesRef = useRef(shownSizes);
  shownSizesRef.current = shownSizes;

  const raisePanel = useCallback(
    (id: PanelId) => {
      if (isMobile) return;
      if (!layoutRef.current.panels[id].floating) return;
      zCounterRef.current += 1;
      const z = zCounterRef.current;
      setZMap((prev) => ({ ...prev, [id]: z }));
    },
    [isMobile],
  );

  const defaultFloatRect = useCallback((id: PanelId): FloatRect => {
    const el = panelRefs.current[id];
    const r = el?.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const w = clamp(r?.width || 460, 340, 560);
    const h = clamp(r?.height || 360, 220, vh * 0.6);
    const x = r?.width ? r.left + 24 : (vw - w) / 2;
    const y = r?.height ? r.top + 24 : (vh - h) / 3;
    return clampFloatRect({ x, y, w, h }, vw, vh);
  }, []);

  const closeMenu = useCallback((restoreFocus = false) => {
    setMenu((prev) => {
      if (prev && restoreFocus && prev.owner.isConnected) {
        requestAnimationFrame(() => prev.owner.focus());
      }
      return null;
    });
  }, []);

  const openMenu = useCallback((owner: HTMLElement, items: MenuEntry[]) => {
    const r = owner.getBoundingClientRect();
    const estW = 220;
    const estH = Math.min(400, items.length * 34 + 16);
    const left = clamp(r.right - estW, 8, Math.max(8, window.innerWidth - estW - 8));
    const below = r.bottom + 4;
    const top =
      below + estH > window.innerHeight - 8 ? Math.max(8, r.top - estH - 4) : below;
    setMenu({ owner, items, left, top });
  }, []);

  const handleToggleCollapse = useCallback(
    (id: PanelId) => {
      if (isMobile) return;
      if (maximizedPanel === id) setMaximizedPanel(null);
      commitLayout(togglePanelCollapse(layoutRef.current, id));
    },
    [isMobile, maximizedPanel, commitLayout],
  );

  const handleToggleMaximize = useCallback(
    (id: PanelId) => {
      if (isMobile) return;
      setMaximizedPanel((prev) => (prev === id ? null : id));
      if (layoutRef.current.panels[id].collapsed) {
        commitLayout(togglePanelCollapse(layoutRef.current, id));
      }
    },
    [isMobile, commitLayout],
  );

  const handleHidePanel = useCallback(
    (id: PanelId) => {
      if (isMobile) return;
      const el = panelRefs.current[id];
      const hadFocus = Boolean(el && el.contains(document.activeElement));
      if (maximizedPanel === id) setMaximizedPanel(null);
      commitLayout(hidePanel(layoutRef.current, id));
      if (hadFocus) {
        requestAnimationFrame(() => windowsButtonRef.current?.focus());
      }
    },
    [isMobile, maximizedPanel, commitLayout],
  );

  const handleShowPanel = useCallback(
    (id: PanelId) => {
      if (isMobile) {
        commitLayout({ ...layoutRef.current, activeMobilePanel: id });
        window.scrollTo({ top: 0 });
        return;
      }
      commitLayout(showPanel(layoutRef.current, id));
      raisePanel(id);
    },
    [isMobile, commitLayout, raisePanel],
  );

  const handleSelectMobilePanel = useCallback(
    (id: PanelId) => {
      commitLayout({ ...layoutRef.current, activeMobilePanel: id });
      window.scrollTo({ top: 0 });
    },
    [commitLayout],
  );

  const handleApplyPreset = useCallback(
    (preset: LayoutPresetId) => {
      setMaximizedPanel(null);
      commitLayout(applyPreset(preset));
    },
    [commitLayout],
  );

  const handleResetLayout = useCallback(() => {
    setMaximizedPanel(null);
    commitLayout(createDefaultLayout());
  }, [commitLayout]);

  const openPanelMenu = useCallback(
    (id: PanelId, owner: HTMLElement) => {
      if (menu?.owner === owner) {
        closeMenu();
        return;
      }
      const cur = layoutRef.current;
      const s = cur.panels[id];
      const docked = getDockedPanels(cur, s.zone);
      const idx = docked.indexOf(id);
      const isMax = maximizedPanel === id;

      const items: MenuEntry[] = [
        ...DOCK_ZONES.map((z) => ({
          label: `Dock ${z}`,
          checked: !s.floating && s.zone === z,
          action: () => {
            if (maximizedPanel === id) setMaximizedPanel(null);
            commitLayout(dockPanel(layoutRef.current, id, z));
          },
        })),
        {
          label: "Float",
          checked: s.floating,
          action: () => {
            if (maximizedPanel === id) setMaximizedPanel(null);
            const rect = s.rect ?? defaultFloatRect(id);
            commitLayout(
              floatPanel(
                layoutRef.current,
                id,
                clampFloatRect(rect, window.innerWidth, window.innerHeight),
              ),
            );
            raisePanel(id);
          },
        },
        "separator",
        {
          label: s.zone === "bottom" ? "Move left" : "Move up",
          disabled: s.floating || idx <= 0,
          action: () => commitLayout(movePanelInDock(layoutRef.current, id, -1)),
        },
        {
          label: s.zone === "bottom" ? "Move right" : "Move down",
          disabled: s.floating || idx < 0 || idx >= docked.length - 1,
          action: () => commitLayout(movePanelInDock(layoutRef.current, id, 1)),
        },
        {
          label: isMax ? "Restore size" : "Maximize",
          action: () => handleToggleMaximize(id),
        },
        {
          label: "Reset size",
          action: () => commitLayout(resetPanelSize(layoutRef.current, id)),
        },
        {
          label: s.collapsed ? "Expand" : "Collapse",
          action: () => handleToggleCollapse(id),
        },
        {
          label: "Hide",
          action: () => handleHidePanel(id),
        },
      ];
      openMenu(owner, items);
    },
    [
      menu,
      closeMenu,
      maximizedPanel,
      commitLayout,
      defaultFloatRect,
      raisePanel,
      handleToggleMaximize,
      handleToggleCollapse,
      handleHidePanel,
      openMenu,
    ],
  );

  const toggleWindowsMenu = useCallback(() => {
    const owner = windowsButtonRef.current;
    if (!owner) return;
    if (menu?.owner === owner) {
      closeMenu();
      return;
    }
    const cur = layoutRef.current;
    const items: MenuEntry[] = [
      ...PANEL_IDS.map((id) => ({
        label: PANEL_META[id].title,
        checked: isMobile ? cur.activeMobilePanel === id : !cur.panels[id].hidden,
        action: () => {
          if (isMobile || cur.panels[id].hidden) handleShowPanel(id);
          else handleHidePanel(id);
        },
      })),
      "separator",
      {
        label: "Preset: Default Studio",
        checked: cur.preset === "default",
        action: () => handleApplyPreset("default"),
      },
      {
        label: "Preset: Focus Editor",
        checked: cur.preset === "focus-editor",
        action: () => handleApplyPreset("focus-editor"),
      },
      {
        label: "Preset: Editor + Preview",
        checked: cur.preset === "split-preview",
        action: () => handleApplyPreset("split-preview"),
      },
      "separator",
      {
        label: "Reset layout",
        action: handleResetLayout,
      },
    ];
    openMenu(owner, items);
  }, [
    menu,
    closeMenu,
    isMobile,
    handleShowPanel,
    handleHidePanel,
    handleApplyPreset,
    handleResetLayout,
    openMenu,
  ]);

  // ---- Splitters ----

  const handleSplitterPointerDown = useCallback(
    (side: SideZone, e: ReactPointerEvent<HTMLDivElement>) => {
      if (isMobile || e.button !== 0) return;
      e.preventDefault();
      const sp = e.currentTarget;
      sp.setPointerCapture(e.pointerId);
      const startX = e.clientX;
      const startY = e.clientY;
      const base = shownSizesRef.current[side];
      sp.classList.add("is-active");
      document.body.classList.add("is-resizing");

      const onMove = (ev: PointerEvent) => {
        const delta =
          side === "left"
            ? ev.clientX - startX
            : side === "right"
              ? startX - ev.clientX
              : startY - ev.clientY;
        const cur = layoutRef.current;
        updateLayoutLive({
          ...cur,
          preset: undefined,
          sizes: { ...cur.sizes, [side]: Math.max(0, base + delta) },
        });
      };

      const onEnd = () => {
        sp.removeEventListener("pointermove", onMove);
        sp.removeEventListener("pointerup", onEnd);
        sp.removeEventListener("pointercancel", onEnd);
        sp.classList.remove("is-active");
        document.body.classList.remove("is-resizing");
        const cur = layoutRef.current;
        commitLayout({
          ...cur,
          sizes: { ...cur.sizes, [side]: shownSizesRef.current[side] },
        });
      };

      sp.addEventListener("pointermove", onMove);
      sp.addEventListener("pointerup", onEnd);
      sp.addEventListener("pointercancel", onEnd);
    },
    [isMobile, updateLayoutLive, commitLayout],
  );

  const handleSplitterKeyDown = useCallback(
    (side: SideZone, e: ReactKeyboardEvent<HTMLDivElement>) => {
      if (isMobile) return;
      const growKey =
        side === "left" ? "ArrowRight" : side === "right" ? "ArrowLeft" : "ArrowUp";
      const shrinkKey =
        side === "left" ? "ArrowLeft" : side === "right" ? "ArrowRight" : "ArrowDown";
      const step = e.shiftKey ? 64 : 16;
      const cur = layoutRef.current;
      let nextVal: number | null = null;
      if (e.key === growKey) nextVal = shownSizesRef.current[side] + step;
      else if (e.key === shrinkKey) nextVal = Math.max(0, shownSizesRef.current[side] - step);
      else if (e.key === "Home") nextVal = DEFAULT_SIZES[side];
      else return;
      e.preventDefault();
      commitLayout({
        ...cur,
        preset: undefined,
        sizes: { ...cur.sizes, [side]: nextVal },
      });
    },
    [isMobile, commitLayout],
  );

  const handleSplitterReset = useCallback(
    (side: SideZone) => {
      const cur = layoutRef.current;
      commitLayout({
        ...cur,
        sizes: { ...cur.sizes, [side]: DEFAULT_SIZES[side] },
      });
    },
    [commitLayout],
  );

  // ---- Drag to move / float / dock ----

  const computeZoneRects = useCallback((): Record<DockZone, FloatRect> => {
    const desk = deskRef.current;
    const d = desk
      ? desk.getBoundingClientRect()
      : new DOMRect(0, 48, window.innerWidth, window.innerHeight - 48);
    const cx = d.left + d.width / 2;
    const cy = d.top + d.height / 2;
    return {
      left: { x: d.left, y: d.top, w: DROP_EDGE, h: d.height },
      right: { x: d.right - DROP_EDGE, y: d.top, w: DROP_EDGE, h: d.height },
      bottom: {
        x: d.left + DROP_EDGE,
        y: d.bottom - DROP_EDGE,
        w: Math.max(0, d.width - 2 * DROP_EDGE),
        h: DROP_EDGE,
      },
      center: { x: cx - 95, y: cy - 55, w: 190, h: 110 },
    };
  }, []);

  const hitTestZone = useCallback(
    (x: number, y: number, rects: Record<DockZone, FloatRect>): DockZone | null => {
      for (const z of HIT_ORDER) {
        const r = rects[z];
        if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) return z;
      }
      return null;
    },
    [],
  );

  const computeInsertionIndex = useCallback(
    (dragId: PanelId, zone: DockZone, clientX: number, clientY: number): number => {
      const horizontal = zone === "bottom";
      const pos = horizontal ? clientX : clientY;
      const siblings = getDockedPanels(layoutRef.current, zone).filter((pid) => pid !== dragId);
      for (let i = 0; i < siblings.length; i++) {
        const el = panelRefs.current[siblings[i]];
        if (!el) continue;
        const r = el.getBoundingClientRect();
        const mid = horizontal ? r.left + r.width / 2 : r.top + r.height / 2;
        if (pos < mid) return i;
      }
      return siblings.length;
    },
    [],
  );

  const handleHeadPointerDown = useCallback(
    (id: PanelId, e: ReactPointerEvent<HTMLElement>) => {
      if (isMobile || e.button !== 0 || isInteractiveControl(e.target)) return;
      if (maximizedPanel === id) return;
      const head = e.currentTarget;
      const panelEl = panelRefs.current[id];
      if (!panelEl) return;

      const startRect = panelEl.getBoundingClientRect();
      const startClientX = e.clientX;
      const startClientY = e.clientY;
      const offX = startClientX - startRect.left;
      const offY = startClientY - startRect.top;
      let dragging = false;
      let currentTarget: DockZone | null = null;
      let rects: Record<DockZone, FloatRect> | null = null;

      head.setPointerCapture(e.pointerId);

      const onMove = (ev: PointerEvent) => {
        if (!dragging) {
          if (Math.hypot(ev.clientX - startClientX, ev.clientY - startClientY) < 6) return;
          dragging = true;
          setMenu(null);
          const cur = layoutRef.current;
          if (!cur.panels[id].floating) {
            const floatRect = clampFloatRect(
              {
                x: startRect.left,
                y: startRect.top,
                w: Math.max(startRect.width, 320),
                h: Math.min(Math.max(startRect.height, 220), window.innerHeight * 0.65),
              },
              window.innerWidth,
              window.innerHeight,
            );
            updateLayoutLive(floatPanel(cur, id, floatRect));
          }
          zCounterRef.current += 1;
          const z = zCounterRef.current;
          setZMap((prev) => ({ ...prev, [id]: z }));
          document.body.classList.add("is-dragging");
          rects = computeZoneRects();
          setDropHints({ rects, target: null });
        }

        const cur = layoutRef.current;
        const baseRect = cur.panels[id].rect ?? defaultFloatRect(id);
        const nextRect = clampFloatRect(
          { ...baseRect, x: ev.clientX - offX, y: ev.clientY - offY },
          window.innerWidth,
          window.innerHeight,
        );
        updateLayoutLive({
          ...cur,
          panels: {
            ...cur.panels,
            [id]: { ...cur.panels[id], rect: nextRect },
          },
        });

        if (rects) {
          const hit = hitTestZone(ev.clientX, ev.clientY, rects);
          if (hit !== currentTarget) {
            currentTarget = hit;
            setDropHints({ rects, target: hit });
          }
        }
      };

      const onEnd = (ev: PointerEvent) => {
        head.removeEventListener("pointermove", onMove);
        head.removeEventListener("pointerup", onEnd);
        head.removeEventListener("pointercancel", onEnd);
        if (!dragging) return;
        document.body.classList.remove("is-dragging");
        const finalTarget = ev.type === "pointerup" ? currentTarget : null;
        setDropHints(null);
        if (finalTarget) {
          const insertIdx = computeInsertionIndex(id, finalTarget, ev.clientX, ev.clientY);
          commitLayout(dockPanel(layoutRef.current, id, finalTarget, insertIdx));
        } else {
          saveLayout(layoutRef.current);
        }
      };

      head.addEventListener("pointermove", onMove);
      head.addEventListener("pointerup", onEnd);
      head.addEventListener("pointercancel", onEnd);
    },
    [
      isMobile,
      maximizedPanel,
      updateLayoutLive,
      computeZoneRects,
      defaultFloatRect,
      hitTestZone,
      computeInsertionIndex,
      commitLayout,
    ],
  );

  // ---- Panel resize grip ----

  const handleGripPointerDown = useCallback(
    (id: PanelId, e: ReactPointerEvent<HTMLDivElement>) => {
      if (isMobile || e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      const grip = e.currentTarget;
      const panelEl = panelRefs.current[id];
      if (!panelEl) return;

      grip.setPointerCapture(e.pointerId);
      const start = panelEl.getBoundingClientRect();
      const startX = e.clientX;
      const startY = e.clientY;
      document.body.classList.add("is-resizing");

      const onMove = (ev: PointerEvent) => {
        const dx = ev.clientX - startX;
        const dy = ev.clientY - startY;
        const cur = layoutRef.current;
        const p = cur.panels[id];
        if (p.floating) {
          const base = p.rect ?? defaultFloatRect(id);
          const nextRect = clampFloatRect(
            { ...base, w: start.width + dx, h: start.height + dy },
            window.innerWidth,
            window.innerHeight,
          );
          updateLayoutLive({
            ...cur,
            panels: { ...cur.panels, [id]: { ...p, rect: nextRect } },
          });
        } else {
          const nextH = Math.max(MIN_FLOAT_H, Math.round(start.height + dy));
          updateLayoutLive({
            ...cur,
            panels: { ...cur.panels, [id]: { ...p, height: nextH } },
          });
        }
      };

      const onEnd = () => {
        grip.removeEventListener("pointermove", onMove);
        grip.removeEventListener("pointerup", onEnd);
        grip.removeEventListener("pointercancel", onEnd);
        document.body.classList.remove("is-resizing");
        saveLayout(layoutRef.current);
      };

      grip.addEventListener("pointermove", onMove);
      grip.addEventListener("pointerup", onEnd);
      grip.addEventListener("pointercancel", onEnd);
    },
    [isMobile, defaultFloatRect, updateLayoutLive],
  );

  const handleGripReset = useCallback(
    (id: PanelId) => {
      commitLayout(resetPanelSize(layoutRef.current, id));
    },
    [commitLayout],
  );

  return {
    layout,
    isMobile,
    maximizedPanel,
    zMap,
    menu,
    dropHints,
    deskRef,
    dockRefs,
    panelRefs,
    windowsButtonRef,
    deskSize,
    shownSizes,
    dockCounts,
    raisePanel,
    openMenu,
    closeMenu,
    toggleWindowsMenu,
    openPanelMenu,
    handleToggleCollapse,
    handleToggleMaximize,
    handleHidePanel,
    handleSelectMobilePanel,
    handleResetLayout,
    handleSplitterPointerDown,
    handleSplitterKeyDown,
    handleSplitterReset,
    handleHeadPointerDown,
    handleGripPointerDown,
    handleGripReset,
  };
}

// ============================================================================
// Topbar Windows Menu Trigger
// ============================================================================

export function WindowsMenuButton({ controller }: { controller: WorkspaceController }) {
  const isOpen =
    Boolean(controller.menu) && controller.menu?.owner === controller.windowsButtonRef.current;

  return (
    <button
      ref={controller.windowsButtonRef}
      type="button"
      onClick={controller.toggleWindowsMenu}
      aria-haspopup="menu"
      aria-expanded={isOpen}
      className="flex items-center gap-1 px-2 py-1 rounded border cursor-pointer"
      style={{
        borderColor: isOpen ? "var(--color-brand)" : "var(--color-border)",
        background: isOpen ? "var(--color-surface-2)" : "transparent",
      }}
      title="Show, hide, or reset workspace panels"
    >
      <LayoutGrid className="w-3.5 h-3.5" />
      <span>Windows</span>
    </button>
  );
}

// ============================================================================
// Workspace Desk (4-zone CSS Grid + zero-unmount portal hosts + overlays)
// ============================================================================

interface WorkspaceDeskProps {
  controller: WorkspaceController;
  panels: Record<PanelId, ReactNode>;
  panelBadges?: Partial<Record<PanelId, ReactNode>>;
}

export function WorkspaceDesk({ controller, panels, panelBadges }: WorkspaceDeskProps) {
  const {
    layout,
    isMobile,
    maximizedPanel,
    zMap,
    deskRef,
    dockRefs,
    panelRefs,
    shownSizes,
    dockCounts,
  } = controller;

  const hostElsRef = useRef<Record<PanelId, HTMLDivElement> | null>(null);
  if (!hostElsRef.current) {
    hostElsRef.current = {
      data: createHostEl("data"),
      editor: createHostEl("editor"),
      preview: createHostEl("preview"),
      agent: createHostEl("agent"),
    };
  }
  const hostEls = hostElsRef.current;

  // Place stable panel hosts into their target docks in order — only moves DOM node when zone/index changes
  useLayoutEffect(() => {
    for (const zone of DOCK_ZONES) {
      const dockEl = dockRefs.current[zone];
      if (!dockEl) continue;
      const orderedIds = getZonePanelOrder(layout, zone);
      orderedIds.forEach((id, idx) => {
        const host = hostEls[id];
        const at = dockEl.children[idx] ?? null;
        if (at !== host) {
          dockEl.insertBefore(host, at);
        }
      });
    }
  }, [layout, dockRefs, hostEls]);

  const deskStyle = useMemo<React.CSSProperties>(() => {
    if (isMobile) return {};
    const l = shownSizes.left;
    const r = shownSizes.right;
    const b = shownSizes.bottom;
    return {
      gridTemplateColumns: `${px(l)} ${px(l ? SPLITTER_SIZE : 0)} minmax(0, 1fr) ${px(r ? SPLITTER_SIZE : 0)} ${px(r)}`,
      gridTemplateRows: `minmax(0, 1fr) ${px(b ? SPLITTER_SIZE : 0)} ${px(b)}`,
    };
  }, [isMobile, shownSizes]);

  return (
    <>
      <main
        ref={deskRef}
        aria-label="Workspace"
        className={`desk${isMobile ? " is-mobile" : ""}`}
        style={deskStyle}
      >
        {DOCK_ZONES.map((zone) => (
          <div
            key={zone}
            ref={(el) => {
              dockRefs.current[zone] = el;
            }}
            className={`dock${dockCounts[zone] === 0 ? " is-empty" : ""}`}
            data-dock={zone}
          />
        ))}

        {SIDE_ZONES.map((side) => {
          const isHoriz = side === "bottom";
          const minVal =
            side === "left" ? MIN_LEFT : side === "right" ? MIN_RIGHT : MIN_BOTTOM;
          return (
            <div
              key={side}
              role="separator"
              tabIndex={0}
              aria-orientation={isHoriz ? "horizontal" : "vertical"}
              aria-label={`Resize ${side} dock`}
              aria-valuenow={shownSizes[side]}
              aria-valuemin={minVal}
              data-split={side}
              hidden={isMobile || dockCounts[side] === 0 || maximizedPanel !== null}
              className={`splitter${isHoriz ? " splitter-h" : ""}`}
              onPointerDown={(e) => controller.handleSplitterPointerDown(side, e)}
              onKeyDown={(e) => controller.handleSplitterKeyDown(side, e)}
              onDoubleClick={() => controller.handleSplitterReset(side)}
            />
          );
        })}

        {PANEL_IDS.map((id) => {
          const meta = PANEL_META[id];
          const pState = layout.panels[id];
          const isActiveMobile = isMobile && layout.activeMobilePanel === id;
          const isFloating = !isMobile && pState.floating && !pState.hidden && maximizedPanel !== id;
          const isMaximized = !isMobile && maximizedPanel === id;
          const isHidden = !isMobile && pState.hidden && !isMaximized;
          const isCollapsed = !isMobile && pState.collapsed && !isMaximized;
          const hasCustomHeight =
            !isMobile &&
            !isFloating &&
            !isMaximized &&
            !isCollapsed &&
            pState.height !== null &&
            pState.zone !== "bottom";

          const panelStyle: React.CSSProperties = {};
          if (isFloating && pState.rect) {
            panelStyle.left = px(pState.rect.x);
            panelStyle.top = px(pState.rect.y);
            panelStyle.width = px(pState.rect.w);
            if (!isCollapsed) panelStyle.height = px(pState.rect.h);
            panelStyle.zIndex = zMap[id];
          } else if (hasCustomHeight && pState.height !== null) {
            panelStyle.height = px(pState.height);
          }

          const classNames = [
            "panel",
            isHidden ? "is-hidden" : "",
            isCollapsed ? "is-collapsed" : "",
            isFloating ? "is-floating" : "",
            isMaximized ? "is-maximized" : "",
            isActiveMobile ? "is-active" : "",
            hasCustomHeight ? "has-size" : "",
          ]
            .filter(Boolean)
            .join(" ");

          const collapseVerb = isCollapsed ? "Expand" : "Collapse";
          const maxVerb = isMaximized ? "Restore" : "Maximize";
          const menuOpen =
            Boolean(controller.menu) &&
            controller.menu?.owner.dataset.panelMenu === id;

          return createPortal(
            <section
              key={id}
              id={`panel-${id}`}
              ref={(el) => {
                panelRefs.current[id] = el;
              }}
              className={classNames}
              data-panel={id}
              data-grow={meta.grow ? "" : undefined}
              role="region"
              aria-labelledby={`panel-${id}-title`}
              style={panelStyle}
              onPointerDownCapture={() => controller.raisePanel(id)}
            >
              <header
                className="panel-head"
                onPointerDown={(e) => controller.handleHeadPointerDown(id, e)}
                onDoubleClick={(e) => {
                  if (isMobile || isInteractiveControl(e.target)) return;
                  controller.handleToggleCollapse(id);
                }}
              >
                <span className="panel-icon" aria-hidden="true">
                  {meta.icon}
                </span>
                <h2 id={`panel-${id}-title`} className="panel-title">
                  {meta.title}
                </h2>
                {panelBadges?.[id] && (
                  <div className="panel-badge">{panelBadges[id]}</div>
                )}
                <div className="panel-tools">
                  <button
                    type="button"
                    className="panel-btn"
                    aria-label={`${collapseVerb} ${meta.title}`}
                    aria-controls={`panel-${id}-body`}
                    aria-expanded={!isCollapsed}
                    title={`${collapseVerb} ${meta.title}`}
                    onClick={() => controller.handleToggleCollapse(id)}
                  >
                    {isCollapsed ? "▸" : "▾"}
                  </button>
                  <button
                    type="button"
                    className="panel-btn"
                    aria-label={`${maxVerb} ${meta.title}`}
                    aria-pressed={isMaximized}
                    title={`${maxVerb} ${meta.title}`}
                    onClick={() => controller.handleToggleMaximize(id)}
                  >
                    {isMaximized ? "⤡" : "⤢"}
                  </button>
                  <button
                    type="button"
                    className="panel-btn"
                    data-panel-menu={id}
                    aria-label={`${meta.title} window options`}
                    aria-haspopup="menu"
                    aria-expanded={menuOpen}
                    title={`${meta.title} window options`}
                    onClick={(e) => controller.openPanelMenu(id, e.currentTarget)}
                  >
                    ⋮
                  </button>
                  <button
                    type="button"
                    className="panel-btn"
                    aria-label={`Hide ${meta.title}`}
                    title={`Hide ${meta.title}`}
                    onClick={() => controller.handleHidePanel(id)}
                  >
                    ×
                  </button>
                </div>
              </header>

              <div id={`panel-${id}-body`} className="panel-body flush">
                {panels[id]}
              </div>

              <div
                className="panel-grip"
                aria-hidden="true"
                onPointerDown={(e) => controller.handleGripPointerDown(id, e)}
                onDoubleClick={() => controller.handleGripReset(id)}
              />
            </section>,
            hostEls[id],
          );
        })}
      </main>

      {/* Mobile bottom tabbar */}
      <MobileTabbar controller={controller} />

      {/* Drag drop hints overlay */}
      {controller.dropHints && (
        <div className="drop-hints" aria-hidden="true">
          {DOCK_ZONES.map((z) => {
            const r = controller.dropHints!.rects[z];
            return (
              <div
                key={z}
                className={`drop-hint${controller.dropHints!.target === z ? " is-target" : ""}`}
                data-zone={z}
                style={{
                  left: px(r.x),
                  top: px(r.y),
                  width: px(r.w),
                  height: px(r.h),
                }}
              >
                Dock {z}
              </div>
            );
          })}
        </div>
      )}

      {/* Accessible popup menu */}
      {controller.menu && <PopupMenu menu={controller.menu} onClose={controller.closeMenu} />}
    </>
  );
}

// ============================================================================
// Mobile Bottom Tabbar (WAI-ARIA tablist)
// ============================================================================

function MobileTabbar({ controller }: { controller: WorkspaceController }) {
  const active = controller.layout.activeMobilePanel;
  const tabRefs = useRef<Record<PanelId, HTMLButtonElement | null>>({
    data: null,
    editor: null,
    preview: null,
    agent: null,
  });

  const handleKeyDown = (idx: number, e: ReactKeyboardEvent<HTMLButtonElement>) => {
    let nextIdx = idx;
    if (e.key === "ArrowRight") nextIdx = (idx + 1) % PANEL_IDS.length;
    else if (e.key === "ArrowLeft") nextIdx = (idx - 1 + PANEL_IDS.length) % PANEL_IDS.length;
    else if (e.key === "Home") nextIdx = 0;
    else if (e.key === "End") nextIdx = PANEL_IDS.length - 1;
    else return;
    e.preventDefault();
    const nextId = PANEL_IDS[nextIdx];
    controller.handleSelectMobilePanel(nextId);
    tabRefs.current[nextId]?.focus();
  };

  return (
    <nav className="tabbar" role="tablist" aria-label="Workspace panels">
      {PANEL_IDS.map((id, idx) => {
        const meta = PANEL_META[id];
        const selected = active === id;
        return (
          <button
            key={id}
            ref={(el) => {
              tabRefs.current[id] = el;
            }}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-controls={`panel-${id}`}
            tabIndex={selected ? 0 : -1}
            className="tab"
            onClick={() => controller.handleSelectMobilePanel(id)}
            onKeyDown={(e) => handleKeyDown(idx, e)}
          >
            <span className="tab-icon" aria-hidden="true">
              {meta.icon}
            </span>
            <span className="tab-label">{meta.shortTitle}</span>
          </button>
        );
      })}
    </nav>
  );
}

// ============================================================================
// Accessible Popup Menu (role="menu")
// ============================================================================

function PopupMenu({
  menu,
  onClose,
}: {
  menu: OpenMenuState;
  onClose: (restoreFocus?: boolean) => void;
}) {
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = menuRef.current;
    if (!el) return;
    // Focus first enabled item
    el.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus();

    const onPointerDown = (e: PointerEvent) => {
      const target = e.target;
      if (!(target instanceof Node)) return;
      if (!el.contains(target) && !menu.owner.contains(target)) {
        onClose(false);
      }
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => document.removeEventListener("pointerdown", onPointerDown, true);
  }, [menu, onClose]);

  const handleKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const el = menuRef.current;
    if (!el) return;
    const buttons = Array.from(el.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"));
    const idx = buttons.indexOf(document.activeElement as HTMLButtonElement);

    if (e.key === "Escape") {
      e.preventDefault();
      onClose(true);
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (buttons.length === 0) return;
      const next =
        e.key === "ArrowDown"
          ? (idx + 1) % buttons.length
          : (idx - 1 + buttons.length) % buttons.length;
      buttons[next]?.focus();
    } else if (e.key === "Home") {
      e.preventDefault();
      buttons[0]?.focus();
    } else if (e.key === "End") {
      e.preventDefault();
      buttons[buttons.length - 1]?.focus();
    } else if (e.key === "Tab") {
      onClose(false);
    }
  };

  return (
    <div
      ref={menuRef}
      role="menu"
      className="panel-menu"
      style={{ left: px(menu.left), top: px(menu.top) }}
      onKeyDown={handleKeyDown}
    >
      {menu.items.map((item, i) => {
        if (item === "separator") {
          return <hr key={`sep-${i}`} role="separator" />;
        }
        const isCheck = item.checked !== undefined;
        return (
          <button
            key={`${item.label}-${i}`}
            type="button"
            role={isCheck ? "menuitemcheckbox" : "menuitem"}
            aria-checked={isCheck ? item.checked : undefined}
            disabled={Boolean(item.disabled)}
            onClick={() => {
              onClose(true);
              item.action();
            }}
          >
            {item.label}
          </button>
        );
      })}
    </div>
  );
}
