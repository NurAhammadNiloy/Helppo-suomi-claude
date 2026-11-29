import { useLayoutEffect, useRef } from 'react';
import type { InkPageSpec } from '@/contracts/ink';
import type { DocumentInkController } from '../controller';
import { PageRenderer } from '../render/PageRenderer';

function currentDpr(): number {
  return typeof window !== 'undefined' && window.devicePixelRatio > 0 ? window.devicePixelRatio : 1;
}

/** Committed + active canvases for ONE mounted page. pointer-events: none (container routes). */
export function InkPageLayer(props: { controller: DocumentInkController; spec: InkPageSpec; scale: number }) {
  const { controller, spec, scale } = props;
  const committedRef = useRef<HTMLCanvasElement>(null);
  const activeRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<PageRenderer | null>(null);
  const layoutScale = useRef(0);
  // Paper lines are drawn on the ink canvas, which sits ABOVE page content. Pages that render
  // HTML content (textbook) therefore get no canvas paper (they use paper 'none' anyway).
  const paper = spec.renderContent ? 'none' : (spec.paper ?? 'none');

  useLayoutEffect(() => {
    const c = committedRef.current;
    const a = activeRef.current;
    const box = c?.parentElement;
    if (!c || !a || !box) return;
    const r = new PageRenderer(c, a, { width: spec.width, height: spec.height, paper });
    rendererRef.current = r;
    r.setLayout(scale, currentDpr());
    layoutScale.current = scale;
    controller.attachRenderer(spec.inkPageId, r, box);
    return () => {
      controller.detachRenderer(spec.inkPageId, r);
      rendererRef.current = null;
    };
    // scale/paper handled by the effects below; re-create only for a different page/size.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [controller, spec.inkPageId, spec.width, spec.height]);

  useLayoutEffect(() => {
    if (rendererRef.current && layoutScale.current !== scale) {
      layoutScale.current = scale;
      rendererRef.current.setLayout(scale, currentDpr()); // zoom settle → re-raster committed layer
    }
  }, [scale]);

  useLayoutEffect(() => {
    rendererRef.current?.setPaper(paper);
  }, [paper]);

  return (
    <>
      <canvas ref={committedRef} className="ink-canvas ink-canvas--committed" aria-hidden="true" />
      <canvas ref={activeRef} className="ink-canvas ink-canvas--active" aria-hidden="true" />
    </>
  );
}
