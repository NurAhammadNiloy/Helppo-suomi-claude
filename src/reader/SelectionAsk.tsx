/**
 * Floating "Ask about selection" button (A5). Listens to selectionchange; when the learner selects visible
 * text inside a textbook block, a small fixed button appears near the selection. The excerpt is built from
 * visible text only (masked text is dropped even if the browser included it in the range).
 * Does not hijack native selection; the last valid selection is remembered so tapping the button works
 * even if Safari collapses the selection on tap.
 */
import { useEffect, useRef, useState } from 'react';
import type { Lesson } from '@/contracts/content';
import { buildAnchor, visibleSelectionText } from '@/tutor/anchor';
import { useTutor } from '@/tutor/TutorContext';
import { useExamActive } from '@/ui/hooks';

type Pending = { lessonPageId: string; blockId: string; excerpt: string; x: number; y: number };

export function SelectionAsk({ lesson }: { lesson: Lesson }) {
  const [pending, setPending] = useState<Pending | null>(null);
  const tutor = useTutor();
  const exam = useExamActive();
  const pressing = useRef(false);

  useEffect(() => {
    const onSel = () => {
      if (pressing.current) return;
      const sel = document.getSelection();
      if (!sel || sel.isCollapsed || sel.rangeCount === 0) return setPending(null);
      const range = sel.getRangeAt(0);
      const startEl = (range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE ? range.commonAncestorContainer : range.commonAncestorContainer.parentElement) as Element | null;
      const blockEl = startEl?.closest<HTMLElement>('[data-block-id]');
      const pageEl = startEl?.closest<HTMLElement>('.lesson-page');
      if (!blockEl || !pageEl) return setPending(null);
      const excerpt = visibleSelectionText(range, blockEl);
      if (!excerpt) return setPending(null);
      const r = range.getBoundingClientRect();
      setPending({
        lessonPageId: pageEl.dataset.pageId ?? '', blockId: blockEl.dataset.blockId ?? '', excerpt,
        x: Math.max(8, Math.min(r.left, window.innerWidth - 220)), y: Math.min(r.bottom + 10, window.innerHeight - 60),
      });
    };
    document.addEventListener('selectionchange', onSel);
    return () => document.removeEventListener('selectionchange', onSel);
  }, []);

  if (!pending || exam) return null;
  const page = lesson.pages.find((p) => p.id === pending.lessonPageId);
  const block = page?.blocks.find((b) => b.id === pending.blockId);
  if (!page || !block) return null;
  return (
    <button
      type="button" className="btn btn-primary floating-ask" style={{ left: pending.x, top: pending.y }}
      onPointerDown={() => { pressing.current = true; }}
      onClick={() => {
        pressing.current = false;
        const anchor = buildAnchor({ lesson, pageId: page.id, block, excerpt: pending.excerpt, fromSelection: true, contentRevision: page.revision });
        setPending(null);
        tutor.openTutor(anchor);
      }}
    >
      Ask about selection
    </button>
  );
}
