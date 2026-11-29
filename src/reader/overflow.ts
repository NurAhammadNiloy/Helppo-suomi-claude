/**
 * Page-fit check (A5). A textbook page's content must fit its declared logical height.
 * The page box (.lesson-page) always carries data-overflow="true|false" plus data-content-height,
 * so e2e tests can read it. In dev builds an overflow also logs console.warn and shows a red outline.
 */
export const FOOTER_RESERVE = 34;

export type OverflowInfo = { pageId: string; pageHeight: number; contentHeight: number; overflow: boolean };

export function measurePage(pageEl: HTMLElement): OverflowInfo {
  const inner = pageEl.querySelector<HTMLElement>('.page-inner');
  const pageHeight = Number(pageEl.dataset.pageHeight ?? pageEl.offsetHeight);
  const contentHeight = inner ? inner.offsetHeight : 0;
  return { pageId: pageEl.dataset.pageId ?? '', pageHeight, contentHeight, overflow: contentHeight + FOOTER_RESERVE > pageHeight };
}

/** Helper for e2e tests / devtools: measure every rendered lesson page. */
export function checkAllPages(root: ParentNode = document): OverflowInfo[] {
  return [...root.querySelectorAll<HTMLElement>('.lesson-page')].map(measurePage);
}

declare global {
  interface Window {
    __helppoCheckPages?: () => OverflowInfo[];
  }
}
if (typeof window !== 'undefined') window.__helppoCheckPages = () => checkAllPages();
