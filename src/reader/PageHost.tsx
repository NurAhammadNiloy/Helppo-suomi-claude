/**
 * PageHost — textbook pages rendered through A4's InkDocumentView (lead integration).
 * Content renders at logical size beneath the ink; ink is stored per page as `lesson:<pageId>`.
 * The document handle is shared with the reader toolbar through `inkHandleFor(documentId)`.
 */
import { createRef, type RefObject } from 'react';
import type { InkPageSpec } from '@/contracts/ink';
import { InkDocumentView, type BookState, type InkDocumentHandle } from '@/ink';

export type PageHostProps = {
  documentId: string;
  pages: InkPageSpec[];
  onVisiblePageChange?: (inkPageId: string) => void;
  initialInkPageId?: string;
  /** 'book' = page / spread view with page turns (textbook reader); default 'scroll'. */
  layout?: 'scroll' | 'book';
  onBookStateChange?: (s: BookState) => void;
};

const handles = new Map<string, RefObject<InkDocumentHandle | null>>();
/** Stable ref per document so the toolbar and the page view talk to the same ink document. */
export function inkHandleFor(documentId: string): RefObject<InkDocumentHandle | null> {
  let r = handles.get(documentId);
  if (!r) {
    r = createRef<InkDocumentHandle>();
    handles.set(documentId, r);
  }
  return r;
}

export function PageHost({ documentId, pages, onVisiblePageChange, initialInkPageId, layout, onBookStateChange }: PageHostProps) {
  return (
    <InkDocumentView
      key={documentId}
      ref={inkHandleFor(documentId) as RefObject<InkDocumentHandle>}
      documentId={documentId}
      pages={pages}
      initialInkPageId={initialInkPageId}
      onVisiblePageChange={onVisiblePageChange}
      layout={layout}
      onBookStateChange={onBookStateChange}
      ariaLabel="Textbook pages"
      className="page-host"
    />
  );
}
