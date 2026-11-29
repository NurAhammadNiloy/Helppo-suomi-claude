/** Lead integration: draws a page's saved handwriting over the printable textbook page. */
import { useEffect, useState } from 'react';
import { inkRepository } from '@/storage/db';
import { renderInkPageToCanvas } from '@/ink';

export function PrintInkLayer({ inkPageId, width, height }: { inkPageId: string; width: number; height: number }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    inkRepository.loadPage(inkPageId).then((page) => {
      if (!alive || !page || page.strokes.length === 0) return;
      const canvas = renderInkPageToCanvas(page, { paper: 'none', background: null, pixelScale: 2 });
      setSrc(canvas.toDataURL('image/png'));
    }).catch(() => undefined);
    return () => { alive = false; };
  }, [inkPageId]);
  if (!src) return null;
  return <img src={src} alt="" aria-hidden="true" style={{ position: 'absolute', inset: 0, width, height, pointerEvents: 'none' }} />;
}
