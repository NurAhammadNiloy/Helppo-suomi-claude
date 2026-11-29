import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { freshDB } from '../learning/dbReset';
import { fixtureLesson } from '../ui/fixtureLesson';
import { LessonPageContent } from '@/reader/LessonPageContent';
import { VisibilityProvider, useVisibilityStore, _resetVisibility, type VisApi } from '@/reader/visibility';
import { TutorProviderUI } from '@/tutor/TutorContext';
import { buildAnchor, visibleSelectionText, visibleText } from '@/tutor/anchor';
import { endExamGuard, startExamGuard } from '@/learning/examGuard';

beforeEach(() => {
  freshDB();
  _resetVisibility();
});
afterEach(() => {
  cleanup();
  endExamGuard();
});

let api: VisApi | null = null;
function Page({ children }: { children?: ReactNode }) {
  const v = useVisibilityStore(fixtureLesson.id);
  api = v;
  return (
    <TutorProviderUI>
      <VisibilityProvider api={v}><LessonPageContent lesson={fixtureLesson} page={fixtureLesson.pages[0]} />{children}</VisibilityProvider>
    </TutorProviderUI>
  );
}

describe('HelpAnchor from visible content only', () => {
  it('block excerpt excludes hidden cells and UI labels', () => {
    render(<Page />);
    const dlg = document.querySelector('[data-block-id="fx-b6"]')!;
    expect(visibleText(dlg)).toContain('I am Rahim.');
    act(() => api!.setMode('hide-en'));
    const t = visibleText(dlg);
    expect(t).toContain('Minä olen Rahim.');
    expect(t).not.toContain('I am Rahim');
    expect(t).not.toContain('Hi!');
    expect(t).not.toMatch(/Hidden English|Listen|Ask my teacher/);
  });

  it('selection excerpt drops masked text even if the range covers it', () => {
    render(<Page />);
    act(() => api!.setMode('hide-en'));
    const dlg = document.querySelector('[data-block-id="fx-b6"]')!;
    const r = document.createRange();
    r.selectNodeContents(dlg.querySelectorAll('.dialogue-line')[1]);
    const s = visibleSelectionText(r, dlg);
    expect(s).toContain('Rahim');
    expect(s).not.toContain('I am Rahim');
  });

  it('builds anchors with ids, revision and concepts', () => {
    const block = fixtureLesson.pages[0].blocks.find((b) => b.id === 'fx-b9')!;
    const a = buildAnchor({ lesson: fixtureLesson, pageId: 'fx-p1', block, excerpt: 'olen', fromSelection: true, contentRevision: 2 });
    expect(a).toMatchObject({ lessonId: 'fx-l1', pageId: 'fx-p1', blockId: 'fx-b9', blockType: 'breakdown', contentRevision: 2, excerpt: 'olen', fromSelection: true, helpIds: ['h-fx-olen'], conceptIds: ['c-fx-olla'] });
  });

  it('block Ask button opens the sheet quoting only visible text; Close returns', async () => {
    render(<Page />);
    act(() => api!.setMode('hide-en'));
    fireEvent.click(screen.getByRole('button', { name: 'Ask my teacher about this dialogue: Meeting' }));
    const sheet = await screen.findByTestId('tutor-sheet');
    const quote = sheet.querySelector('.quote')!.textContent!;
    expect(quote).toContain('Minä olen Rahim.');
    expect(quote).not.toContain('I am Rahim');
    expect(sheet.textContent).toContain('Testi — Fixture lesson');
    fireEvent.click(screen.getByRole('button', { name: 'What does this mean?' }));
    // fixture help is not in the bundled course index, so the authored resolver answers honestly or from lesson fallback
    await waitFor(() => expect(sheet.querySelector('.msg-teacher')).toBeTruthy());
    expect(sheet.querySelector('.msg-learner')?.textContent).toBe('What does this mean?');
    fireEvent.click(screen.getByRole('button', { name: 'Close and return to the lesson' }));
    expect(screen.queryByTestId('tutor-sheet')).toBeNull();
  });

  it('is disabled while an exam is unsubmitted', () => {
    startExamGuard('t');
    render(<Page />);
    const b = screen.getAllByRole('button', { name: 'Ask my teacher — off during your test' });
    expect(b.length).toBeGreaterThan(0);
    expect((b[0] as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(b[0]);
    expect(screen.queryByTestId('tutor-sheet')).toBeNull();
  });
});
