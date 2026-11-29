/**
 * Print / export route (A5): #/print/<lessonId>. Renders every page at logical size (768 px wide), one per
 * printed sheet, then the learner taps Print (window.print → iPad share sheet → Save to Files / PDF).
 * Lead: pass `renderExtraLayer(page)` to draw ink on top of each page (logical units, same as the reader).
 */
import type { ReactNode } from 'react';
import type { PageDefinition } from '@/contracts/content';
import { getCourse } from '@/content';
import { LessonPageContent } from './LessonPageContent';
import { href } from '@/ui/router';

export type PrintViewProps = {
  lessonId: string;
  renderExtraLayer?: (page: PageDefinition, inkPageId: string) => ReactNode;
};

export function PrintView({ lessonId, renderExtraLayer }: PrintViewProps) {
  const lesson = getCourse().lessons.get(lessonId);
  if (!lesson) return <div className="card"><h1>Lesson not found</h1></div>;
  return (
    <div className="print-root">
      <div className="no-print card" style={{ maxWidth: 768, margin: '0 auto 16px' }}>
        <h1 style={{ marginTop: 0, fontSize: 22 }}>Print or export: {lesson.titleFi}</h1>
        <p className="muted">This makes a readable copy (PDF or paper). It is not a backup — use Settings → Backup to keep your work safe. Answers you typed are not included.</p>
        <div className="row">
          <button type="button" className="btn btn-primary" onClick={() => window.print()}>Print / Save as PDF</button>
          <a className="btn" href={href({ name: 'book', lessonId })}>Back to the lesson</a>
        </div>
      </div>
      {lesson.pages.map((p) => (
        <div className="print-page" key={p.id} style={{ height: p.height }}>
          <LessonPageContent lesson={lesson} page={p} printMode extraLayer={renderExtraLayer?.(p, `lesson:${p.id}`)} />
        </div>
      ))}
    </div>
  );
}
