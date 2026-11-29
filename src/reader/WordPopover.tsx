/** Tap-a-word popover (A5): meaning (masked when English is hidden), audio, Ask my teacher. Fixed overlay. */
import { useEffect, useRef } from 'react';
import type { Block, Lesson, PageDefinition, VocabItem } from '@/contracts/content';
import { getCourse } from '@/content';
import { Masked } from './visibility';
import { SpeakButtons } from '@/ui/audio/SpeakButtons';
import { buildAnchor } from '@/tutor/anchor';
import { useTutor } from '@/tutor/TutorContext';
import { useExamActive } from '@/ui/hooks';

export type WordTap = { word: string; gloss?: string; rect: { left: number; top: number; bottom: number; width: number }; block: Block };

const lc = (s: string) => s.normalize('NFC').toLocaleLowerCase('fi');

export function lookupWord(word: string, lesson: Lesson): VocabItem | undefined {
  const w = lc(word);
  return lesson.vocab.find((v) => lc(v.fi) === w) ?? [...getCourse().vocab.values()].find((v) => lc(v.fi) === w);
}

export function WordPopover({ tap, lesson, page, onClose }: { tap: WordTap; lesson: Lesson; page: PageDefinition; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const tutor = useTutor();
  const exam = useExamActive();
  const v = lookupWord(tap.word, lesson);
  const meaning = v?.en ?? tap.gloss;

  useEffect(() => {
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    const onDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    window.addEventListener('keydown', onKey);
    const t = setTimeout(() => window.addEventListener('pointerdown', onDown), 0);
    window.addEventListener('scroll', onClose, { passive: true, capture: true });
    return () => {
      clearTimeout(t);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('scroll', onClose, { capture: true });
    };
  }, [onClose]);

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1024;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 768;
  const left = Math.max(8, Math.min(tap.rect.left, vw - 290));
  const below = tap.rect.bottom + 8;
  const style = below + 180 > vh ? { left, bottom: vh - tap.rect.top + 8 } : { left, top: below };

  return (
    <div ref={ref} className="popover" role="dialog" aria-label={`Word: ${tap.word}`} tabIndex={-1} style={style}>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <span className="pw-word" lang="fi">{tap.word}</span>
        <SpeakButtons text={tap.word} label="this word" />
      </div>
      {v?.syllables && <div className="muted" lang="fi" style={{ fontSize: 14 }}>{v.syllables}</div>}
      <div style={{ margin: '6px 0' }}>
        {meaning
          ? <Masked kind="en" id={`${tap.block.id}:pop:${lc(tap.word)}`} blockId={tap.block.id}>{meaning}</Masked>
          : <span className="muted">No meaning is stored for this word yet. Ask your teacher.</span>}
      </div>
      {v?.spoken && <div style={{ fontSize: 14 }}><span className="spoken-label">Spoken</span><span lang="fi">{v.spoken}</span></div>}
      {v?.note && <div className="muted" style={{ fontSize: 14 }}>{v.note}</div>}
      <div className="row" style={{ marginTop: 8 }}>
        <button
          type="button" className="btn btn-small" disabled={!!exam}
          onClick={() => {
            const anchor = buildAnchor({ lesson, pageId: page.id, block: tap.block, excerpt: tap.word, fromSelection: true, contentRevision: page.revision });
            onClose();
            tutor.openTutor(anchor);
          }}
        >Ask my teacher</button>
        <button type="button" className="btn btn-small" onClick={onClose}>Close</button>
      </div>
    </div>
  );
}
