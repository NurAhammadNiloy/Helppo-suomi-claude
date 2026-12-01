import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { freshDB } from '../learning/dbReset';
import { fixtureLesson } from './fixtureLesson';
import { LessonPageContent } from '@/reader/LessonPageContent';
import { VisibilityProvider, useVisibilityStore, _resetVisibility, type VisApi } from '@/reader/visibility';
import { RichText, parseRich } from '@/reader/markup';
import { PageHost } from '@/reader/PageHost';
import { lessonPageSpecs } from '@/reader/ReaderView';
import { getCourse } from '@/content';
import { App } from '@/App';

beforeEach(() => {
  freshDB();
  _resetVisibility();
});
afterEach(() => cleanup());

let api: VisApi | null = null;
function WithVis({ lessonId, children }: { lessonId: string; children: ReactNode }) {
  const v = useVisibilityStore(lessonId);
  api = v;
  return <VisibilityProvider api={v}>{children}</VisibilityProvider>;
}
const renderPage = (i: number) => render(<WithVis lessonId={fixtureLesson.id}><LessonPageContent lesson={fixtureLesson} page={fixtureLesson.pages[i]} /></WithVis>);

const ALL_TYPES = ['heading', 'goals', 'warmup', 'paragraph', 'callout', 'dialogue', 'vocab', 'example', 'breakdown', 'rule', 'soundPairs', 'image', 'exercise', 'writing', 'summary', 'table'];

describe('block rendering', () => {
  it('renders every block type and every exercise kind of the fixture lesson', () => {
    renderPage(0);
    renderPage(1);
    const types = new Set([...document.querySelectorAll('[data-block-type]')].map((e) => e.getAttribute('data-block-type')));
    for (const t of ALL_TYPES) expect(types.has(t)).toBe(true);
    const kinds = new Set([...document.querySelectorAll('[data-kind]')].map((e) => e.getAttribute('data-kind')));
    expect(kinds.size).toBe(10);
    // every teaching block (not heading/goals/summary) has an accessible Ask my teacher button
    expect(screen.getAllByRole('button', { name: /^Ask my teacher about this/ }).length).toBe(document.querySelectorAll('[data-block-id]:not([data-block-type="heading"]):not([data-block-type="goals"]):not([data-block-type="summary"])').length);
  });

  it('renders every page of every lesson in the real course without crashing', () => {
    const idx = getCourse();
    expect(idx.orderedLessons.length).toBeGreaterThan(0);
    for (const l of idx.orderedLessons) {
      for (const p of l.pages) {
        const { unmount } = render(<WithVis lessonId={l.id}><LessonPageContent lesson={l} page={p} /></WithVis>);
        const box = document.querySelector(`[data-page-id="${p.id}"]`) as HTMLElement;
        expect(box.style.height).toBe(`${p.height}px`);
        expect(box.style.width).toBe('768px');
        expect(box.getAttribute('data-overflow')).toMatch(/true|false/);
        unmount();
      }
    }
  });

  it('page box is logical size and exposes overflow data for e2e', () => {
    renderPage(0);
    const box = document.querySelector('[data-page-id="fx-p1"]') as HTMLElement;
    expect(box.style.width).toBe('768px');
    expect(box.style.height).toBe('2400px');
    expect(box.dataset.overflow).toBe('false');
    expect(typeof window.__helppoCheckPages).toBe('function');
  });

  it('shows word-class chips for noun / verb in K0–K2 only', () => {
    renderPage(0);
    // fixture unit is "fx" → no chips
    expect(document.querySelector('.pos-chip')).toBeNull();
    const l = { ...fixtureLesson, unitId: 'k1' };
    cleanup();
    render(<WithVis lessonId="k1x"><LessonPageContent lesson={l} page={l.pages[0]} /></WithVis>);
    expect(document.querySelector('.pos-chip[data-pos="verb"]')?.textContent).toBe('V');
    expect(document.querySelector('.pos-chip[data-pos="noun"]')?.textContent).toBe('N');
  });
});

describe('hide / reveal (no reflow, no leaks)', () => {
  it('hiding English keeps the same slot element and page size; hidden text is aria-hidden and not in names', () => {
    renderPage(0);
    const slot = document.querySelector('[data-mask-id="fx-b6:l1:en"]') as HTMLElement;
    const box = document.querySelector('[data-page-id="fx-p1"]') as HTMLElement;
    const h = box.style.height;
    expect(slot.dataset.masked).toBe('false');
    act(() => api!.setMode('hide-en'));
    const after = document.querySelector('[data-mask-id="fx-b6:l1:en"]') as HTMLElement;
    expect(after).toBe(slot); // same DOM node: nothing re-laid out or remounted
    expect(after.dataset.masked).toBe('true');
    expect(after.className).toBe('mask-slot');
    const content = after.querySelector('.mask-content') as HTMLElement;
    expect(content.dataset.hidden).toBe('true');
    expect(content.getAttribute('aria-hidden')).toBe('true');
    expect(content.textContent).toBe('I am Rahim.'); // still occupies its slot (visibility:hidden in CSS)
    const cover = after.querySelector('button.mask-cover') as HTMLButtonElement;
    expect(cover.getAttribute('aria-label')).toBe('Hidden English — tap to reveal');
    expect(cover.textContent).not.toContain('Rahim');
    expect(box.style.height).toBe(h);
    // no accessible name anywhere contains the hidden English
    for (const b of screen.getAllByRole('button')) expect(b.getAttribute('aria-label') ?? '').not.toContain('I am Rahim');
    // Finnish stays visible
    expect((document.querySelector('[data-mask-id="fx-b6:l1:fi"]') as HTMLElement).dataset.masked).toBe('false');
  });

  it('per-item tap reveals one item; reset re-hides; reveal all; show both', () => {
    renderPage(0);
    act(() => api!.setMode('hide-fi'));
    const q = (id: string) => (document.querySelector(`[data-mask-id="${id}"]`) as HTMLElement).dataset.masked;
    fireEvent.click(document.querySelector('[data-mask-id="fx-b6:l0:fi"] button.mask-cover')!);
    expect(q('fx-b6:l0:fi')).toBe('false');
    expect(q('fx-b6:l1:fi')).toBe('true');
    act(() => api!.reset());
    expect(q('fx-b6:l0:fi')).toBe('true');
    act(() => api!.revealAllNow());
    expect(q('fx-b6:l1:fi')).toBe('false');
    act(() => api!.setMode('both'));
    expect(q('fx-b6:l1:fi')).toBe('false');
  });

  it('per-block column toggles hide only that block', () => {
    renderPage(0);
    const vocab = document.querySelector('[data-block-id="fx-b7"]')!;
    fireEvent.click(vocab.querySelector('button[aria-pressed]')!); // "Hide Finnish here"
    expect((document.querySelector('[data-mask-id="fx-b7:v-fx-olen:fi"]') as HTMLElement).dataset.masked).toBe('true');
    expect((document.querySelector('[data-mask-id="fx-b6:l0:fi"]') as HTMLElement).dataset.masked).toBe('false');
  });

  it('model answers are hidden by default and revealed by tap', () => {
    renderPage(0);
    const slot = document.querySelector('[data-mask-id="fx-b13:model"]') as HTMLElement;
    expect(slot.dataset.masked).toBe('true');
    fireEvent.click(slot.querySelector('button')!);
    expect(slot.dataset.masked).toBe('false');
  });
});

describe('inline markup renderer', () => {
  it('parses stem/ending, ending-only, negative, clitic and emphasis', () => {
    expect(parseRich('{opiskel|en} Puhut{|ko} {!en} Ole{|t}{?ko} *I*')).toEqual([
      { text: 'opiskel', cls: 'stem' }, { text: 'en', cls: 'ending' }, { text: ' Puhut' }, { text: 'ko', cls: 'ending' }, { text: ' ' },
      { text: 'en', cls: 'neg' }, { text: ' Ole' }, { text: 't', cls: 'ending' }, { text: 'ko', cls: 'clitic' }, { text: ' ' }, { text: 'I', cls: 'em' },
    ]);
  });
  it('never interprets HTML', () => {
    const { container } = render(<RichText text={'<img src=x onerror="alert(1)"> {ole|n}'} />);
    expect(container.querySelector('img')).toBeNull();
    expect(container.textContent).toBe('<img src=x onerror="alert(1)"> olen');
  });
  it('keeps a word with stem+ending as one tappable word; copy text has no inserted separator', () => {
    const { container } = render(<RichText text="Minä {ole|n} opiskelija." words />);
    const words = [...container.querySelectorAll('[data-fi-word]')].map((w) => w.getAttribute('data-fi-word'));
    expect(words).toEqual(['Minä', 'olen', 'opiskelija']);
    expect(container.textContent).toBe('Minä olen opiskelija.');
  });
  it('malformed markup is literal text', () => {
    expect(parseRich('{unclosed')).toEqual([{ text: '{unclosed' }]);
  });
});

describe('PageHost + page specs (integration contract)', () => {
  it('builds InkPageSpec[] for a lesson', () => {
    const l = getCourse().orderedLessons[0];
    const specs = lessonPageSpecs(l.id);
    expect(specs.map((s) => s.inkPageId)).toEqual(l.pages.map((p) => `lesson:${p.id}`));
    expect(specs[0]).toMatchObject({ width: 768, height: l.pages[0].height, templateVersion: 1, contentRevision: l.pages[0].revision, paper: 'none' });
  });
  it('renders pages stacked at logical size inside a scaled frame', () => {
    render(<PageHost documentId="d" pages={[{ inkPageId: 'lesson:a', width: 768, height: 900, templateVersion: 1, renderContent: () => <p>hello</p> }]} />);
    const frame = document.querySelector('[data-ink-page-id="lesson:a"]') as HTMLElement;
    expect(frame).toBeTruthy();
    expect((frame.firstChild as HTMLElement).style.width).toBe('768px');
    expect((frame.firstChild as HTMLElement).style.height).toBe('900px');
    expect(screen.getByText('hello')).toBeTruthy();
  });
});

describe('app shell', () => {
  it('has five destinations + settings and the notebook slot', async () => {
    window.location.hash = '#/notebook';
    render(<App />);
    for (const n of ['Today', 'Book', 'Notebook', 'Review', 'Tests']) expect(screen.getByRole('link', { name: n })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Settings' })).toBeTruthy();
    expect(await screen.findByRole('heading', { name: /notebooks?/i })).toBeTruthy();
  });
  it('book index shows planned units honestly, not as lessons', async () => {
    window.location.hash = '#/book';
    render(<App />);
    const planned = getCourse().course.units.filter((u) => u.status === 'planned');
    if (planned.length) expect((await screen.findAllByText('Planned — not written yet')).length).toBeGreaterThan(0);
  });
});
