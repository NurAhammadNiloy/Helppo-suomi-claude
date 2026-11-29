/**
 * InkDocumentView — vertical continuous scroll of fixed LOGICAL pages with an ink layer.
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

export type InkDocumentViewState = InkViewState & { zoom: number };

export type InkDocumentHandle = {
  zoomIn(): void;
  zoomOut(): void;
  fitWidth(): void;
  setZoom(z: number): void;
  getZoom(): number;
  scrollToPage(inkPageId: string): void;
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
  top: number;
  left: number;
  scale: number;
  mounted: boolean;
  controller: DocumentInkController;
  notice: boolean;
};

const PageBox = memo(function PageBox({ spec, top, left, scale, mounted, controller, notice }: PageBoxProps) {
  const style: CSSProperties = {
    left: left * scale,
    top: top * scale,
    width: spec.width * scale,
    height: spec.height * scale,
    background: paperCssBackground(spec.paper),
  };
  return (
    <div className="ink-page" data-ink-page-id={spec.inkPageId} style={style} aria-label={spec.label}>
      {spec.renderContent && (
        <div className="ink-page-content" style={{ width: spec.width, height: spec.height, transform: `scale(${scale})` }}>
          {spec.renderContent()}
        </div>
      )}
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
  const { documentId, pages, initialInkPageId, onVisiblePageChange, className, forceMode, ariaLabel } = props;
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

  const fit = fitWidthScale(viewport.width || 768, logicalWidth);
  const scale = fit * zoom;
  const scaleRef = useRef(scale);
  scaleRef.current = scale;
  const contentW = logicalWidth * scale;
  const contentLeft = centeringMargin(viewport.width, contentW);
  const contentLeftRef = useRef(contentLeft);
  contentLeftRef.current = contentLeft;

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
    const s = anchoredScroll({ doc: a.doc, client: a.client, scrollerOrigin: { x: r.left, y: r.top }, contentLeft, scale });
    el.scrollLeft = s.scrollLeft;
    el.scrollTop = s.scrollTop;
  }, [scale, contentLeft]);

  // ---------------------------------------------------------------- visibility / virtualization
  const [range, setRange] = useState({ first: 0, last: Math.min(pages.length - 1, 1) });
  const lastVisible = useRef<string | null>(null);
  const computeRange = useCallback(() => {
    const el = scrollerRef.current;
    if (!el || !pages.length) return;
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
  }, [pages, tops, controller]);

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
      if (!el || i < 0) return;
      el.scrollTop = Math.max(0, (tops.tops[i]! - DOC_TOP_PAD) * scaleRef.current);
      computeRange();
    },
    [pages, tops, computeRange],
  );
  const initialDone = useRef(false);
  useLayoutEffect(() => {
    if (initialDone.current || !viewport.width) return;
    initialDone.current = true;
    if (initialInkPageId) scrollToPage(initialInkPageId);
  }, [viewport.width, initialInkPageId, scrollToPage]);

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
    [applyZoom, scrollToPage, controller],
  );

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
