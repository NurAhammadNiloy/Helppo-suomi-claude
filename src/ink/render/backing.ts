/**
 * Canvas backing-store sizing.
 *
 * RASTER CLAMP: a canvas backing store is limited to MAX_CANVAS_SIDE (4096 px) per side and
 * MAX_CANVAS_AREA (8,388,608 px ≈ 32 MB RGBA) in total. iPad Safari has a hard per-canvas limit
 * of 16.7 M px and a total canvas-memory budget per tab; with up to 3 mounted pages × committed
 * layer (+ one active layer at a time) the worst case stays near ~130 MB. At high zoom on large
 * iPads the clamp lowers the pixel ratio, so ink becomes slightly softer instead of crashing the
 * tab. Tiling would remove this trade-off (open item).
 */
export const MAX_CANVAS_SIDE = 4096;
export const MAX_CANVAS_AREA = 8_388_608;

export type Backing = {
  /** backing pixels */
  width: number;
  height: number;
  /** backing pixels per CSS pixel actually used */
  pixelRatio: number;
  clamped: boolean;
};

export function computeBackingSize(cssWidth: number, cssHeight: number, dpr: number): Backing {
  const w = Math.max(1, cssWidth);
  const h = Math.max(1, cssHeight);
  let r = Math.max(0.5, Number.isFinite(dpr) && dpr > 0 ? dpr : 1);
  let clamped = false;
  if (w * r > MAX_CANVAS_SIDE) {
    r = MAX_CANVAS_SIDE / w;
    clamped = true;
  }
  if (h * r > MAX_CANVAS_SIDE) {
    r = MAX_CANVAS_SIDE / h;
    clamped = true;
  }
  if (w * r * (h * r) > MAX_CANVAS_AREA) {
    r = Math.sqrt(MAX_CANVAS_AREA / (w * h));
    clamped = true;
  }
  return {
    width: Math.max(1, Math.floor(w * r)),
    height: Math.max(1, Math.floor(h * r)),
    pixelRatio: r,
    clamped,
  };
}
