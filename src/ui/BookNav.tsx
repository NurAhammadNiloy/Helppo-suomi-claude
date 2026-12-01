/** Chapter / lesson navigation + bookmarks (A5). Used in the landscape sidebar and the portrait drawer. */
import { useEffect, useState } from 'react';
import type { Bookmark } from '@/contracts/learning';
import { getCourse, plainText } from '@/content';
import { bookmarksRepo } from '@/storage/repos';
import { href, type Route } from './router';

function pageLabel(p: { blocks: { type: string; text?: string }[] }, i: number): string {
  const h = p.blocks.find((b) => b.type === 'heading');
  const t = h?.text ? plainText(h.text).trim() : '';
  return t || `Page ${i + 1}`;
}

export function BookNav({ route, refreshKey, onNavigate }: { route: Route; refreshKey?: number; onNavigate?: () => void }) {
  const idx = getCourse();
  const [bms, setBms] = useState<Bookmark[]>([]);
  useEffect(() => {
    void bookmarksRepo.all().then(setBms).catch(() => undefined);
  }, [refreshKey, route]);
  const curLesson = route.name === 'book' ? route.lessonId : undefined;
  const units = [...idx.course.units].sort((a, b) => a.order - b.order);
  return (
    <nav aria-label="Chapters and lessons" onClick={(e) => (e.target as HTMLElement).closest('a') && onNavigate?.()}>
      {units.map((u) => (
        <div key={u.id}>
          <div className="nav-unit">{u.id.toUpperCase()} · {u.titleEn}</div>
          {u.status === 'planned' || u.lessonIds.length === 0 ? (
            <div className="nav-planned">Planned — not written yet</div>
          ) : (
            <ul className="nav-list">
              {u.lessonIds.map((lid) => {
                const l = idx.lessons.get(lid);
                if (!l) return null;
                const cur = curLesson === l.id;
                return (
                  <li key={lid}>
                    <a href={href({ name: 'book', lessonId: l.id })} aria-current={cur ? 'page' : undefined}><span lang="fi">{l.titleFi}</span></a>
                    {cur && (
                      <ul className="nav-list" style={{ paddingLeft: 14 }}>
                        {l.pages.map((p, i) => (
                          <li key={p.id}><a href={href({ name: 'book', lessonId: l.id, pageId: p.id })} aria-current={route.name === 'book' && route.pageId === p.id ? 'page' : undefined}>{pageLabel(p, i)}</a></li>
                        ))}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      ))}
      <div className="nav-unit">Bookmarks</div>
      {bms.length === 0 ? <div className="nav-planned">No bookmarks yet.</div> : (
        <ul className="nav-list">
          {bms.map((b) => <li key={b.id}><a href={href({ name: 'book', lessonId: b.lessonId, pageId: b.pageId })}>{b.label ?? `${b.lessonId} · ${b.pageId}`}</a></li>)}
        </ul>
      )}
    </nav>
  );
}
