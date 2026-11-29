/** Minimal line icons (24×24, currentColor). Original drawings. */
const PATHS: Record<string, string> = {
  pen: 'M4 20l1.2-4.2L15.5 5.5a2.1 2.1 0 013 3L8.2 18.8 4 20zM13.5 7.5l3 3',
  pencil: 'M4 20l1-4L16 5l3 3L8 19l-4 1zM14 7l3 3M5 16l3 3',
  highlighter: 'M5 19h6M9 15l-2 2 1 2h3l1-1M9 15l7-9 3 3-8 8-2-2z',
  eraser: 'M8 19h11M5.5 15.5l8.5-8.5 4 4-7.5 7.5H8l-2.5-2.5a1.4 1.4 0 010-2zM10 11l4 4',
  lasso: 'M12 5c4.4 0 8 2.2 8 5s-3.6 5-8 5-8-2.2-8-5 3.6-5 8-5zM8 14.5c-1 1.5-.5 3.5 1.5 4.5',
  undo: 'M9 7L5 11l4 4M5 11h9a5 5 0 010 10h-2',
  redo: 'M15 7l4 4-4 4M19 11h-9a5 5 0 000 10h2',
  zoomIn: 'M11 5a6 6 0 110 12 6 6 0 010-12zM20 20l-4.5-4.5M11 8.5v5M8.5 11h5',
  zoomOut: 'M11 5a6 6 0 110 12 6 6 0 010-12zM20 20l-4.5-4.5M8.5 11h5',
  fit: 'M4 9V5h4M20 9V5h-4M4 15v4h4M20 15v4h-4',
  hand: 'M8 12V6.5a1.5 1.5 0 013 0V11M11 10V5.5a1.5 1.5 0 013 0V11M14 10.5V7a1.5 1.5 0 013 0v6c0 4-2.5 7-6 7-2.5 0-4-1.2-5.3-3.2L4 13.5a1.5 1.5 0 012.5-1.6L8 14',
  penOnly: 'M4 20l1.2-4.2L15.5 5.5a2.1 2.1 0 013 3L8.2 18.8 4 20z',
  copy: 'M9 9h10v10H9zM5 15V5h10',
  trash: 'M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12',
  close: 'M6 6l12 12M18 6L6 18',
  read: 'M4 6c3-1 5.5-1 8 1 2.5-2 5-2 8-1v12c-3-1-5.5-1-8 1-2.5-2-5-2-8-1zM12 7v12',
  write: 'M4 20l1.2-4.2L15.5 5.5a2.1 2.1 0 013 3L8.2 18.8 4 20z',
  more: 'M6 12h.01M12 12h.01M18 12h.01',
};

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 22 }: { name: IconName | string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d={PATHS[name] ?? ''} />
    </svg>
  );
}
