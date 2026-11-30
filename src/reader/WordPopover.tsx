/** Tap-a-word popover (A5): meaning (masked when English is hidden), audio, Ask my teacher. Fixed overlay. */
import { useEffect, useRef } from 'react';
import type { Block, Lesson, PageDefinition, VocabItem } from '@/contracts/content';
import { getCourse, plainText } from '@/content';
import glossary from '@content/glossary.json';
import { Masked } from './visibility';
import { SpeakButtons } from '@/ui/audio/SpeakButtons';
import { buildAnchor } from '@/tutor/anchor';
import { useTutor } from '@/tutor/TutorContext';
import { useExamActive } from '@/ui/hooks';

export type WordTap = { word: string; gloss?: string; rect: { left: number; top: number; bottom: number; width: number }; block: Block };

const lc = (s: string) => s.normalize('NFC').toLocaleLowerCase('fi');

/** Comparison key: plain text, lowercase, without punctuation ("Hitaasti, kiitos." → "hitaasti kiitos"). */
export const wordKey = (s: string) => lc(plainText(s)).replace(/(\p{L})-(\p{L})/gu, '$1$2').replace(/[.,!?;:…"“”()–—]/g, ' ').replace(/\s+/g, ' ').trim();

type Gloss = { en: string; phrase?: { fi: string; en: string } };
let glossIndex: Map<string, Gloss> | null = null;
/** Course-wide word index built once from authored content: word-by-word glosses, breakdowns, help, phrases. */
function getGlossIndex(): Map<string, Gloss> {
  if (glossIndex) return glossIndex;
  const idx = new Map<string, Gloss>();
  const single = (fi: string, en: string) => {
    const k = wordKey(fi);
    if (k && !k.includes(' ') && en && !idx.has(k)) idx.set(k, { en });
  };
  // Small reviewed glossary for recognition-only words, names and sounds (content/glossary.json).
  for (const g of glossary as { fi: string; en: string }[]) single(g.fi, g.en);
  const course = getCourse();
  for (const l of course.orderedLessons) {
    for (const p of l.pages) for (const b of p.blocks) {
      const lines = b.type === 'dialogue' ? b.lines : b.type === 'example' ? b.items : b.type === 'warmup' ? b.items
        : b.type === 'rule' ? b.examples : b.type === 'breakdown' ? [b.sentence] : [];
      for (const ln of lines) for (const g of ln.gloss ?? []) single(g.fi, g.en);
      if (b.type === 'breakdown') for (const part of b.parts) single(part.fi, part.en);
    }
    for (const h of l.help) for (const g of h.wordByWord ?? []) single(g.fi, g.en);
  }
  // Words that only appear inside a taught phrase: show the phrase and its meaning.
  for (const v of course.vocab.values()) {
    const words = wordKey(v.fi).split(' ');
    if (words.length < 2) continue;
    for (const w of words) if (w && !idx.has(w)) idx.set(w, { en: '', phrase: { fi: v.fi, en: v.en } });
  }
  glossIndex = idx;
  return idx;
}

export function lookupWord(word: string, lesson: Lesson): VocabItem | undefined {
  const w = wordKey(word);
  return lesson.vocab.find((v) => wordKey(v.fi) === w) ?? [...getCourse().vocab.values()].find((v) => wordKey(v.fi) === w);
}

export function lookupGloss(word: string): Gloss | undefined {
  return getGlossIndex().get(wordKey(word));
}

export function WordPopover({ tap, lesson, page, onClose }: { tap: WordTap; lesson: Lesson; page: PageDefinition; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const tutor = useTutor();
  const exam = useExamActive();
  const v = lookupWord(tap.word, lesson);
  const g = v ? undefined : lookupGloss(tap.word);
  const meaning = v?.en ?? tap.gloss ?? (g?.en || undefined);
  const phrase = !meaning ? g?.phrase : undefined;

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
          : phrase
            ? <span>Part of the phrase <b lang="fi">{plainText(phrase.fi)}</b> = <Masked kind="en" id={`${tap.block.id}:pop:${lc(tap.word)}`} blockId={tap.block.id}>{phrase.en}</Masked></span>
            : <span className="muted">This word is not in the course word list yet. Tap Ask my teacher for help with it.</span>}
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
