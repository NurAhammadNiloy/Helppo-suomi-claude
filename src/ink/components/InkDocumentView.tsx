/**
 * InkDocumentView — fixed LOGICAL pages with an ink layer, in one of two layouts:
 *  - 'scroll' (default, notebook): vertical continuous scroll.
 *  - 'book' (textbook reader): one page (portrait) or a two-page spread (landscape) fitted to the view,
 *    turned with a finger swipe, the keyboard (left/right) or the handle (nextPage/prevPage). Pages that are not
 *    on the current spread stay mounted but hidden off-screen (layout checks and ink handles keep working).
 *    Zoom (pinch, double-tap, toolbar) scales the spread; above zoom 1 the view pans natively.
 *
 * Layout: everything (pages, gaps, padding) is in logical units × scale, scale = fitWidth × zoom
 * (zoom 0.5–3). Page content is rendered at logical size inside a wrapper scaled with a CSS
 * transform (origin top-left); ink canvases sit above it with pointer-events:none and the scroll
 * container routes pointers (see input/router.ts). Ink canvases are mounted only for the visible
 * pages ± 1; page models stay loaded for undo.
 */
import {
  forwardRef,
  memo,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import type { InkMode, InkPageSpec } from '@/contracts/ink';
import { kvGet, kvSet } from '@/storage/db';
import { DocumentInkController, type InkViewState } from '../controller';
import type { Vec } from '../core/geometry';
import { InkPointerRouter, type InkRouterHost } from '../input/router';
import {
  anchoredScroll,
  centeringMargin,
  clampZoom,
  docPointAt,
  fitWidthScale,
  ZOOM_STEP,
} from '../input/transform';
import { paperCssBackground } from '../render/paper';
import { subscribeToolSettings, getToolSettings } from '../store/toolSettings';
import { InkPageLayer } from './InkPageLayer';
import '../ink.css';

/** Layout in logical units. */
export const DOC_SIDE_PAD = 12;
export const DOC_TOP_PAD = 16;
export const DOC_PAGE_GAP = 24;
export const DOC_BOTTOM_PAD = 48;
/** Book layout margins in CSS px (room for the turn arrows and the page indicator). */
export const BOOK_PAD_X = 58;
export const BOOK_PAD_TOP = 14;
export const BOOK_PAD_BOTTOM = 60;

export type BookState = { pageIndex: number; spreadStart: number; perSpread: 1 | 2; pageCount: number };

export type InkDocumentViewState = InkViewState & { zoom: number };

export type InkDocumentHandle = {
  zoomIn(): void;
  zoomOut(): void;
  fitWidth(): void;
  setZoom(z: number): void;
  getZoom(): number;
  scrollToPage(inkPageId: string): void;
  /** Book layout: turn to the next / previous page or spread (no-op in scroll layout). */
  nextPage(): void;
  prevPage(): void;
  undo(): void;
  redo(): void;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  deleteSelection(): void;
  copySelection(): void;
  clearSelection(): void;
  /** Undoable. Defaults to the page currently in view. */
  clearPage(inkPageId?: string): void;
  getCurrentPageId(): string | null;
  getViewState(): InkDocumentViewState;
  /** Subscribe to view state changes (history, selection, zoom). */
  subscribe(fn: () => void): () => void;
};

export type InkDocumentViewProps = {
  documentId: string;
  pages: InkPageSpec[];
  initialInkPageId?: string;
  onVisiblePageChange?(inkPageId: string): void;
  className?: string;
  /** Force a mode regardless of the stored setting (the notebook always inks). */
  forceMode?: InkMode;
  /** Accessible name of the scroll region. */
  ariaLabel?: string;
  layout?: 'scroll' | 'book';
  /** Book layout: current page / spread changed. */
  onBookStateChange?(s: BookState): void;
};

type PinchState = {
  zoom0: number;
  scale0: number;
  c0: Vec;
  d0: number;
  contentRect0: DOMRect;
  k: number;
  c: Vec;
};

type PageBoxProps = {
  spec: InkPageSpec;
  side?: 'left' | 'right' | 'single' | 'hidden';
  top: number;
  left: number;
  scale: number;
  mounted: boolean;
  controller: DocumentInkController;
  notice: boolean;
};

const PageBox = memo(function PageBox({ spec, side, top, left, scale, mounted, controller, notice }: PageBoxProps) {
  const hidden = side === 'hidden';
  const style: CSSProperties = {
    left: hidden ? -100000 : left * scale,
    top: hidden ? 0 : top * scale,
    width: spec.width * scale,
    height: spec.height * scale,
    background: paperCssBackground(spec.paper),
  };
  return (
    <div
      className={`ink-page${side ? ` ink-page--${side}` : ''}`}
      data-ink-page-id={spec.inkPageId}
      style={style}
      aria-label={spec.label}
      aria-hidden={hidden || undefined}
    >
      {spec.renderContent && (
        <div className="ink-page-content" style={{ width: spec.width, height: spec.height, transform: `scale(${scale})` }}>
          {spec.renderContent()}
        </div>
      )}
      {(side === 'left' || side === 'right') && <div className="ink-gutter" aria-hidden="true" />}
      {mounted && <InkPageLayer controller={controller} spec={spec} scale={scale} />}
      {notice && (
        <div className="ink-revision-notice" role="note">
          These notes were written on an earlier version of this page. They are kept exactly where you wrote them.
        </div>
      )}
    </div>
  );
});

function isEditableTarget(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  if (!el || !el.tagName) return false;
  return el.isContentEditable || el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT';
}

export const InkDocumentView = forwardRef<InkDocumentHandle, InkDocumentViewProps>(function InkDocumentView(props, ref) {
  const { documentId, pages, initialInkPageId, onVisiblePageChange, className, forceMode, ariaLabel, onBookStateChange } = props;
  const book = props.layout === 'book';
  const scrollerRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);

  // One controller per documentId.
  const controller = useMemo(() => new DocumentInkController(documentId), [documentId]);
  // Deferred dispose survives React StrictMode's mount → unmount → mount check.
  useEffect(() => {
    controller.cancelDispose();
    return () => controller.scheduleDispose();
  }, [controller]);
  const onVisibleRef = useRef(onVisiblePageChange);
  onVisibleRef.current = onVisiblePageChange;

  const [mode, setMode] = useState<InkMode>(() => forceMode ?? getToolSettings().mode);
  useEffect(() => {
    controller.setSettingsOverride(forceMode ? { mode: forceMode } : {});
    const sync = () => {
      const s = getToolSettings();
      setMode(forceMode ?? s.mode);
      if (s.tool !== 'lasso') controller.clearSelection();
    };
    sync();
    return subscribeToolSettings(sync);
  }, [controller, forceMode]);

  // ---------------------------------------------------------------- layout
  const [viewport, setViewport] = useState({ width: 0, height: 0 });
  const [zoom, setZoomState] = useState(1);
  const zoomRef = useRef(1);
  zoomRef.current = zoom;
  const zoomTouched = useRef(false);

  useLayoutEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const measure = () => setViewport((v) => (v.width === el.clientWidth && v.height === el.clientHeight ? v : { width: el.clientWidth, height: el.clientHeight }));
    measure();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(measure);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);

  const logicalWidth = useMemo(() => Math.max(1, ...pages.map((p) => p.width)) + DOC_SIDE_PAD * 2, [pages]);
  const tops = useMemo(() => {
    const out: number[] = [];
    let y = DOC_TOP_PAD;
    for (const p of pages) {
      out.push(y);
      y += p.height + DOC_PAGE_GAP;
    }
    return { tops: out, total: y - DOC_PAGE_GAP + DOC_BOTTOM_PAD };
  }, [pages]);

  // ---- book layout: current page and spread
  const [pageIndex, setPageIndex] = useState(() => Math.max(0, pages.findIndex((p) => p.inkPageId === initialInkPageId)));
  const [turn, setTurn] = useState<'next' | 'prev' | null>(null);
  const perSpread: 1 | 2 = book && pages.length > 1 && viewport.width > viewport.height * 1.05 ? 2 : 1;
  const safeIndex = Math.min(pageIndex, Math.max(0, pages.length - 1));
  const spreadStart = perSpread === 2 ? safeIndex - (safeIndex % 2) : safeIndex;
  const spreadEnd = Math.min(pages.length - 1, spreadStart + perSpread - 1);
  const pageW = Math.max(1, ...pages.map((p) => p.width));
  const spreadW = perSpread * pageW;
  const spreadH = Math.max(1, ...pages.slice(spreadStart, spreadEnd + 1).map((p) => p.height));

  let scale: number;
  let contentW: number;
  let contentH = 0;
  let contentLeft: number;
  let contentTop = 0;
  let sizer = { width: 0, height: 0 };
  if (book) {
    const availW = Math.max(100, (viewport.width || 768) - 2 * BOOK_PAD_X);
    const availH = Math.max(100, (viewport.height || 1024) - BOOK_PAD_TOP - BOOK_PAD_BOTTOM);
    scale = Math.min(availW / spreadW, availH / spreadH) * zoom;
    contentW = spreadW * scale;
    contentH = spreadH * scale;
    contentLeft = Math.max(BOOK_PAD_X, ((viewport.width || 768) - contentW) / 2);
    contentTop = BOOK_PAD_TOP + Math.max(0, (availH - contentH) / 2);
    sizer = { width: Math.max(viewport.width, contentW + 2 * contentLeft), height: Math.max(viewport.height, contentTop + contentH + BOOK_PAD_BOTTOM) };
  } else {
    scale = fitWidthScale(viewport.width || 768, logicalWidth) * zoom;
    contentW = logicalWidth * scale;
    contentLeft = centeringMargin(viewport.width, contentW);
  }
  const scaleRef = useRef(scale);
  scaleRef.current = scale;
  const contentLeftRef = useRef(contentLeft);
  contentLeftRef.current = contentLeft;
  const contentTopRef = useRef(contentTop);
  contentTopRef.current = contentTop;

  // persisted zoom preference per document
  useEffect(() => {
    let cancelled = false;
    kvGet<number>(`inkZoom:${documentId}`)
      .then((z) => {
        if (!cancelled && typeof z === 'number' && !zoomTouched.current) setZoomState(clampZoom(z));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [documentId]);

  // ---------------------------------------------------------------- zoom with anchor
  const pendingAnchor = useRef<{ doc: Vec; client: Vec } | null>(null);
  const viewListeners = useRef(new Set<() => void>());
  const viewStateRef = useRef<InkDocumentViewState>({ ...controller.getState(), zoom });

  const emitView = useCallback(() => {
    const s = { ...controller.getState(), zoom: zoomRef.current };
    const p = viewStateRef.current;
    if (
      p.zoom === s.zoom &&
      p.canUndo === s.canUndo &&
      p.canRedo === s.canRedo &&
      p.hasSelection === s.hasSelection &&
      p.selectionCount === s.selectionCount &&
      p.gesture === s.gesture
    )
      return;
    viewStateRef.current = s;
    for (const l of viewListeners.current) l();
  }, [controller]);
  useEffect(() => controller.subscribe(emitView), [controller, emitView]);
  useEffect(() => emitView(), [zoom, emitView]);

  const applyZoom = useCallback(
    (next: number, anchorClient?: Vec) => {
      const el = scrollerRef.current;
      const z = clampZoom(next);
      zoomTouched.current = true;
      if (el) {
        const r = el.getBoundingClientRect();
        const client = anchorClient ?? { x: r.left + el.clientWidth / 2, y: r.top + el.clientHeight / 2 };
        const doc = docPointAt({
          client,
          scrollerOrigin: { x: r.left, y: r.top },
          scroll: { left: el.scrollLeft, top: el.scrollTop },
          contentLeft: contentLeftRef.current,
          contentTop: contentTopRef.current,
          scale: scaleRef.current,
        });
        pendingAnchor.current = { doc, client };
      }
      setZoomState(z);
      kvSet(`inkZoom:${documentId}`, z).catch(() => undefined);
    },
    [documentId],
  );

  useLayoutEffect(() => {
    const el = scrollerRef.current;
    const a = pendingAnchor.current;
    if (!el || !a) return;
    pendingAnchor.current = null;
    const r = el.getBoundingClientRect();
    const s = anchoredScroll({ doc: a.doc, client: a.client, scrollerOrigin: { x: r.left, y: r.top }, contentLeft, contentTop, scale });
    el.scrollLeft = s.scrollLeft;
    el.scrollTop = s.scrollTop;
  }, [scale, contentLeft, contentTop]);

  // ---------------------------------------------------------------- visibility / virtualization
  const [range, setRange] = useState({ first: 0, last: Math.min(pages.length - 1, 1) });
  const lastVisible = useRef<string | null>(null);
  const computeRange = useCallback(() => {
    const el = scrollerRef.current;
    if (!el || !pages.length) return;
    if (book) {
      setRange((r) => (r.first === spreadStart && r.last === spreadEnd ? r : { first: spreadStart, last: spreadEnd }));
      const id = pages[perSpread === 2 ? spreadStart : safeIndex]!.inkPageId;
      controller.currentPageId = id;
      if (id !== lastVisible.current) {
        lastVisible.current = id;
        onVisibleRef.current?.(id);
      }
      return;
    }
    const s = scaleRef.current;
    const top = el.scrollTop / s;
    const bottom = (el.scrollTop + (el.clientHeight || 800)) / s;
    const center = (top + bottom) / 2;
    let first = -1;
    let last = -1;
    let centerIdx = 0;
    let best = Infinity;
    tops.tops.forEach((t, i) => {
      const h = pages[i]!.height;
      if (t + h >= top && t <= bottom) {
        if (first < 0) first = i;
        last = i;
      }
      const d = center < t ? t - center : center > t + h ? center - (t + h) : 0;
      if (d < best) {
        best = d;
        centerIdx = i;
      }
    });
    if (first < 0) {
      first = centerIdx;
      last = centerIdx;
    }
    setRange((r) => (r.first === first && r.last === last ? r : { first, last }));
    const visibleId = pages[centerIdx]!.inkPageId;
    controller.currentPageId = visibleId;
    if (visibleId !== lastVisible.current) {
      lastVisible.current = visibleId;
      onVisibleRef.current?.(visibleId);
    }
  }, [pages, tops, controller, book, spreadStart, spreadEnd, perSpread, safeIndex]);

  const onBookRef = useRef(onBookStateChange);
  onBookRef.current = onBookStateChange;
  useEffect(() => {
    if (book) onBookRef.current?.({ pageIndex: safeIndex, spreadStart, perSpread, pageCount: pages.length });
  }, [book, safeIndex, spreadStart, perSpread, pages.length]);

  useLayoutEffect(() => {
    computeRange();
  }, [computeRange, scale, viewport.height]);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    let frame: number | null = null;
    const onScroll = () => {
      if (frame !== null) return;
      frame = requestAnimationFrame(() => {
        frame = null;
        computeRange();
      });
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      el.removeEventListener('scroll', onScroll);
      if (frame !== null) cancelAnimationFrame(frame);
    };
  }, [computeRange]);

  const mountedFrom = Math.max(0, range.first - 1);
  const mountedTo = Math.min(pages.length - 1, range.last + 1);

  // Load page models for mounted pages; forget models of removed pages.
  const [, setLoadedTick] = useState(0);
  useEffect(() => {
    controller.onPageLoaded = () => setLoadedTick((t) => t + 1);
  }, [controller]);
  for (let i = mountedFrom; i <= mountedTo; i++) {
    const p = pages[i];
    if (p) {
      const h = controller.ensurePage({
        inkPageId: p.inkPageId,
        width: p.width,
        height: p.height,
        templateVersion: p.templateVersion,
        contentRevision: p.contentRevision,
      });
      h.spec = { ...h.spec, contentRevision: p.contentRevision, templateVersion: p.templateVersion };
    }
  }
  useEffect(() => {
    controller.prunePages(new Set(pages.map((p) => p.inkPageId)));
  }, [controller, pages]);

  // ---------------------------------------------------------------- scroll to page
  const scrollToPage = useCallback(
    (id: string) => {
      const el = scrollerRef.current;
      const i = pages.findIndex((p) => p.inkPageId === id);
      if (i < 0) return;
      if (book) {
        setPageIndex((cur) => {
          if (cur !== i) setTurn(i > cur ? 'next' : 'prev');
          return i;
        });
        return;
      }
      if (!el) return;
      el.scrollTop = Math.max(0, (tops.tops[i]! - DOC_TOP_PAD) * scaleRef.current);
      computeRange();
    },
    [pages, tops, computeRange, book],
  );

  const perSpreadRef = useRef(perSpread);
  perSpreadRef.current = perSpread;
  const turnBy = useCallback(
    (dir: 1 | -1) => {
      if (!book) return;
      setPageIndex((cur) => {
        const step = perSpreadRef.current;
        const start = step === 2 ? cur - (cur % 2) : cur;
        const next = Math.min(pages.length - 1, Math.max(0, start + dir * step));
        if (next === start) return cur;
        setTurn(dir > 0 ? 'next' : 'prev');
        return next;
      });
    },
    [book, pages.length],
  );
  const turnRef = useRef(turnBy);
  turnRef.current = turnBy;
  // A turned page always starts at its top-left corner.
  useLayoutEffect(() => {
    if (!book) return;
    const el = scrollerRef.current;
    if (el) {
      el.scrollTop = 0;
      el.scrollLeft = 0;
    }
  }, [book, spreadStart]);
  useEffect(() => {
    if (!turn) return;
    const t = setTimeout(() => setTurn(null), 400);
    return () => clearTimeout(t);
  }, [turn, spreadStart]);

  // Book: keyboard left/right (and PageUp/PageDown) turn pages when focus is not in a text field.
  useEffect(() => {
    if (!book) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || isEditableTarget(e.target)) return;
      const el = scrollerRef.current;
      if (!el || !el.isConnected) return;
      if (e.key === 'ArrowRight' || e.key === 'PageDown') {
        e.preventDefault();
        turnBy(1);
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        turnBy(-1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [book, turnBy]);

  // Book: one-finger horizontal swipe turns the page; double-tap toggles zoom. Touch events are used (not
  // pointer events) because Safari may cancel pointer streams it pans. The ink router never captures
  // finger touches in pen-only mode, so this works in Read mode and in Pencil-only Write mode.
  useEffect(() => {
    const el = scrollerRef.current;
    if (!book || !el) return;
    let start: { x: number; y: number; t: number } | null = null;
    let lastTap: { x: number; y: number; t: number } | null = null;
    const isStylus = (t: Touch) => (t as Touch & { touchType?: string }).touchType === 'stylus';
    const onStart = (e: TouchEvent) => {
      if (e.touches.length !== 1 || isStylus(e.touches[0]!)) {
        start = null;
        return;
      }
      const s = controller.getSettings();
      if (s.mode === 'ink' && s.fingerDrawing) {
        start = null;
        return;
      }
      const t = e.touches[0]!;
      start = { x: t.clientX, y: t.clientY, t: Date.now() };
    };
    const onEnd = (e: TouchEvent) => {
      const st = start;
      start = null;
      if (!st || e.touches.length > 0) return;
      const t = e.changedTouches[0];
      if (!t) return;
      const dx = t.clientX - st.x;
      const dy = t.clientY - st.y;
      const dt = Date.now() - st.t;
      if (zoomRef.current <= 1.01 && Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.4 && dt < 900) {
        turnRef.current(dx < 0 ? 1 : -1);
        lastTap = null;
        return;
      }
      if (Math.abs(dx) < 12 && Math.abs(dy) < 12 && dt < 300) {
        const target = e.target as HTMLElement | null;
        if (target?.closest?.('button, a, input, select, textarea, label, [data-fi-word], .mask-cover')) {
          lastTap = null;
          return;
        }
        const now = Date.now();
        if (lastTap && now - lastTap.t < 320 && Math.hypot(t.clientX - lastTap.x, t.clientY - lastTap.y) < 40) {
          lastTap = null;
          e.preventDefault();
          applyZoomRef.current(zoomRef.current > 1.05 ? 1 : 2, { x: t.clientX, y: t.clientY });
          return;
        }
        lastTap = { x: t.clientX, y: t.clientY, t: now };
      }
    };
    el.addEventListener('touchstart', onStart, { passive: true });
    el.addEventListener('touchend', onEnd, { passive: false });
    return () => {
      el.removeEventListener('touchstart', onStart);
      el.removeEventListener('touchend', onEnd);
    };
  }, [book, controller]);
  const initialDone = useRef(false);
  useLayoutEffect(() => {
    if (initialDone.current || !viewport.width) return;
    initialDone.current = true;
    if (initialInkPageId) scrollToPage(initialInkPageId);
  }, [viewport.width, initialInkPageId, scrollToPage]);

  const applyZoomRef = useRef(applyZoom);
  applyZoomRef.current = applyZoom;

  // ---------------------------------------------------------------- pointer routing + pinch
  const pinch = useRef<PinchState | null>(null);
  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const host: InkRouterHost = {
      getSettings: () => controller.getSettings(),
      pageAt: (x, y) => controller.pageAt(x, y),
      pageGeometry: (id) => controller.pageGeometry(id),
      isInSelection: (id, p) => controller.isInSelection(id, p),
      begin: (k, id, s, info) => controller.begin(k, id, s, info),
      move: (s, p) => controller.move(s, p),
      end: (c) => controller.end(c),
      onStateChange: (s) => controller.onStateChange(s),
      pinchStart: (c, d) => {
        const content = contentRef.current;
        if (!content) return;
        pinch.current = { zoom0: zoomRef.current, scale0: scaleRef.current, c0: c, d0: d, contentRect0: content.getBoundingClientRect(), k: 1, c };
      },
      pinchMove: (c, d) => {
        const p = pinch.current;
        const content = contentRef.current;
        if (!p || !content) return;
        const k = clampZoom((p.zoom0 * d) / p.d0) / p.zoom0;
        p.k = k;
        p.c = c;
        const ox = p.c0.x - p.contentRect0.left;
        const oy = p.c0.y - p.contentRect0.top;
        content.style.transformOrigin = `${ox}px ${oy}px`;
        content.style.transform = `translate(${c.x - p.c0.x}px, ${c.y - p.c0.y}px) scale(${k})`;
      },
      pinchEnd: () => {
        const p = pinch.current;
        pinch.current = null;
        const content = contentRef.current;
        if (content) {
          content.style.transform = '';
          content.style.transformOrigin = '';
        }
        if (!p || Math.abs(p.k - 1) < 0.01) return;
        // The document point that was under the start centroid stays under the end centroid.
        const doc = { x: (p.c0.x - p.contentRect0.left) / p.scale0, y: (p.c0.y - p.contentRect0.top) / p.scale0 };
        pendingAnchor.current = { doc, client: p.c };
        zoomTouched.current = true;
        const z = clampZoom(p.zoom0 * p.k);
        setZoomState(z);
        kvSet(`inkZoom:${documentId}`, z).catch(() => undefined);
      },
    };
    const router = new InkPointerRouter(el, host);
    return router.attach();
  }, [controller, documentId]);

  // Keyboard undo/redo (hardware keyboard) when focus is not in a text field.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'z' || isEditableTarget(e.target)) return;
      const el = scrollerRef.current;
      if (!el || !el.isConnected) return;
      e.preventDefault();
      if (e.shiftKey) controller.redo();
      else controller.undo();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [controller]);

  // ---------------------------------------------------------------- imperative handle
  useImperativeHandle(
    ref,
    (): InkDocumentHandle => ({
      zoomIn: () => applyZoom(zoomRef.current * ZOOM_STEP),
      zoomOut: () => applyZoom(zoomRef.current / ZOOM_STEP),
      fitWidth: () => applyZoom(1),
      setZoom: (z) => applyZoom(z),
      getZoom: () => zoomRef.current,
      scrollToPage,
      nextPage: () => turnBy(1),
      prevPage: () => turnBy(-1),
      undo: () => void controller.undo(),
      redo: () => void controller.redo(),
      get canUndo() {
        return controller.history.canUndo;
      },
      get canRedo() {
        return controller.history.canRedo;
      },
      deleteSelection: () => void controller.deleteSelection(),
      copySelection: () => void controller.copySelection(),
      clearSelection: () => controller.clearSelection(),
      clearPage: (id) => void controller.clearPage(id ?? controller.currentPageId),
      getCurrentPageId: () => controller.currentPageId,
      getViewState: () => viewStateRef.current,
      subscribe: (fn) => {
        viewListeners.current.add(fn);
        return () => viewListeners.current.delete(fn);
      },
    }),
    [applyZoom, scrollToPage, controller, turnBy],
  );

  if (book) {
    const sideOf = (i: number): PageBoxProps['side'] => {
      if (i < spreadStart || i > spreadEnd) return 'hidden';
      if (perSpread === 1) return 'single';
      return i === spreadStart ? 'left' : 'right';
    };
    return (
      <div
        ref={scrollerRef}
        className={`ink-doc ink-doc--book ink-doc--${mode}${className ? ` ${className}` : ''}`}
        role="region"
        aria-label={ariaLabel ?? (mode === 'ink' ? 'Pages, writing mode' : 'Pages, reading mode')}
        data-ink-mode={mode}
        data-spread={perSpread}
        style={{ overflow: zoom > 1.01 ? 'auto' : 'hidden' }}
      >
        <div className="ink-book-sizer" style={{ width: sizer.width, height: sizer.height }}>
          <div
            ref={contentRef}
            className="ink-doc-content ink-book-spread"
            data-turn={turn ?? undefined}
            style={{ position: 'absolute', left: contentLeft, top: contentTop, width: contentW, height: contentH }}
          >
            {pages.map((spec, i) => (
              <PageBox
                key={spec.inkPageId}
                spec={spec}
                side={sideOf(i)}
                top={0}
                left={i === spreadEnd && perSpread === 2 && i !== spreadStart ? pageW : 0}
                scale={scale}
                mounted={i >= mountedFrom && i <= mountedTo}
                controller={controller}
                notice={!!controller.getHandle(spec.inkPageId)?.revisionMismatch}
              />
            ))}
          </div>
        </div>
      </div>
    );
  }

  const contentStyle: CSSProperties = {
    width: contentW,
    height: tops.total * scale,
    marginLeft: contentLeft,
  };

  return (
    <div
      ref={scrollerRef}
      className={`ink-doc ink-doc--${mode}${className ? ` ${className}` : ''}`}
      role="region"
      aria-label={ariaLabel ?? (mode === 'ink' ? 'Pages, writing mode' : 'Pages, reading mode')}
      data-ink-mode={mode}
    >
      <div ref={contentRef} className="ink-doc-content" style={contentStyle}>
        {pages.map((spec, i) => (
          <PageBox
            key={spec.inkPageId}
            spec={spec}
            top={tops.tops[i]!}
            left={DOC_SIDE_PAD + (logicalWidth - DOC_SIDE_PAD * 2 - spec.width) / 2}
            scale={scale}
            mounted={i >= mountedFrom && i <= mountedTo}
            controller={controller}
            notice={!!controller.getHandle(spec.inkPageId)?.revisionMismatch}
          />
        ))}
      </div>
    </div>
  );
});
