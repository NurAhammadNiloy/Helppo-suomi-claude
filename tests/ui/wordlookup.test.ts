import { describe, expect, it } from 'vitest';
import { getCourse, plainText } from '@/content';
import { lookupGloss, lookupWord, wordKey } from '@/reader/WordPopover';

describe('tap-a-word lookup', () => {
  it('finds phrase-stored vocab despite punctuation and capitals', () => {
    const l = getCourse().lessons.get('k0-l1')!;
    expect(lookupWord('Hei', l)?.en).toMatch(/Hi/);
    const h = lookupWord('Hitaasti', l) ?? undefined;
    const g = lookupGloss('Hitaasti');
    expect(h?.en ?? g?.en ?? g?.phrase?.en).toMatch(/[Ss]low/);
  });
  it('reports coverage of Finnish words in K0–K1 dialogues', () => {
    const missing = new Set<string>();
    let total = 0;
    for (const l of getCourse().orderedLessons) for (const p of l.pages) for (const b of p.blocks) {
      if (b.type !== 'dialogue') continue;
      for (const ln of b.lines) for (const w of wordKey(plainText(ln.fi)).split(' ')) {
        if (!w) continue;
        total++;
        if (!lookupWord(w, l) && !lookupGloss(w)) missing.add(w);
      }
    }
    console.log(`dialogue words: ${total}, distinct without meaning: ${missing.size}: ${[...missing].join(', ')}`);
    expect(total).toBeGreaterThan(0);
    expect([...missing], 'add these words to vocab, a gloss, or content/glossary.json').toEqual([]);
  });
});
