/** Small inline SVG icons (A5). Decorative: always paired with an accessible label on the button. */
type P = { className?: string };
const base = { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true, focusable: false };

export const IconSpeaker = ({ className = 'icon' }: P) => (
  <svg {...base} className={className}><path d="M4 9h4l5-4v14l-5-4H4z" /><path d="M16.5 8.5a5 5 0 0 1 0 7" /><path d="M19 6a8.5 8.5 0 0 1 0 12" /></svg>
);
export const IconSlow = ({ className = 'icon' }: P) => (
  <svg {...base} className={className}><path d="M4 9h3l4-3v12l-4-3H4z" /><text x="13" y="16" fontSize="9" fill="currentColor" stroke="none" fontFamily="system-ui">½</text></svg>
);
export const IconRepeat = ({ className = 'icon' }: P) => (
  <svg {...base} className={className}><path d="M17 2l3 3-3 3" /><path d="M4 11V9a4 4 0 0 1 4-4h12" /><path d="M7 22l-3-3 3-3" /><path d="M20 13v2a4 4 0 0 1-4 4H4" /></svg>
);
export const IconAsk = ({ className = 'icon' }: P) => (
  <svg {...base} className={className}><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" /><path d="M9.7 9.5a2.4 2.4 0 0 1 4.6.9c0 1.6-2.3 2-2.3 3.3" /><circle cx="12" cy="16.6" r="0.6" fill="currentColor" /></svg>
);
export const IconClose = ({ className = 'icon' }: P) => (
  <svg {...base} className={className}><path d="M6 6l12 12M18 6L6 18" /></svg>
);
export const IconMenu = ({ className = 'icon' }: P) => (
  <svg {...base} className={className}><path d="M4 6h16M4 12h16M4 18h16" /></svg>
);
export const IconBookmark = ({ className = 'icon', filled }: P & { filled?: boolean }) => (
  <svg {...base} className={className}><path d="M6 3h12v18l-6-4-6 4z" fill={filled ? 'currentColor' : 'none'} /></svg>
);
export const IconMic = ({ className = 'icon' }: P) => (
  <svg {...base} className={className}><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></svg>
);
export const IconStop = ({ className = 'icon' }: P) => (
  <svg {...base} className={className}><rect x="6" y="6" width="12" height="12" rx="1" fill="currentColor" /></svg>
);
export const IconPlay = ({ className = 'icon' }: P) => (
  <svg {...base} className={className}><path d="M7 5l12 7-12 7z" fill="currentColor" /></svg>
);
export const IconSettings = ({ className = 'icon' }: P) => (
  <svg {...base} className={className}><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-2.7 1.1V21a2 2 0 1 1-4 0v-.1a1.6 1.6 0 0 0-2.7-1.1l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.6 1.6 0 0 0 3.6 15H3a2 2 0 1 1 0-4h.1a1.6 1.6 0 0 0 1.1-2.7l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A1.6 1.6 0 0 0 9.7 4.4V4a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 2.7 1.1l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0 1.1 2.7H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1z" /></svg>
);
