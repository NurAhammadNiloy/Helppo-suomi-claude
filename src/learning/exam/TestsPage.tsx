/** Tests destination (A5): chapter tests per unit; honest "not available" when a unit has no test yet. */
import { useEffect, useState } from 'react';
import type { Exercise } from '@/contracts/content';
import type { ExamResult } from '@/contracts/learning';
import { getCourse } from '@/content';
import { examsRepo } from '@/storage/repos';
import { href } from '@/ui/router';
import { ExamView } from './ExamView';

export function TestsPage({ unitId }: { unitId?: string }) {
  const idx = getCourse();
  const [results, setResults] = useState<ExamResult[]>([]);
  useEffect(() => {
    void examsRepo.all().then(setResults).catch(() => undefined);
  }, [unitId]);

  if (unitId) {
    const unit = idx.course.units.find((u) => u.id === unitId);
    if (!unit) return <div className="main-narrow card"><h1>Unit not found</h1></div>;
    if (!unit.test) {
      return (
        <div className="main-narrow card">
          <h1 style={{ marginTop: 0 }}>{unit.id.toUpperCase()} · {unit.titleEn}</h1>
          <p>Test not available yet.</p>
          <p><a href={href({ name: 'tests' })}>All tests</a></p>
        </div>
      );
    }
    const exercises = unit.test.exerciseIds.map((id) => idx.exercises.get(id)).filter((e): e is Exercise => !!e);
    const missing = unit.test.exerciseIds.filter((id) => !idx.exercises.has(id));
    return (
      <div className="main-narrow">
        {missing.length > 0 && <p className="error-text">Some test questions are missing from the course: {missing.join(', ')}</p>}
        <ExamView key={unit.test.id} testId={unit.test.id} unitId={unit.id} title={unit.test.title} exercises={exercises} />
      </div>
    );
  }

  const units = [...idx.course.units].sort((a, b) => a.order - b.order);
  return (
    <div className="main-narrow stack">
      <h1 style={{ margin: 0 }}>Tests</h1>
      <p className="muted" style={{ margin: 0 }}>Chapter tests have no hints and no teacher until you submit. Scores count only answers the app can check; you check handwriting and speaking yourself.</p>
      <ul className="list-plain">
        {units.map((u) => {
          const last = results.find((r) => r.unitId === u.id);
          return (
            <li key={u.id} className="card row" style={{ justifyContent: 'space-between' }}>
              <span><strong>{u.id.toUpperCase()}</strong> · <span lang="fi">{u.titleFi}</span> <span className="muted">— {u.titleEn}</span></span>
              {u.test ? (
                <span className="row">
                  {last && <span className="muted">Last: {last.objectiveCorrect}/{last.objectiveTotal} on {new Date(last.submittedAt).toLocaleDateString()}</span>}
                  <a className="btn" href={href({ name: 'tests', unitId: u.id })}>Open test</a>
                </span>
              ) : <span className="badge">{u.status === 'planned' ? 'Planned — not written yet' : 'Test not available yet'}</span>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
