/**
 * One textbook page at LOGICAL size (width 768 CSS px × page.height CSS px). Layout is absolutely stable:
 * hide/reveal never reflows (masks keep their slots); popovers and the tutor are fixed overlays.
 * This is what InkPageSpec.renderContent() returns, so ink sits on top of it in logical page units.
 */
import { useCallback, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { Block, Lesson, PageDefinition } from '@/contracts/content';
import { BlockView, type BlockCtx } from './blocks';
import { getCourse } from '@/content';
import { measurePage } from './overflow';
import { buildAnchor, visibleText } from '@/tutor/anchor';
import { useTutor } from '@/tutor/TutorContext';
import { WordPopover, type WordTap } from './WordPopover';

export type LessonPageContentProps = {
  lesson: Lesson;
  page: PageDefinition;
  /** false = static rendering without buttons/word taps (layout differs — do NOT use under ink). Default true. */
  interactive?: boolean;
  /** Optional layer drawn over the page at logical size (e.g. ink in print/export). */
  extraLayer?: ReactNode;
  /** Print/export: identical layout to the reader (so ink lines up) but controls are invisible and inert. */
  printMode?: boolean;
};

export function LessonPageContent({ lesson, page, interactive = true, extraLayer, printMode }: LessonPageContentProps) {
  const pageRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const [overflow, setOverflow] = useState<{ overflow: boolean; contentHeight: number }>({ overflow: false, contentHeight: 0 });
  const [tap, setTap] = useState<WordTap | null>(null);
  const tutor = useTutor();

  useLayoutEffect(() => {
    const el = pageRef.current;
    const inner = innerRef.current;
    if (!el || !inner) return;
    const check = () => {
      const m = measurePage(el);
      setOverflow((prev) => (prev.overflow === m.overflow && prev.contentHeight === m.contentHeight ? prev : { overflow: m.overflow, contentHeight: m.contentHeight }));
      if (m.overflow && import.meta.env.DEV) {
        console.warn(`[Helppo] Page ${page.id} overflows: content ${m.contentHeight}px + footer > declared height ${page.height}px`);
      }
    };
    check();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(check);
    ro.observe(inner);
    return () => ro.disconnect();
  }, [page.id, page.height]);

  const onAsk = useCallback((block: Block, el: HTMLElement) => {
    const anchor = buildAnchor({ lesson, pageId: page.id, block, excerpt: visibleText(el), fromSelection: false, contentRevision: page.revision });
    tutor.openTutor(anchor);
  }, [lesson, page, tutor]);

  const onClick = (e: React.MouseEvent) => {
    if (!interactive || printMode) return;
    const t = e.target as HTMLElement;
    const w = t.closest<HTMLElement>('[data-fi-word]');
    if (!w || w.closest('[data-hidden="true"]')) return;
    const sel = window.getSelection?.();
    if (sel && !sel.isCollapsed) return; // the learner is selecting text
    const blockEl = w.closest<HTMLElement>('[data-block-id]');
    const block = page.blocks.find((b) => b.id === blockEl?.dataset.blockId);
    if (!block) return;
    const r = w.getBoundingClientRect();
    setTap({ word: w.dataset.fiWord ?? '', gloss: w.dataset.gloss, rect: { left: r.left, top: r.top, bottom: r.bottom, width: r.width }, block });
  };

  const ctx: BlockCtx = { lesson, page, interactive, onAsk };
  const folio = pageFolio(lesson, page.id);
  const showDevFlag = import.meta.env.DEV && overflow.overflow && !printMode;
  return (
    <div
      ref={pageRef} className={`lesson-page${import.meta.env.DEV && !printMode ? ' dev-check' : ''}${printMode ? ' print-mode' : ''}`}
      style={{ width: page.width, height: page.height }}
      data-page-id={page.id} data-unit={lesson.unitId} data-page-height={page.height} data-overflow={overflow.overflow ? 'true' : 'false'}
      data-content-height={overflow.contentHeight} lang="en"
      onClick={onClick}
    >
      {showDevFlag && <div className="overflow-flag" data-noexcerpt="true">Content overflows this page ({overflow.contentHeight}px)</div>}
      <div ref={innerRef} className="page-inner">
        {page.blocks.map((b) => <BlockView key={b.id} block={b} ctx={ctx} />)}
      </div>
      <div className="page-head" aria-hidden="true">
        <span className="page-head-unit">{folio.unitLabel}</span>
        <span className="page-head-lesson">{lesson.titleFi}</span>
      </div>
      <div className="page-tab" aria-hidden="true" style={{ top: 132 + folio.unitOrder * 86 }}>
        <span>{folio.unitShort}</span>
      </div>
      <div className="page-footer" aria-hidden="true">
        <span className="page-footer-lesson">{lesson.titleEn}</span>
        <span className="page-folio">{folio.bookPage}</span>
      </div>
      {extraLayer && <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>{extraLayer}</div>}
      {tap && typeof document !== 'undefined' && createPortal(
        <WordPopover tap={tap} lesson={lesson} page={page} onClose={() => setTap(null)} />,
        document.body,
      )}
    </div>
  );
}

type Folio = { unitLabel: string; unitShort: string; unitOrder: number; bookPage: number };
const folioCache = new Map<string, Folio>();
/** Running-header data: unit name, thumb-tab position and the page number counted through the whole book. */
export function pageFolio(lesson: Lesson, pageId: string): Folio {
  const key = `${lesson.id}/${pageId}`;
  const hit = folioCache.get(key);
  if (hit) return hit;
  let unitLabel = '';
  let unitOrder = 0;
  let bookPage = lesson.pages.findIndex((p) => p.id === pageId) + 1;
  try {
    const c = getCourse();
    const unit = c.course.units.find((u) => u.id === lesson.unitId);
    if (unit) {
      unitLabel = `Kappale ${unit.order} \u2002${unit.titleFi}`;
      unitOrder = unit.order;
    }
    let n = 0;
    for (const l of c.orderedLessons) {
      if (l.id === lesson.id) {
        bookPage = n + l.pages.findIndex((p) => p.id === pageId) + 1;
        break;
      }
      n += l.pages.length;
    }
  } catch {
    /* fixture lessons outside the course */
  }
  const f = { unitLabel, unitShort: String(unitOrder), unitOrder: Math.min(9, Math.max(0, unitOrder)), bookPage };
  folioCache.set(key, f);
  return f;
}
