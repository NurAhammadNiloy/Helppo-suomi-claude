/**
 * Coordinate transforms between client (CSS viewport) space and LOGICAL page units.
 * Never uses offsetX/offsetY: the page box rect (getBoundingClientRect) already accounts for
 * scrolling, zoom, page offset and ancestor transforms; scale = rect.width / logicalWidth.
 */
import type { Vec } from '../core/geometry';

export const MIN_ZOOM = 0.5;
export const MAX_ZOOM = 3;
export const ZOOM_STEP = 1.25;

export type RectLike = { left: number; top: number; width: number; height: number };

export function clientToPage(clientX: number, clientY: number, rect: RectLike, logicalWidth: number): Vec & { scale: number } {
  const scale = rect.width > 0 ? rect.width / logicalWidth : 1;
  return { x: (clientX - rect.left) / scale, y: (clientY - rect.top) / scale, scale };
}

export function pageToClient(x: number, y: number, rect: RectLike, logicalWidth: number): Vec {
  const scale = rect.width > 0 ? rect.width / logicalWidth : 1;
  return { x: rect.left + x * scale, y: rect.top + y * scale };
}

/** Clamp a point to the page so a stroke can never cross into another page. */
export function clampToPage(p: Vec, width: number, height: number): Vec {
  return { x: Math.min(width, Math.max(0, p.x)), y: Math.min(height, Math.max(0, p.y)) };
}

export function clampZoom(z: number): number {
  if (!Number.isFinite(z)) return 1;
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));
}

/** Scale at zoom 1 ("fit width"): the widest page plus side padding fills the viewport. */
export function fitWidthScale(viewportWidth: number, logicalContentWidth: number): number {
  if (viewportWidth <= 0 || logicalContentWidth <= 0) return 1;
  return viewportWidth / logicalContentWidth;
}

/**
 * Scroll position that keeps the document point `doc` (logical units, relative to the content
 * origin) under the client point `client` after a zoom change.
 * scrollerOrigin = scroller's client top-left; contentLeft = horizontal centering margin (CSS px)
 * of the content inside the scroller at the NEW scale.
 */
export function anchoredScroll(args: {
  doc: Vec;
  client: Vec;
  scrollerOrigin: Vec;
  contentLeft: number;
  contentTop?: number;
  scale: number;
}): { scrollLeft: number; scrollTop: number } {
  const { doc, client, scrollerOrigin, contentLeft, scale } = args;
  const contentTop = args.contentTop ?? 0;
  return {
    scrollLeft: Math.max(0, scrollerOrigin.x + contentLeft + doc.x * scale - client.x),
    scrollTop: Math.max(0, scrollerOrigin.y + contentTop + doc.y * scale - client.y),
  };
}

/** Inverse of anchoredScroll: which document point is under `client` right now. */
export function docPointAt(args: {
  client: Vec;
  scrollerOrigin: Vec;
  scroll: { left: number; top: number };
  contentLeft: number;
  contentTop?: number;
  scale: number;
}): Vec {
  const { client, scrollerOrigin, scroll, contentLeft, scale } = args;
  const contentTop = args.contentTop ?? 0;
  return {
    x: (client.x - scrollerOrigin.x + scroll.left - contentLeft) / scale,
    y: (client.y - scrollerOrigin.y + scroll.top - contentTop) / scale,
  };
}

/** Horizontal centering margin when content is narrower than the viewport (zoom < 1). */
export function centeringMargin(viewportWidth: number, contentWidthPx: number): number {
  return Math.max(0, (viewportWidth - contentWidthPx) / 2);
}
