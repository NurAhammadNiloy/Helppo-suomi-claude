/**
 * Safe inline-markup renderer (A5). Produces React elements only — never dangerouslySetInnerHTML.
 * Markup (see src/contracts/content.ts):
 *   {stem|ending}  {|ending}  {!neg}  {?clitic}  *em*
 * Anything malformed is rendered as literal text.
 */
import { Fragment, type ReactNode } from 'react';

export type SegClass = 'stem' | 'ending' | 'neg' | 'clitic' | 'em';
export type Seg = { text: string; cls?: SegClass };

export function parseRich(src: string): Seg[] {
  const out: Seg[] = [];
  let buf = '';
  const flush = () => {
    if (buf) out.push({ text: buf });
    buf = '';
  };
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (ch === '{') {
      const close = src.indexOf('}', i + 1);
      const inner = close > i ? src.slice(i + 1, close) : null;
      if (inner !== null && !inner.includes('{')) {
        flush();
        if (inner.startsWith('!')) {
          if (inner.length > 1) out.push({ text: inner.slice(1), cls: 'neg' });
        } else if (inner.startsWith('?')) {
          if (inner.length > 1) out.push({ text: inner.slice(1), cls: 'clitic' });
        } else if (inner.includes('|')) {
          const [stem, ending] = [inner.slice(0, inner.indexOf('|')), inner.slice(inner.indexOf('|') + 1)];
          if (stem) out.push({ text: stem, cls: 'stem' });
          if (ending) out.push({ text: ending, cls: 'ending' });
        } else {
          buf += inner;
        }
        i = close + 1;
        continue;
      }
    }
    if (ch === '*') {
      const close = src.indexOf('*', i + 1);
      if (close > i + 1) {
        flush();
        out.push({ text: src.slice(i + 1, close), cls: 'em' });
        i = close + 1;
        continue;
      }
    }
    buf += ch;
    i++;
  }
  flush();
  return out;
}

export function segsToPlain(segs: Seg[]): string {
  return segs.map((s) => s.text).join('');
}

function renderSeg(s: Seg, key: number): ReactNode {
  if (!s.cls) return <Fragment key={key}>{s.text}</Fragment>;
  if (s.cls === 'em') return <em key={key}>{s.text}</em>;
  return (
    <span key={key} className={s.cls}>
      {s.text}
    </span>
  );
}

const WORD_RE = /([\p{L}\p{M}][\p{L}\p{M}'’-]*)/u;

type WordPiece = { segs: Seg[]; word: string };
type Run = { kind: 'word'; piece: WordPiece } | { kind: 'other'; seg: Seg };

/** Group segments into tappable words (a word may span stem/ending segments). */
export function toRuns(segs: Seg[]): Run[] {
  const runs: Run[] = [];
  let cur: WordPiece | null = null;
  const endWord = () => {
    if (cur) runs.push({ kind: 'word', piece: cur });
    cur = null;
  };
  for (const s of segs) {
    const parts = s.text.split(WORD_RE);
    parts.forEach((p, idx) => {
      if (!p) return;
      const isWord = idx % 2 === 1;
      if (isWord) {
        if (!cur) cur = { segs: [], word: '' };
        cur.segs.push({ text: p, cls: s.cls });
        cur.word += p;
      } else {
        endWord();
        runs.push({ kind: 'other', seg: { text: p, cls: s.cls } });
      }
    });
  }
  endWord();
  return runs;
}

export type RichTextProps = {
  text: string;
  /** Wrap Finnish words in tappable spans (data-fi-word) for the word popover. */
  words?: boolean;
  /** Optional word→meaning map (from a line gloss) exposed via data-gloss for the popover. */
  gloss?: { fi: string; en: string }[];
  className?: string;
  lang?: string;
};

export function RichText({ text, words, gloss, className, lang }: RichTextProps) {
  const segs = parseRich(text);
  let children: ReactNode[];
  if (!words) {
    children = segs.map(renderSeg);
  } else {
    const gl = new Map((gloss ?? []).map((g) => [g.fi.toLocaleLowerCase('fi'), g.en]));
    children = toRuns(segs).map((r, i) => {
      if (r.kind === 'other') return renderSeg(r.seg, i);
      const g = gl.get(r.piece.word.toLocaleLowerCase('fi'));
      return (
        <span key={i} className="fi-word" data-fi-word={r.piece.word} data-gloss={g}>
          {r.piece.segs.map(renderSeg)}
        </span>
      );
    });
  }
  return (
    <span className={className} lang={lang}>
      {children}
    </span>
  );
}
