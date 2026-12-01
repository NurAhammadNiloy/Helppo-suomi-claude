/** Renderers for every textbook block type (A5). Pure presentation + hide/reveal masks + audio + Ask controls. */
import { useRef, type ReactNode } from 'react';
import type { Block, FiEn, Lesson, PageDefinition, VocabItem } from '@/contracts/content';
import { getCourse, plainText } from '@/content';
import { RichText } from './markup';
import { Masked, useVisibility } from './visibility';
import { SpeakButtons } from '@/ui/audio/SpeakButtons';
import { IconAsk } from '@/ui/icons';
import { ExerciseView } from '@/learning/exercises/ExerciseView';
import { useExamActive, useShowBengali } from '@/ui/hooks';

export const BLOCK_LABEL: Record<Block['type'], string> = {
  heading: 'heading', goals: 'list of goals', warmup: 'warm-up', paragraph: 'paragraph', callout: 'note', dialogue: 'dialogue',
  vocab: 'word list', example: 'examples', breakdown: 'sentence breakdown', rule: 'rule', soundPairs: 'sound comparison',
  image: 'picture', exercise: 'exercise', writing: 'writing task', summary: 'summary', table: 'table',
};

function blockTitle(b: Block): string | undefined {
  switch (b.type) {
    case 'dialogue': case 'rule': case 'soundPairs': return b.title;
    case 'vocab': case 'example': case 'summary': case 'table': case 'callout': return b.title;
    case 'image': return b.caption;
    default: return undefined;
  }
}

export type BlockCtx = {
  lesson: Lesson;
  page: PageDefinition;
  interactive: boolean;
  onAsk?: (block: Block, el: HTMLElement) => void;
};

const speakText = (x: { fi: string; audio?: string }) => x.audio ?? plainText(x.fi);

/** Finnish + English pair with independent masks, audio and spoken-variant label. */
export function FiEnView({ item, id, blockId, interactive, big, audioLabel }: {
  item: FiEn; id: string; blockId: string; interactive: boolean; big?: boolean; audioLabel?: string;
}) {
  return (
    <span className="fien">
      {interactive && <SpeakButtons text={speakText(item)} label={audioLabel} />}
      <span lang="fi" className="fi" style={big ? { fontSize: 22 } : undefined}>
        <Masked kind="fi" id={`${id}:fi`} blockId={blockId}><RichText text={item.fi} words={interactive} gloss={item.gloss} className="teach" /></Masked>
      </span>
      {' '}
      <span className="line-en">
        <Masked kind="en" id={`${id}:en`} blockId={blockId}>{item.en}</Masked>
      </span>
      {item.spoken && (
        <span style={{ display: 'block', fontSize: 14 }}>
          <span className="spoken-label">Spoken</span>
          <span lang="fi"><Masked kind="fi" id={`${id}:sp`} blockId={blockId}>{item.spoken}</Masked></span>
        </span>
      )}
      {item.note && <span className="muted" style={{ display: 'block', fontSize: 14 }}>{item.note}</span>}
    </span>
  );
}

function HideToggles({ blockId }: { blockId: string }) {
  const vis = useVisibility();
  if (!vis) {
    // Print/export has no visibility store: keep the identical slot so the page layout (and ink) matches the reader.
    return (
      <div className="block-tools" data-noexcerpt="true" aria-hidden="true" style={{ visibility: 'hidden' }}>
        <button type="button" className="btn btn-small" tabIndex={-1} disabled>Hide Finnish here</button>
        <button type="button" className="btn btn-small" tabIndex={-1} disabled>Hide English here</button>
      </div>
    );
  }
  const b = vis.state.blockHidden[blockId] ?? {};
  return (
    <div className="block-tools" data-noexcerpt="true">
      <button type="button" className="btn btn-small" aria-pressed={!!b.fi} onClick={() => vis.toggleBlock(blockId, 'fi')}>Hide Finnish here</button>
      <button type="button" className="btn btn-small" aria-pressed={!!b.en} onClick={() => vis.toggleBlock(blockId, 'en')}>Hide English here</button>
    </div>
  );
}

const NO_ASK = new Set<Block['type']>(['heading', 'goals', 'summary']);

function BlockFrame({ block, ctx, children, toggles }: { block: Block; ctx: BlockCtx; children: ReactNode; toggles?: boolean }) {
  const ref = useRef<HTMLElement>(null);
  const exam = useExamActive();
  const title = blockTitle(block);
  return (
    <section ref={ref} className="block" data-block-id={block.id} data-block-type={block.type}>
      {ctx.interactive && !NO_ASK.has(block.type) && (
        <div className="block-ask" data-noexcerpt="true">
          <button
            type="button" className="btn" disabled={!!exam}
            aria-label={exam ? 'Ask my teacher — off during your test' : `Ask my teacher about this ${BLOCK_LABEL[block.type]}${title ? `: ${title}` : ''}`}
            title={exam ? 'The teacher is off during a test' : 'Ask my teacher'}
            onClick={() => ref.current && ctx.onAsk?.(block, ref.current)}
          >
            <IconAsk />
          </button>
        </div>
      )}
      {toggles && ctx.interactive && <HideToggles blockId={block.id} />}
      {children}
    </section>
  );
}

const taskCache = new WeakMap<Lesson, Map<string, number>>();
/** Exercises and writing tasks are numbered through the lesson like a printed book ("Harjoitus 3"). */
export function taskNumber(lesson: Lesson, blockId: string): number {
  let m = taskCache.get(lesson);
  if (!m) {
    m = new Map();
    let n = 0;
    for (const p of lesson.pages) for (const blk of p.blocks) if (blk.type === 'exercise' || blk.type === 'writing') m.set(blk.id, ++n);
    taskCache.set(lesson, m);
  }
  return m.get(blockId) ?? 0;
}

const POS_CHIP: Partial<Record<VocabItem['pos'], string>> = { noun: 'N', verb: 'V', pronoun: 'P' };
const CHIP_UNITS = new Set(['k0', 'k1', 'k2']);

function VocabTable({ block, ctx }: { block: Extract<Block, { type: 'vocab' }>; ctx: BlockCtx }) {
  const idx = getCourse();
  const items = block.vocabIds.map((id) => ctx.lesson.vocab.find((v) => v.id === id) ?? idx.vocab.get(id)).filter((v): v is VocabItem => !!v);
  const missing = block.vocabIds.filter((id) => !ctx.lesson.vocab.some((v) => v.id === id) && !idx.vocab.has(id));
  const anyImg = items.some((v) => v.illustrationId);
  const showBn = useShowBengali();
  const anyBn = showBn && items.some((v) => v.bn);
  const chips = CHIP_UNITS.has(ctx.lesson.unitId);
  return (
    <>
      {block.title && <h3 className="block-title">{block.title}</h3>}
      <ul className="vocab-cards">
        {items.map((v) => {
          const il = v.illustrationId ? idx.illustrations.get(v.illustrationId) : undefined;
          const id = `${block.id}:${v.id}`;
          return (
            <li key={v.id} className={`vocab-card${anyImg ? '' : ' no-img'}`}>
              {anyImg && (il?.url ? <img className="vocab-img" src={il.url} alt={il.alt} /> : <span style={{ width: 60 }} />)}
              <div className="vocab-main">
                <div className="vocab-fi">
                  {chips && POS_CHIP[v.pos] && (
                    <span className="pos-chip" data-pos={v.pos} title={v.pos} aria-label={v.pos}>{POS_CHIP[v.pos]}</span>
                  )}
                  <span lang="fi" className="fi">
                    <Masked kind="fi" id={`${id}:fi`} blockId={block.id}><RichText text={v.fi} words={ctx.interactive} /></Masked>
                  </span>
                </div>
                <div className="vocab-en-row">
                  <div className="vocab-en"><Masked kind="en" id={`${id}:en`} blockId={block.id}>{v.en}</Masked></div>
                  {ctx.interactive && <SpeakButtons text={v.fi} />}
                </div>
                {v.chunk && <div className="vocab-extra">Learn as one piece for now</div>}
                {(v.syllables || v.spoken) && (
                  <div className="vocab-extra">
                    <Masked kind="fi" id={`${id}:syl`} blockId={block.id}>
                      <span lang="fi">{v.syllables ?? ''}</span>
                      {v.spoken && <> <span className="spoken-label">Spoken</span><span lang="fi">{v.spoken}</span></>}
                    </Masked>
                  </div>
                )}
                {v.example && (
                  <div className="vocab-extra">
                    <Masked kind="fi" id={`${id}:exfi`} blockId={block.id}><span lang="fi">{plainText(v.example.fi)}</span></Masked>{' '}
                    <Masked kind="en" id={`${id}:exen`} blockId={block.id}>{v.example.en}</Masked>
                  </div>
                )}
                {anyBn && v.bn && <div className="vocab-extra" lang="bn"><Masked kind="en" id={`${id}:bn`} blockId={block.id}>{v.bn}</Masked></div>}
              </div>
            </li>
          );
        })}
      </ul>
      {missing.length > 0 && <p className="error-text">Missing vocabulary: {missing.join(', ')}</p>}
    </>
  );
}

function Illustration({ id, width, caption }: { id: string; width?: number; caption?: string }) {
  const il = getCourse().illustrations.get(id);
  if (!il?.url) return <div className="error-text">Missing illustration: {id}</div>;
  return (
    <figure className="fig">
      <img src={il.url} alt={il.alt} style={width ? { width } : undefined} />
      {caption && <figcaption>{caption}</figcaption>}
    </figure>
  );
}

function RichTable({ headers, rows, block, ctx, fiColumns = [], enColumns = [] }: {
  headers: string[]; rows: string[][]; block: Block; ctx: BlockCtx; fiColumns?: number[]; enColumns?: number[];
}) {
  return (
    <table className="tb">
      <thead><tr>{headers.map((h, i) => <th key={i} scope="col">{h}</th>)}</tr></thead>
      <tbody>
        {rows.map((r, ri) => (
          <tr key={ri}>
            {r.map((c, ci) => {
              const id = `${block.id}:r${ri}c${ci}`;
              if (fiColumns.includes(ci)) {
                return (
                  <td key={ci}>
                    <span className="cell-fi">
                      {ctx.interactive && <SpeakButtons text={plainText(c)} slow={false} />}
                      <span lang="fi" className="fi"><Masked kind="fi" id={id} blockId={block.id}><RichText text={c} words={ctx.interactive} className="teach" /></Masked></span>
                    </span>
                  </td>
                );
              }
              if (enColumns.includes(ci)) return <td key={ci}><Masked kind="en" id={id} blockId={block.id}><RichText text={c} /></Masked></td>;
              return <td key={ci}><RichText text={c} className="teach" /></td>;
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function ExampleList({ items, block, ctx, prefix = 'e' }: { items: FiEn[]; block: Block; ctx: BlockCtx; prefix?: string }) {
  return (
    <ul className="example-list">
      {items.map((it, i) => (
        <li key={i}><FiEnView item={it} id={`${block.id}:${prefix}${i}`} blockId={block.id} interactive={ctx.interactive} audioLabel={`example ${i + 1}`} /></li>
      ))}
    </ul>
  );
}

export function BlockView({ block, ctx }: { block: Block; ctx: BlockCtx }) {
  const b = block;
  switch (b.type) {
    case 'heading': {
      const H = (b.level === 1 ? 'h2' : b.level === 2 ? 'h3' : 'h4') as 'h2' | 'h3' | 'h4';
      return <BlockFrame block={b} ctx={ctx}><H><RichText text={b.text} /></H></BlockFrame>;
    }
    case 'goals':
      return (
        <BlockFrame block={b} ctx={ctx}>
          <h3 className="goals-title">Today you will</h3>
          <ul className="goals">{b.items.map((g, i) => <li key={i}>{g}</li>)}</ul>
        </BlockFrame>
      );
    case 'warmup':
      return (
        <BlockFrame block={b} ctx={ctx} toggles>
          <h3 className="block-title">Warm-up</h3>
          <p>{b.prompt}</p>
          <ExampleList items={b.items} block={b} ctx={ctx} prefix="w" />
        </BlockFrame>
      );
    case 'paragraph':
      return <BlockFrame block={b} ctx={ctx}><p><RichText text={b.text} className="teach" /></p></BlockFrame>;
    case 'callout':
      return (
        <BlockFrame block={b} ctx={ctx}>
          <div className="callout" data-variant={b.variant}>
            {(b.title || b.variant === 'spoken') && (
              <div className="callout-title">
                {b.variant === 'spoken' && <span className="spoken-label">Spoken</span>}{b.title}
              </div>
            )}
            <RichText text={b.text} className="teach" />
          </div>
        </BlockFrame>
      );
    case 'dialogue':
      return (
        <BlockFrame block={b} ctx={ctx} toggles>
          <div className="dialogue">
            <div className="dialogue-head">
              {b.illustrationId && <Illustration id={b.illustrationId} width={190} />}
              <div>
                <h3 className="block-title">{b.title}</h3>
                <p className="dialogue-situation">{b.situation}</p>
                {ctx.interactive && (
                  <div className="row" data-noexcerpt="true">
                    <span className="muted" style={{ fontSize: 14 }}>Whole dialogue:</span>
                    <SpeakButtons text={b.lines.map((l) => speakText(l)).join(' ')} label="the whole dialogue" repeat />
                  </div>
                )}
              </div>
            </div>
            {b.lines.map((l, i) => (
              <div className="dialogue-line" key={i}>
                <span className="speaker">{l.speaker}</span>
                <span className="line-text"><FiEnView item={l} id={`${b.id}:l${i}`} blockId={b.id} interactive={ctx.interactive} audioLabel={`line ${i + 1}`} /></span>
                <span />
              </div>
            ))}
          </div>
        </BlockFrame>
      );
    case 'vocab':
      return <BlockFrame block={b} ctx={ctx} toggles><VocabTable block={b} ctx={ctx} /></BlockFrame>;
    case 'example':
      return (
        <BlockFrame block={b} ctx={ctx}>
          {b.title && <h3 className="block-title">{b.title}</h3>}
          <ExampleList items={b.items} block={b} ctx={ctx} />
        </BlockFrame>
      );
    case 'breakdown':
      return (
        <BlockFrame block={b} ctx={ctx}>
          <h3 className="block-title">Sentence breakdown</h3>
          <div style={{ fontSize: 22 }}><FiEnView item={b.sentence} id={`${b.id}:s`} blockId={b.id} interactive={ctx.interactive} big audioLabel="the sentence" /></div>
          <div className="breakdown-parts">
            {b.parts.map((p, i) => (
              <div className="part-chip" key={i}>
                <div className="part-fi" lang="fi"><Masked kind="fi" id={`${b.id}:p${i}fi`} blockId={b.id}><RichText text={p.fi} words={ctx.interactive} className="teach" /></Masked></div>
                <div className="part-en"><Masked kind="en" id={`${b.id}:p${i}en`} blockId={b.id}>{p.en}</Masked></div>
                {p.role && <div className="part-role">{p.role}</div>}
              </div>
            ))}
          </div>
          {b.explanation && <p className="muted" style={{ fontSize: 15 }}><RichText text={b.explanation} /></p>}
        </BlockFrame>
      );
    case 'rule':
      return (
        <BlockFrame block={b} ctx={ctx}>
          <div className="rule">
            <h3 className="block-title">{b.title}</h3>
            <p><RichText text={b.explanation} className="teach" /></p>
            {b.table && <RichTable headers={b.table.headers} rows={b.table.rows} block={b} ctx={ctx} />}
            <ExampleList items={b.examples} block={b} ctx={ctx} />
          </div>
        </BlockFrame>
      );
    case 'soundPairs':
      return (
        <BlockFrame block={b} ctx={ctx}>
          <h3 className="block-title">{b.title}</h3>
          <p className="muted" style={{ fontSize: 15 }}>{b.explanation}</p>
          {b.pairs.map((group, gi) => (
            <div className="sound-pairs" key={gi} role="group" aria-label={`Comparison ${gi + 1}`}>
              {group.map((it, i) => (
                <div className="sound-item" key={i}>
                  <div className="row" style={{ gap: 4 }}>
                    {ctx.interactive && <SpeakButtons text={speakText(it)} label={`word ${i + 1}`} />}
                    <span lang="fi" className="fi"><Masked kind="fi" id={`${b.id}:g${gi}i${i}:fi`} blockId={b.id}><RichText text={it.fi} words={ctx.interactive} /></Masked></span>
                  </div>
                  <div className="line-en"><Masked kind="en" id={`${b.id}:g${gi}i${i}:en`} blockId={b.id}>{it.en}</Masked></div>
                </div>
              ))}
            </div>
          ))}
        </BlockFrame>
      );
    case 'image':
      return <BlockFrame block={b} ctx={ctx}><Illustration id={b.illustrationId} width={b.width} caption={b.caption} /></BlockFrame>;
    case 'exercise': {
      const ex = ctx.lesson.exercises.find((e) => e.id === b.exerciseId) ?? getCourse().exercises.get(b.exerciseId);
      return (
        <BlockFrame block={b} ctx={ctx}>
          <div className="ex-number">Harjoitus {taskNumber(ctx.lesson, b.id)}</div>
          {ex ? (ctx.interactive ? <ExerciseView exercise={ex} mode="practice" maskPrefix={b.id} /> : <div className="ex"><div className="ex-prompt">{ex.prompt}</div></div>)
            : <p className="error-text">Missing exercise: {b.exerciseId}</p>}
        </BlockFrame>
      );
    }
    case 'writing':
      return (
        <BlockFrame block={b} ctx={ctx}>
          <div className="ex-number">Harjoitus {taskNumber(ctx.lesson, b.id)}</div>
          <p style={{ fontWeight: 600 }}>{b.prompt}</p>
          <div className="writing-lines" style={{ height: Math.max(b.height ?? 0, 160) }} role="img" aria-label="Handwriting area — write with Apple Pencil" data-writing-area={b.id} />
          {b.modelAnswer && (
            <div style={{ marginTop: 4 }} data-noexcerpt="true">
              <span className="muted">Model answer: </span>
              <Masked kind="answer" id={`${b.id}:model`} ariaLabel="Model answer hidden — tap to show" shortLabel="Show model answer"><span lang="fi">{b.modelAnswer}</span></Masked>
            </div>
          )}
        </BlockFrame>
      );
    case 'summary':
      return (
        <BlockFrame block={b} ctx={ctx}>
          <div className="summary">
            <h3 className="block-title">{b.title ?? 'Summary'}</h3>
            <ul>{b.items.map((it, i) => <li key={i}><RichText text={it} className="teach" /></li>)}</ul>
          </div>
        </BlockFrame>
      );
    case 'table':
      return (
        <BlockFrame block={b} ctx={ctx} toggles={!!(b.fiColumns?.length || b.enColumns?.length)}>
          {b.title && <h3 className="block-title">{b.title}</h3>}
          <RichTable headers={b.headers} rows={b.rows} block={b} ctx={ctx} fiColumns={b.fiColumns} enColumns={b.enColumns} />
        </BlockFrame>
      );
  }
}
