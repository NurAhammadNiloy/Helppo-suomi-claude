/**
 * Public API of the ink engine (A4). Other modules import from '@/ink' only.
 */
// React components
export { InkDocumentView } from './components/InkDocumentView';
export type { BookState, InkDocumentHandle, InkDocumentViewProps, InkDocumentViewState } from './components/InkDocumentView';
export { InkToolbar, useInkViewState } from './components/InkToolbar';
export type { InkToolbarProps } from './components/InkToolbar';
export { SaveStatusIndicator } from './components/SaveStatusIndicator';
export { PencilCalibration, CALIBRATION_DOCUMENT_ID, CALIBRATION_PAGE_ID } from './components/PencilCalibration';

// Stores
export {
  useToolSettings,
  getToolSettings,
  setToolSettings,
  loadToolSettings,
  subscribeToolSettings,
  sanitizeToolSettings,
  DEFAULT_TOOL_SETTINGS,
  TOOL_SETTINGS_KEY,
} from './store/toolSettings';
export type { ToolSettingsPatch } from './store/toolSettings';
export {
  useSaveStatus,
  getSaveState,
  subscribeSaveState,
  flushAllInk,
  hasUnsavedInk,
  discardInkPage,
  getInkPageHandle,
} from './store/pageRegistry';

// Export (readable copies, not backups)
export { exportPagePng, exportNotebookPdf, renderInkPageToCanvas, deliverFile, safeFilename } from './export/exportInk';
export type { ExportPngOptions, ExportPdfOptions, PdfPage, RenderablePage, DeliverResult } from './export/exportInk';

// Pure core (for other modules/tests)
export { serializeInkPage, parseInkPage, isValidInkPage } from './core/serialize';
export { cloneStrokesWithNewIds, LASSO_MIN_FRACTION } from './core/edits';
export { newStrokeId } from './core/ids';
export { detectInputApis } from './input/capabilities';
export { MAX_CANVAS_SIDE, MAX_CANVAS_AREA } from './render/backing';
export { drawPaper, PAPER_BACKGROUND } from './render/paper';
