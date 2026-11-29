/**
 * Paper templates drawn UNDER the ink, in logical units. Notebook paper is always light
 * (also in dark UI) so ink contrast stays predictable.
 */
import type { PaperTemplate } from '@/contracts/ink';

export const PAPER_BACKGROUND = '#fdfcf8';
export const PAPER_LINE = '#c9d3df';
export const PAPER_MARGIN = '#e6b8b0';
export const RULED_SPACING = 32;
export const RULED_TOP = 96;
export const RULED_MARGIN_X = 72;
export const GRID_SPACING = 24;
export const DOT_SPACING = 24;

export type Paper = PaperTemplate | 'none';

export function drawPaper(ctx: CanvasRenderingContext2D, paper: Paper, width: number, height: number): void {
  if (paper === 'none') return;
  ctx.save();
  ctx.fillStyle = PAPER_BACKGROUND;
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = PAPER_LINE;
  ctx.fillStyle = PAPER_LINE;
  ctx.lineWidth = 1;
  if (paper === 'ruled') {
    ctx.beginPath();
    for (let y = RULED_TOP; y < height - 8; y += RULED_SPACING) {
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(width, y + 0.5);
    }
    ctx.stroke();
    ctx.strokeStyle = PAPER_MARGIN;
    ctx.beginPath();
    ctx.moveTo(RULED_MARGIN_X + 0.5, 0);
    ctx.lineTo(RULED_MARGIN_X + 0.5, height);
    ctx.stroke();
  } else if (paper === 'grid') {
    ctx.lineWidth = 0.75;
    ctx.beginPath();
    for (let x = GRID_SPACING; x < width; x += GRID_SPACING) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
    }
    for (let y = GRID_SPACING; y < height; y += GRID_SPACING) {
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
    }
    ctx.stroke();
  } else if (paper === 'dot') {
    for (let y = DOT_SPACING; y < height; y += DOT_SPACING) {
      for (let x = DOT_SPACING; x < width; x += DOT_SPACING) {
        ctx.beginPath();
        ctx.arc(x, y, 1.1, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  ctx.restore();
}

/** CSS background used for page boxes before/without the canvas (fast scrolling, unmounted pages). */
export function paperCssBackground(paper: Paper | undefined): string | undefined {
  if (!paper || paper === 'none') return undefined;
  return PAPER_BACKGROUND;
}
