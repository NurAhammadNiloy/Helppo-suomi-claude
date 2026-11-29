import { useEffect, useRef, useState } from 'react';
import type { Stroke } from '@/contracts/ink';
import type { NotebookPageMeta } from '@/contracts/learning';
import { inkRepository } from '@/storage/db';
import { renderInkPageToCanvas } from '@/ink/export/exportInk';
import { getInkPageHandle } from '@/ink/store/pageRegistry';
import { inkPageIdFor } from './repository';

export const THUMB_WIDTH = 112;

/** Lazily rendered page thumbnail (only when scrolled into view; refreshes after edits). */
export function PageThumbnail({ meta }: { meta: NotebookPageMeta }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [visible, setVisible] = useState(typeof IntersectionObserver === 'undefined');
  const inkId = inkPageIdFor(meta.id);
  const thumbH = Math.round((THUMB_WIDTH * meta.height) / meta.width);

  useEffect(() => {
    const el = canvasRef.current;
    if (!el || visible || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        setVisible(true);
        io.disconnect();
      }
    });
    io.observe(el);
    return () => io.disconnect();
  }, [visible]);

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const draw = (strokes: readonly Stroke[]) => {
      const el = canvasRef.current;
      if (!el || cancelled) return;
      const dpr = window.devicePixelRatio || 1;
      el.width = Math.round(THUMB_WIDTH * dpr);
      el.height = Math.round(thumbH * dpr);
      const src = renderInkPageToCanvas({ width: meta.width, height: meta.height, strokes }, { paper: meta.template, pixelScale: (THUMB_WIDTH * dpr) / meta.width });
      try {
        const ctx = el.getContext('2d');
        ctx?.drawImage(src, 0, 0, el.width, el.height);
      } catch {
        /* no canvas (tests) */
      }
    };
    const refresh = () => {
      const h = getInkPageHandle(inkId);
      if (h?.loaded) draw(h.strokes);
      else
        inkRepository
          .loadPage(inkId)
          .then((p) => draw(p?.strokes ?? []))
          .catch(() => draw([]));
    };
    let lastVersion = getInkPageHandle(inkId)?.version ?? -1;
    refresh();
    // Re-render after edits, throttled (thumbnails are a convenience, never per pointer move).
    const poll = setInterval(() => {
      const h = getInkPageHandle(inkId);
      if (h && h.version !== lastVersion) {
        lastVersion = h.version;
        if (!timer)
          timer = setTimeout(() => {
            timer = null;
            refresh();
          }, 600);
      }
    }, 1000);
    return () => {
      cancelled = true;
      clearInterval(poll);
      if (timer) clearTimeout(timer);
    };
  }, [visible, inkId, meta.width, meta.height, meta.template, thumbH]);

  return <canvas ref={canvasRef} className="nb-thumb-canvas" style={{ width: THUMB_WIDTH, height: thumbH }} aria-hidden="true" />;
}
