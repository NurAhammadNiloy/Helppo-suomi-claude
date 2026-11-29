/**
 * Readable exports (NOT restorable backups): page PNG and notebook PDF (raster pages in jsPDF,
 * A4 portrait). Delivery: navigator.share({files}) when the browser can share files, otherwise a
 * Blob + <a download> link.
 */
import type { InkPage, Stroke } from '@/contracts/ink';
import type { NotebookPageMeta } from '@/contracts/learning';
import { drawStrokes } from '../render/drawStroke';
import { drawPaper, PAPER_BACKGROUND, type Paper } from '../render/paper';
import { computeBackingSize } from '../render/backing';

export type RenderablePage = { width: number; height: number; strokes: readonly Stroke[] };

/** Render paper + ink to a new canvas. pixelScale = output pixels per logical unit. */
export function renderInkPageToCanvas(
  page: RenderablePage,
  opts: { paper?: Paper; pixelScale?: number; background?: string | null } = {},
): HTMLCanvasElement {
  const paper = opts.paper ?? 'blank';
  const want = opts.pixelScale ?? 2;
  const b = computeBackingSize(page.width * want, page.height * want, 1);
  const canvas = document.createElement('canvas');
  canvas.width = b.width;
  canvas.height = b.height;
  let ctx: CanvasRenderingContext2D | null = null;
  try {
    ctx = canvas.getContext('2d');
  } catch {
    ctx = null;
  }
  if (!ctx) return canvas;
  const bg = opts.background === undefined ? PAPER_BACKGROUND : opts.background;
  ctx.setTransform(b.width / page.width, 0, 0, b.height / page.height, 0, 0);
  if (bg) {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, page.width, page.height);
  }
  drawPaper(ctx, paper, page.width, page.height);
  drawStrokes(ctx, page.strokes);
  return canvas;
}

export function canvasToBlob(canvas: HTMLCanvasElement, type = 'image/png', quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    if (typeof canvas.toBlob !== 'function') {
      reject(new Error('Canvas export is not supported in this browser'));
      return;
    }
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not encode image'))), type, quality);
  });
}

export type DeliverResult = 'shared' | 'downloaded' | 'cancelled';

/** Share sheet when files can be shared (iPad Safari), else a download link. */
export async function deliverFile(blob: Blob, filename: string, opts: { preferShare?: boolean } = {}): Promise<DeliverResult> {
  const preferShare = opts.preferShare ?? true;
  const nav = typeof navigator !== 'undefined' ? (navigator as Navigator & { canShare?: (d: ShareData) => boolean }) : undefined;
  if (preferShare && nav && typeof nav.share === 'function' && typeof File === 'function') {
    const file = new File([blob], filename, { type: blob.type });
    const data: ShareData = { files: [file], title: filename };
    if (!nav.canShare || nav.canShare(data)) {
      try {
        await nav.share(data);
        return 'shared';
      } catch (e) {
        if (e instanceof Error && e.name === 'AbortError') return 'cancelled';
        // NotAllowedError (lost user activation) etc. → fall back to download
      }
    }
  }
  const url = URL.createObjectURL(blob);
  try {
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.rel = 'noopener';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    a.remove();
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }
  return 'downloaded';
}

export function safeFilename(name: string, ext: string): string {
  const base = name
    .normalize('NFC')
    // eslint-disable-next-line no-control-regex -- strip control chars from filenames on purpose
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  return `${base || 'helppo-suomi'}.${ext}`;
}

export type ExportPngOptions = { paper?: Paper; pixelScale?: number; filename?: string; deliver?: boolean };

/** Export one ink page as PNG. Returns the PNG blob (delivered unless deliver:false). */
export async function exportPagePng(page: InkPage | RenderablePage, opts: ExportPngOptions = {}): Promise<Blob> {
  const canvas = renderInkPageToCanvas(page, { paper: opts.paper ?? 'blank', pixelScale: opts.pixelScale ?? 2 });
  const blob = await canvasToBlob(canvas, 'image/png');
  if (opts.deliver !== false) await deliverFile(blob, opts.filename ?? safeFilename('page', 'png'));
  return blob;
}

export type PdfPage = { meta: NotebookPageMeta; ink: InkPage | undefined | null };

export type ExportPdfOptions = {
  filename?: string;
  deliver?: boolean;
  pixelScale?: number;
  /** Test seam: return a data URL (JPEG or PNG) for a page. */
  rasterize?: (page: RenderablePage, paper: Paper) => { dataUrl: string; format: 'JPEG' | 'PNG' };
};

const A4 = { w: 210, h: 297, margin: 10 };

/** Export a notebook as an A4-portrait PDF with one raster image per page. */
export async function exportNotebookPdf(notebookTitle: string, pages: PdfPage[], opts: ExportPdfOptions = {}): Promise<Blob> {
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
  pdf.setProperties({ title: notebookTitle, creator: 'Helppo Suomi' });
  const rasterize =
    opts.rasterize ??
    ((page: RenderablePage, paper: Paper) => {
      const c = renderInkPageToCanvas(page, { paper, pixelScale: opts.pixelScale ?? 2 });
      return { dataUrl: c.toDataURL('image/jpeg', 0.9), format: 'JPEG' as const };
    });
  if (!pages.length) {
    pdf.setFontSize(14);
    pdf.text(notebookTitle, A4.margin, A4.margin + 8);
    pdf.setFontSize(11);
    pdf.text('This notebook has no pages.', A4.margin, A4.margin + 18);
  }
  pages.forEach((p, i) => {
    if (i > 0) pdf.addPage('a4', 'portrait');
    const page: RenderablePage = {
      width: p.ink?.width ?? p.meta.width,
      height: p.ink?.height ?? p.meta.height,
      strokes: p.ink?.strokes ?? [],
    };
    const label = `${notebookTitle} — ${p.meta.title || `Page ${i + 1}`}`;
    pdf.setFontSize(9);
    pdf.setTextColor(110);
    pdf.text(label.slice(0, 110), A4.margin, A4.margin - 3);
    const availW = A4.w - A4.margin * 2;
    const availH = A4.h - A4.margin * 2 - 2;
    const k = Math.min(availW / page.width, availH / page.height);
    const w = page.width * k;
    const h = page.height * k;
    const x = (A4.w - w) / 2;
    const y = A4.margin + 1;
    const img = rasterize(page, p.meta.template);
    pdf.addImage(img.dataUrl, img.format, x, y, w, h, undefined, 'FAST');
    pdf.setDrawColor(200);
    pdf.rect(x, y, w, h);
  });
  const blob = pdf.output('blob');
  if (opts.deliver !== false) await deliverFile(blob, opts.filename ?? safeFilename(notebookTitle, 'pdf'));
  return blob;
}
