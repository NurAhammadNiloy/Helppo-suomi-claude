/**
 * Global tool settings store, persisted via kvSet('toolSettings').
 *
 * DEFAULT MODE = 'read': the textbook opens in reading mode so taps, selection and "Ask my
 * teacher" work; switching to Write is one tap on the toolbar. The notebook view forces ink mode
 * (it has no readable content), without changing the stored textbook mode.
 */
import { useSyncExternalStore } from 'react';
import type { EditTool, InkMode, InkTool, ToolSettings } from '@/contracts/ink';
import { kvGet, kvSet } from '@/storage/db';

export const TOOL_SETTINGS_KEY = 'toolSettings';

export const PEN_COLORS = ['#1d1d1f', '#1f4fa8', '#b3261e', '#2e7d32', '#6a3fa0', '#c25e00', '#6b6b6b'];
export const HIGHLIGHTER_COLORS = ['#ffd84d', '#8be28b', '#ff9ecf', '#8fd3ff', '#ffb870'];
export const PEN_WIDTHS = [1.2, 2, 3, 4.5, 7];
export const PENCIL_WIDTHS = [1.5, 2.4, 3.5, 5];
export const HIGHLIGHTER_WIDTHS = [10, 16, 24, 32];
/** Eraser diameter in on-screen CSS px (converted to logical units with the current scale). */
export const ERASER_SIZES = [12, 24, 40, 64];

export const TOOL_OPACITY: Record<InkTool, number> = { pen: 1, pencil: 0.9, highlighter: 0.35 };

export const DEFAULT_TOOL_SETTINGS: ToolSettings = {
  tool: 'pen',
  mode: 'read',
  fingerDrawing: false,
  pen: { color: '#1d1d1f', width: 2 },
  pencil: { color: '#4a4a4a', width: 2.4 },
  highlighter: { color: '#ffd84d', width: 16 },
  eraserSize: 24,
  favorites: [
    { tool: 'pen', color: '#1d1d1f', width: 2 },
    { tool: 'pen', color: '#1f4fa8', width: 2 },
    { tool: 'pen', color: '#b3261e', width: 2 },
    { tool: 'highlighter', color: '#ffd84d', width: 16 },
  ],
};

const EDIT_TOOLS: EditTool[] = ['pen', 'pencil', 'highlighter', 'eraser-stroke', 'eraser-partial', 'lasso'];
const INK_TOOLS: InkTool[] = ['pen', 'pencil', 'highlighter'];
const COLOR_RE = /^#[0-9a-fA-F]{6}$/;

function num(v: unknown, min: number, max: number, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : fallback;
}
function color(v: unknown, fallback: string): string {
  return typeof v === 'string' && COLOR_RE.test(v) ? v : fallback;
}
function toolStyle(v: unknown, fallback: { color: string; width: number }, maxW: number) {
  const o = (v ?? {}) as Record<string, unknown>;
  return { color: color(o.color, fallback.color), width: num(o.width, 0.5, maxW, fallback.width) };
}

/** Accept only well-formed values from storage; fall back to defaults field by field. */
export function sanitizeToolSettings(raw: unknown): ToolSettings {
  const d = DEFAULT_TOOL_SETTINGS;
  if (!raw || typeof raw !== 'object') return { ...d, favorites: d.favorites.map((f) => ({ ...f })) };
  const o = raw as Record<string, unknown>;
  const favorites = Array.isArray(o.favorites)
    ? o.favorites
        .filter((f): f is Record<string, unknown> => !!f && typeof f === 'object')
        .filter((f) => INK_TOOLS.includes(f.tool as InkTool))
        .map((f) => ({ tool: f.tool as InkTool, color: color(f.color, '#1d1d1f'), width: num(f.width, 0.5, 64, 2) }))
        .slice(0, 8)
    : [];
  return {
    tool: EDIT_TOOLS.includes(o.tool as EditTool) ? (o.tool as EditTool) : d.tool,
    mode: o.mode === 'ink' || o.mode === 'read' ? (o.mode as InkMode) : d.mode,
    fingerDrawing: typeof o.fingerDrawing === 'boolean' ? o.fingerDrawing : d.fingerDrawing,
    pen: toolStyle(o.pen, d.pen, 24),
    pencil: toolStyle(o.pencil, d.pencil, 24),
    highlighter: toolStyle(o.highlighter, d.highlighter, 64),
    eraserSize: num(o.eraserSize, 4, 160, d.eraserSize),
    favorites: favorites.length >= 3 ? favorites : d.favorites.map((f) => ({ ...f })),
  };
}

let current: ToolSettings = sanitizeToolSettings(undefined);
const listeners = new Set<() => void>();
let loadPromise: Promise<ToolSettings> | null = null;
let persistTimer: ReturnType<typeof setTimeout> | null = null;
let touched = false;

function emit() {
  for (const l of listeners) l();
}

export function getToolSettings(): ToolSettings {
  return current;
}

export type ToolSettingsPatch = Partial<ToolSettings> | ((s: ToolSettings) => Partial<ToolSettings>);

export function setToolSettings(patch: ToolSettingsPatch): void {
  const p = typeof patch === 'function' ? patch(current) : patch;
  current = sanitizeToolSettings({ ...current, ...p });
  touched = true;
  emit();
  if (persistTimer) clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    persistTimer = null;
    kvSet(TOOL_SETTINGS_KEY, current).catch((e: unknown) => {
      // Tool settings are a convenience; ink saving has its own visible status.
      console.warn('Could not save tool settings', e);
    });
  }, 250);
}

/** Load persisted settings once. Local changes made before the load finishes win. */
export function loadToolSettings(): Promise<ToolSettings> {
  if (!loadPromise) {
    loadPromise = kvGet<unknown>(TOOL_SETTINGS_KEY)
      .then((raw) => {
        if (raw !== undefined && !touched) {
          current = sanitizeToolSettings(raw);
          emit();
        }
        return current;
      })
      .catch(() => current);
  }
  return loadPromise;
}

export function subscribeToolSettings(fn: () => void): () => void {
  listeners.add(fn);
  void loadToolSettings();
  return () => listeners.delete(fn);
}

export function useToolSettings(): [ToolSettings, (patch: ToolSettingsPatch) => void] {
  const s = useSyncExternalStore(subscribeToolSettings, getToolSettings, getToolSettings);
  return [s, setToolSettings];
}

/** Style for a drawing tool from settings. */
export function styleFor(settings: ToolSettings, tool: InkTool): { tool: InkTool; color: string; width: number; opacity: number } {
  const s = settings[tool];
  return { tool, color: s.color, width: s.width, opacity: TOOL_OPACITY[tool] };
}

export function isInkTool(t: EditTool): t is InkTool {
  return t === 'pen' || t === 'pencil' || t === 'highlighter';
}

/** Test helper. */
export function _resetToolSettingsForTests(): void {
  current = sanitizeToolSettings(undefined);
  touched = false;
  loadPromise = null;
  if (persistTimer) clearTimeout(persistTimer);
  persistTimer = null;
  emit();
}
