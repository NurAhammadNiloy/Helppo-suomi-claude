/** Book contents (A5): units → lessons (planned units shown honestly), searchable words and grammar. */
import { useMemo, useState } from 'react';
import { getCourse, plainText } from '@/content';
import { href } from '@/ui/router';

export function BookIndex({ completed }: { completed: Record<string, number> }) {
  const idx = getCourse();
  const units = [...idx.course.units].sort((a, b) => a.order - b.order);
  const [q, setQ] = useState('');
  const query = q.trim().toLocaleLowerCase('fi');

  const words = useMemo(() => [...idx.vocab.values()], [idx]);
  const rules = useMemo(() => {
    const out: { lessonId: string; pageId: string; title: string; text: string }[] = [];
    for (const l of idx.orderedLessons) for (const p of l.pages) for (const b of p.blocks) {
      if (b.type === 'rule') out.push({ lessonId: l.id, pageId: p.id, title: b.title, text: plainText(b.explanation) });
      if (b.type === 'breakdown') out.push({ lessonId: l.id, pageId: p.id, title: plainText(b.sentence.fi), text: b.sentence.en });
    }
    return out;
  }, [idx]);
  const wordHits = query ? words.filter((v) => v.fi.toLocaleLowerCase('fi').includes(query) || v.en.toLowerCase().includes(query)) : [];
  const ruleHits = query ? rules.filter((r) => r.title.toLocaleLowerCase('fi').includes(query) || r.text.toLowerCase().includes(query)) : [];
  const pageOf = (vocabLesson: string) => idx.lessons.get(vocabLesson)?.pages.find((p) => p.blocks.some((b) => b.type === 'vocab'))?.id;

  return (
    <div className="main-narrow stack">
      <h1 style={{ margin: 0 }}>Book</h1>
      <div className="card">
        <label htmlFor="book-search" style={{ fontWeight: 600 }}>Search words and grammar</label>
        <input id="book-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. olen, student" style={{ width: '100%', marginTop: 6 }} />
        {query && (
          <div className="stack" style={{ marginTop: 10, gap: 8 }}>
            <div>
              <h2 style={{ fontSize: 16, margin: '0 0 4px' }}>Words ({wordHits.length})</h2>
              {wordHits.length === 0 ? <p className="muted">No words found.</p> : (
                <ul className="list-plain" style={{ gap: 4 }}>
                  {wordHits.map((v) => (
                    <li key={v.id}><a href={href({ name: 'book', lessonId: v.lessonId, pageId: pageOf(v.lessonId) })}><span lang="fi"><strong>{v.fi}</strong></span></a> — {v.en} <span className="muted">({v.pos})</span></li>
                  ))}
                </ul>
              )}
            </div>
            <div>
              <h2 style={{ fontSize: 16, margin: '0 0 4px' }}>Grammar ({ruleHits.length})</h2>
              {ruleHits.length === 0 ? <p className="muted">No grammar found.</p> : (
                <ul className="list-plain" style={{ gap: 4 }}>
                  {ruleHits.map((r, i) => <li key={i}><a href={href({ name: 'book', lessonId: r.lessonId, pageId: r.pageId })}>{r.title}</a> <span className="muted">— {r.text.slice(0, 90)}</span></li>)}
                </ul>
              )}
            </div>
          </div>
        )}
      </div>
      {units.map((u) => (
        <section key={u.id} className="card" aria-labelledby={`unit-${u.id}`}>
          <h2 id={`unit-${u.id}`} style={{ margin: '0 0 2px', fontSize: 20 }}>
            {u.id.toUpperCase()} · <span lang="fi">{u.titleFi}</span> <span className="muted" style={{ fontWeight: 400 }}>— {u.titleEn}</span>
          </h2>
          <p className="muted" style={{ margin: '0 0 8px' }}>{u.summary}</p>
          {u.status === 'planned' || u.lessonIds.length === 0 ? (
            <p><span className="badge">Planned — not written yet</span></p>
          ) : (
            <ol className="list-plain">
              {u.lessonIds.map((lid) => {
                const l = idx.lessons.get(lid);
                if (!l) return <li key={lid} className="muted">{lid} — not available yet</li>;
                return (
                  <li key={lid}>
                    <a href={href({ name: 'book', lessonId: l.id })} style={{ fontSize: 18 }}><span lang="fi">{l.titleFi}</span></a>
                    <span className="muted"> — {l.titleEn} · about {l.minutes} min</span>
                    {completed[l.id] && <span className="badge badge-ok" style={{ marginLeft: 6 }}>Done</span>}
                    {l.reviewStatus === 'draft' && <span className="badge" style={{ marginLeft: 6 }}>Draft content</span>}
                  </li>
                );
              })}
            </ol>
          )}
          {u.test && <p style={{ margin: '8px 0 0' }}><a href={href({ name: 'tests', unitId: u.id })}>Chapter test: {u.test.title}</a></p>}
        </section>
      ))}
    </div>
  );
}
