/**
 * SHARED CONTRACT — owned by A0 (lead). Do not change without lead approval.
 * Ink model shared by textbook annotation and the personal notebook.
 * All coordinates are LOGICAL PAGE UNITS (never screen pixels).
 */

export const INK_SCHEMA_VERSION = 1;

/** Logical page size used by notebook pages and textbook pages (width fixed; textbook height is per page). */
export const PAGE_WIDTH = 768;
export const NOTEBOOK_PAGE_HEIGHT = 1024;

export type InkTool = 'pen' | 'pencil' | 'highlighter';
export type EditTool = InkTool | 'eraser-stroke' | 'eraser-partial' | 'lasso';

export type InkPoint = {
  x: number; // logical page units
  y: number;
  t: number; // ms since stroke start (monotonic, non-decreasing)
  pressure?: number; // 0..1, only when hardware reports meaningful pressure
  tiltX?: number;
  tiltY?: number;
};

export type Stroke = {
  id: string;
  tool: InkTool;
  color: string; // #rrggbb
  width: number; // logical units (base width before pressure)
  opacity: number; // 0..1
  points: InkPoint[];
  createdAt: number; // epoch ms
  /** true when the device reported real pressure for this stroke */
  hasPressure?: boolean;
};

export type InkPage = {
  id: string; // e.g. `lesson:k1-l2:p1` or `note:<pageId>`
  documentId: string; // lessonId or notebookId
  templateVersion: number;
  /** Content revision of the textbook page this ink was drawn on (textbook only). */
  contentRevision?: number;
  width: number;
  height: number;
  revision: number; // increments on every committed save; used for out-of-order protection
  strokes: Stroke[];
  updatedAt: number;
  schemaVersion: number;
};

export type PaperTemplate = 'blank' | 'ruled' | 'grid' | 'dot';

export type SaveState =
  | { status: 'idle' }
  | { status: 'saving' }
  | { status: 'saved'; at: number }
  | { status: 'error'; message: string; retry: () => void };

/** Storage port the ink engine writes through. Implemented in src/storage (IndexedDB). */
export interface InkRepository {
  loadPage(id: string): Promise<InkPage | undefined>;
  /** Must reject if the stored revision is newer than page.revision - 1 (stale write). */
  savePage(page: InkPage): Promise<void>;
  deletePage(id: string): Promise<void>;
}

export type InkMode = 'ink' | 'read';

export type ToolSettings = {
  tool: EditTool;
  mode: InkMode;
  fingerDrawing: boolean; // false = pen-only (default)
  pen: { color: string; width: number };
  pencil: { color: string; width: number };
  highlighter: { color: string; width: number };
  eraserSize: number;
  favorites: { tool: InkTool; color: string; width: number }[];
};

/** A page rendered by the shared ink document view (textbook page or notebook page). */
export type InkPageSpec = {
  inkPageId: string;
  width: number;
  height: number;
  templateVersion: number;
  contentRevision?: number;
  paper?: PaperTemplate | 'none';
  /** Optional readable content rendered underneath the ink (textbook page). */
  renderContent?: () => import('react').ReactNode;
  label?: string;
};
