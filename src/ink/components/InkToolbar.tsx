/**
 * Compact ink tool strip. Every control has working behaviour; touch targets ≥ 44 CSS px.
 * Binds to an InkDocumentView through its ref handle.
 */
import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import type { EditTool, InkTool, ToolSettings } from '@/contracts/ink';
import type { InkDocumentHandle, InkDocumentViewState } from './InkDocumentView';
import {
  ERASER_SIZES,
  HIGHLIGHTER_COLORS,
  HIGHLIGHTER_WIDTHS,
  PENCIL_WIDTHS,
  PEN_COLORS,
  PEN_WIDTHS,
  isInkTool,
  useToolSettings,
} from '../store/toolSettings';
import { Icon } from './icons';
import { SaveStatusIndicator } from './SaveStatusIndicator';
import '../ink.css';

const EMPTY_VIEW: InkDocumentViewState = {
  canUndo: false,
  canRedo: false,
  hasSelection: false,
  selectionCount: 0,
  gesture: 'idle',
  zoom: 1,
};

/** Reactive view state of an InkDocumentView handle (re-subscribes if the handle changes). */
export function useInkViewState(target: RefObject<InkDocumentHandle | null>): InkDocumentViewState {
  const [state, setState] = useState<InkDocumentViewState>(() => target.current?.getViewState() ?? EMPTY_VIEW);
  const bound = useRef<InkDocumentHandle | null>(null);
  const unsub = useRef<(() => void) | null>(null);
  useEffect(() => {
    const h = target.current;
    if (h === bound.current) return;
    unsub.current?.();
    bound.current = h;
    if (h) {
      setState(h.getViewState());
      unsub.current = h.subscribe(() => setState(h.getViewState()));
    } else {
      unsub.current = null;
      setState(EMPTY_VIEW);
    }
  });
  useEffect(() => () => unsub.current?.(), []);
  return state;
}

type Popover = null | 'style' | 'eraser';

const TOOL_LABEL: Record<EditTool, string> = {
  pen: 'Pen',
  pencil: 'Pencil',
  highlighter: 'Highlighter',
  'eraser-stroke': 'Eraser (whole stroke)',
  'eraser-partial': 'Eraser (part of stroke)',
  lasso: 'Lasso select',
};

export type InkToolbarProps = {
  target: RefObject<InkDocumentHandle | null>;
  /** Show the Read/Write toggle (hide where the view forces ink mode, e.g. the notebook). */
  showModeToggle?: boolean;
  className?: string;
  /** Extra controls appended at the end of the strip (e.g. page options). */
  children?: ReactNode;
  /**
   * Floating variant (textbook reader): only a prominent Write toggle (+ save status) sits in place; the
   * tools appear as a floating palette while Write is on. Requires showModeToggle.
   */
  floating?: boolean;
};

function ToolButton(props: { label: string; icon: string; active?: boolean; disabled?: boolean; onClick(): void; children?: ReactNode }) {
  return (
    <button
      type="button"
      className={`ink-btn${props.active ? ' ink-btn--active' : ''}`}
      aria-label={props.label}
      title={props.label}
      aria-pressed={props.active === undefined ? undefined : props.active}
      disabled={props.disabled}
      onClick={props.onClick}
    >
      <Icon name={props.icon} />
      {props.children}
    </button>
  );
}

export function InkToolbar({ target, showModeToggle = true, className, children, floating = false }: InkToolbarProps) {
  const [settings, set] = useToolSettings();
  const view = useInkViewState(target);
  const [popover, setPopover] = useState<Popover>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const paletteRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!popover) return;
    const onDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setPopover(null);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setPopover(null);
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey);
    };
  }, [popover]);

  const inkMode = settings.mode === 'ink' || !showModeToggle;
  const tool = settings.tool;
  const styleTool: InkTool = isInkTool(tool) ? tool : 'pen';
  const style = settings[styleTool];
  const eraserActive = tool === 'eraser-stroke' || tool === 'eraser-partial';

  const pickTool = (t: EditTool) => {
    if (t === tool && (isInkTool(t) || eraserActive)) {
      setPopover((p) => (p ? null : isInkTool(t) ? 'style' : 'eraser'));
      return;
    }
    setPopover(null);
    set({ tool: t, ...(showModeToggle ? { mode: 'ink' as const } : {}) });
  };

  const colors = styleTool === 'highlighter' ? HIGHLIGHTER_COLORS : PEN_COLORS;
  const widths = styleTool === 'highlighter' ? HIGHLIGHTER_WIDTHS : styleTool === 'pencil' ? PENCIL_WIDTHS : PEN_WIDTHS;
  const h = () => target.current;
  const anchorEl = floating ? paletteRef.current ?? rootRef.current : rootRef.current;
  const rootRect = popover ? anchorEl?.getBoundingClientRect() : undefined;
  const popStyle = rootRect ? { top: rootRect.bottom + 4, left: Math.max(8, rootRect.left + 8) } : undefined;
  const setStyle = (t: InkTool, v: { color: string; width: number }) => {
    const patch: Partial<ToolSettings> = {};
    patch[t] = v;
    set(patch);
  };

  const tools = (
    <>
      <div className={`ink-group${inkMode ? '' : ' ink-group--dim'}`} role="group" aria-label="Tools">
        <ToolButton label="Pen" icon="pen" active={inkMode && tool === 'pen'} onClick={() => pickTool('pen')} />
        <ToolButton label="Pencil" icon="pencil" active={inkMode && tool === 'pencil'} onClick={() => pickTool('pencil')} />
        <ToolButton label="Highlighter" icon="highlighter" active={inkMode && tool === 'highlighter'} onClick={() => pickTool('highlighter')} />
        <ToolButton
          label={eraserActive ? TOOL_LABEL[tool] : 'Eraser'}
          icon="eraser"
          active={inkMode && eraserActive}
          onClick={() => pickTool(eraserActive ? tool : 'eraser-stroke')}
        />
        <ToolButton label="Lasso select" icon="lasso" active={inkMode && tool === 'lasso'} onClick={() => pickTool('lasso')} />
      </div>

      {view.hasSelection && (
        <div className="ink-group ink-group--selection" role="group" aria-label={`${view.selectionCount} selected`}>
          <span className="ink-sel-count">{view.selectionCount} selected</span>
          <ToolButton label="Copy selection" icon="copy" onClick={() => h()?.copySelection()} />
          <ToolButton label="Delete selection" icon="trash" onClick={() => h()?.deleteSelection()} />
          <ToolButton label="Deselect" icon="close" onClick={() => h()?.clearSelection()} />
        </div>
      )}

      <div className="ink-group" role="group" aria-label="Colour and width">
        <button
          type="button"
          className={`ink-btn ink-swatch-btn${popover === 'style' ? ' ink-btn--active' : ''}`}
          aria-label={`Colour and width for ${styleTool}`}
          aria-expanded={popover === 'style'}
          title="Colour and width"
          onClick={() => setPopover((p) => (p === 'style' ? null : 'style'))}
        >
          <span className="ink-swatch" style={{ background: style.color, height: Math.max(3, Math.min(14, style.width * 1.5)) }} />
        </button>
        {settings.favorites.map((f, i) => (
          <button
            key={i}
            type="button"
            className={`ink-btn ink-fav${tool === f.tool && style.color === f.color && style.width === f.width ? ' ink-btn--active' : ''}`}
            aria-label={`Favourite ${i + 1}: ${f.tool}, width ${f.width}`}
            title={`Favourite ${i + 1}`}
            onClick={() => {
              setPopover(null);
              const patch: Partial<ToolSettings> = { tool: f.tool };
              patch[f.tool] = { color: f.color, width: f.width };
              if (showModeToggle) patch.mode = 'ink';
              set(patch);
            }}
          >
            <span className={`ink-fav-dot ink-fav-dot--${f.tool}`} style={{ background: f.color }} />
          </button>
        ))}
      </div>

      <div className="ink-group" role="group" aria-label="History">
        <ToolButton label="Undo" icon="undo" disabled={!view.canUndo} onClick={() => h()?.undo()} />
        <ToolButton label="Redo" icon="redo" disabled={!view.canRedo} onClick={() => h()?.redo()} />
      </div>

      <div className="ink-group" role="group" aria-label="Zoom">
        <ToolButton label="Zoom out" icon="zoomOut" disabled={view.zoom <= 0.5} onClick={() => h()?.zoomOut()} />
        <button type="button" className="ink-btn ink-btn--text" aria-label={`Fit width (now ${Math.round(view.zoom * 100)}%)`} title="Fit width" onClick={() => h()?.fitWidth()}>
          {Math.round(view.zoom * 100)}%
        </button>
        <ToolButton label="Zoom in" icon="zoomIn" disabled={view.zoom >= 3} onClick={() => h()?.zoomIn()} />
      </div>

      <div className="ink-group" role="group" aria-label="Touch">
        <button
          type="button"
          className={`ink-btn ink-btn--text${settings.fingerDrawing ? ' ink-btn--active' : ''}`}
          aria-pressed={settings.fingerDrawing}
          title={settings.fingerDrawing ? 'Finger drawing is on (two fingers scroll/zoom)' : 'Pencil only (fingers scroll)'}
          onClick={() => set({ fingerDrawing: !settings.fingerDrawing })}
        >
          <Icon name={settings.fingerDrawing ? 'hand' : 'penOnly'} size={20} />
          <span className="ink-btn-label">{settings.fingerDrawing ? 'Finger draws' : 'Pencil only'}</span>
        </button>
      </div>

    </>
  );

  return (
    <div ref={rootRef} className={`ink-toolbar${floating ? ' ink-toolbar--floating' : ''}${className ? ` ${className}` : ''}`} role="toolbar" aria-label="Writing tools">
      {showModeToggle && floating && (
        <button
          type="button"
          className="ink-write-toggle"
          aria-pressed={settings.mode === 'ink'}
          title={settings.mode === 'ink' ? 'Writing: Apple Pencil writes on the page. Tap to go back to reading.' : 'Write on the page with Apple Pencil'}
          onClick={() => set({ mode: settings.mode === 'ink' ? 'read' : 'ink' })}
        >
          <Icon name="write" size={20} /> Write
        </button>
      )}
      {showModeToggle && !floating && (
        <div className="ink-segment" role="group" aria-label="Mode">
          <button type="button" className={`ink-seg${settings.mode === 'read' ? ' ink-seg--on' : ''}`} aria-pressed={settings.mode === 'read'} onClick={() => set({ mode: 'read' })}>
            <Icon name="read" size={20} /> Read
          </button>
          <button type="button" className={`ink-seg${settings.mode === 'ink' ? ' ink-seg--on' : ''}`} aria-pressed={settings.mode === 'ink'} onClick={() => set({ mode: 'ink' })}>
            <Icon name="write" size={20} /> Write
          </button>
        </div>
      )}

      {floating ? (
        <>
          <SaveStatusIndicator compact />
          {inkMode && (
            <div ref={paletteRef} className="ink-palette" role="group" aria-label="Pen tools">
              {tools}
            </div>
          )}
        </>
      ) : (
        tools
      )}
      {children}
      {!floating && <div className="ink-toolbar-spacer" />}
      {!floating && <SaveStatusIndicator compact />}

      {popover === 'style' && (
        <div className="ink-popover" style={popStyle} role="dialog" aria-label={`${styleTool} colour and width`}>
          <div className="ink-pop-title">{styleTool === 'pen' ? 'Pen' : styleTool === 'pencil' ? 'Pencil' : 'Highlighter'}</div>
          <div className="ink-pop-row" role="radiogroup" aria-label="Colour">
            {colors.map((c) => (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={style.color === c}
                aria-label={`Colour ${c}`}
                className={`ink-color${style.color === c ? ' ink-color--on' : ''}`}
                style={{ background: c }}
                onClick={() => setStyle(styleTool, { ...style, color: c })}
              />
            ))}
          </div>
          <div className="ink-pop-row" role="radiogroup" aria-label="Width">
            {widths.map((w) => (
              <button
                key={w}
                type="button"
                role="radio"
                aria-checked={style.width === w}
                aria-label={`Width ${w}`}
                className={`ink-width${style.width === w ? ' ink-width--on' : ''}`}
                onClick={() => setStyle(styleTool, { ...style, width: w })}
              >
                <span style={{ width: Math.min(28, w * (styleTool === 'highlighter' ? 1 : 2.5)), height: Math.min(28, w * (styleTool === 'highlighter' ? 1 : 2.5)), background: style.color, opacity: styleTool === 'highlighter' ? 0.6 : 1 }} />
              </button>
            ))}
          </div>
          <div className="ink-pop-sub">Save current as favourite</div>
          <div className="ink-pop-row">
            {settings.favorites.map((_, i) => (
              <button
                key={i}
                type="button"
                className="ink-btn ink-btn--text"
                onClick={() =>
                  set((s) => ({ favorites: s.favorites.map((f, j) => (j === i ? { tool: styleTool, color: style.color, width: style.width } : f)) }))
                }
              >
                Slot {i + 1}
              </button>
            ))}
          </div>
        </div>
      )}

      {popover === 'eraser' && (
        <div className="ink-popover" style={popStyle} role="dialog" aria-label="Eraser options">
          <div className="ink-pop-title">Eraser</div>
          <div className="ink-pop-row" role="radiogroup" aria-label="Eraser type">
            <button type="button" role="radio" aria-checked={tool === 'eraser-stroke'} className={`ink-chip${tool === 'eraser-stroke' ? ' ink-chip--on' : ''}`} onClick={() => set({ tool: 'eraser-stroke' })}>
              Whole stroke
            </button>
            <button type="button" role="radio" aria-checked={tool === 'eraser-partial'} className={`ink-chip${tool === 'eraser-partial' ? ' ink-chip--on' : ''}`} onClick={() => set({ tool: 'eraser-partial' })}>
              Part of stroke
            </button>
          </div>
          <div className="ink-pop-row" role="radiogroup" aria-label="Eraser size">
            {ERASER_SIZES.map((sz) => (
              <button key={sz} type="button" role="radio" aria-checked={settings.eraserSize === sz} aria-label={`Size ${sz}`} className={`ink-width${settings.eraserSize === sz ? ' ink-width--on' : ''}`} onClick={() => set({ eraserSize: sz })}>
                <span className="ink-eraser-dot" style={{ width: Math.min(32, sz / 2), height: Math.min(32, sz / 2) }} />
              </button>
            ))}
          </div>
          <button
            type="button"
            className="ink-btn ink-btn--text ink-btn--danger"
            onClick={() => {
              setPopover(null);
              h()?.clearPage();
            }}
          >
            Clear this page (can be undone)
          </button>
        </div>
      )}
    </div>
  );
}
