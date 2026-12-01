/**
 * HelpAnchor builder (A5). The excerpt is built ONLY from what the learner can see:
 * masked content (data-hidden="true"), UI chrome (data-noexcerpt), form controls and SVG are skipped.
 */
import type { HelpAnchor } from '@/contracts/help';
import type { Block, Lesson } from '@/contracts/content';
import { getCourse } from '@/content';

export const MAX_EXCERPT = 600;

function skipEl(el: Element): boolean {
  if (el.getAttribute('data-hidden') === 'true') return true;
  if (el.getAttribute('data-noexcerpt') === 'true') return true;
  if (el.getAttribute('aria-hidden') === 'true') return true;
  const tag = el.tagName.toLowerCase();
  return tag === 'button' || tag === 'input' || tag === 'textarea' || tag === 'select' || tag === 'svg' || tag === 'audio' || tag === 'script' || tag === 'style';
}

function isInsideSkipped(node: Node, root: Node): boolean {
  let el: Node | null = node.nodeType === Node.ELEMENT_NODE ? node : node.parentNode;
  while (el && el !== root.parentNode) {
    if (el.nodeType === Node.ELEMENT_NODE && skipEl(el as Element)) return true;
    if (el === root) break;
    el = el.parentNode;
  }
  return false;
}

const NL = String.fromCharCode(1);
const BLOCKISH = /^(div|p|li|tr|h[1-6]|section|figure|figcaption|table|ul|ol|dt|dd)$/;

/** Visible text of an element (hidden masks and controls excluded), whitespace-collapsed. */
export function visibleText(root: Element): string {
  const out: string[] = [];
  const walk = (n: Node) => {
    if (n.nodeType === Node.TEXT_NODE) {
      out.push(n.nodeValue ?? '');
      return;
    }
    if (n.nodeType !== Node.ELEMENT_NODE) return;
    const el = n as Element;
    if (el !== root && skipEl(el)) return;
    const tag = el.tagName.toLowerCase();
    const blockish = BLOCKISH.test(tag) || tag === 'td' || tag === 'th';
    const isLine = el.classList.contains('dialogue-line');
    if (blockish) out.push(' ');
    if (isLine) out.push(NL);
    el.childNodes.forEach(walk);
    if (el.classList.contains('speaker')) out.push(':');
    if (isLine) out.push(NL);
    if (blockish) out.push(' ');
  };
  walk(root);
  return out.join('').replace(/\s+/g, ' ').replace(new RegExp(' ?'+NL+'[ '+NL+']*', 'g'), '\n').trim();
}

/** Visible part of a selection range inside `root` (text inside masks is dropped even if selected). */
export function visibleSelectionText(range: Range, root: Element): string {
  const parts: string[] = [];
  const doc = root.ownerDocument;
  const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let n = walker.nextNode();
  while (n) {
    if (range.intersectsNode(n) && !isInsideSkipped(n, root)) {
      const t = n.nodeValue ?? '';
      const start = n === range.startContainer ? range.startOffset : 0;
      const end = n === range.endContainer ? range.endOffset : t.length;
      parts.push(t.slice(start, end));
    }
    n = walker.nextNode();
  }
  return parts.join('').replace(/\s+/g, ' ').trim();
}

export function clampExcerpt(s: string): string {
  return s.length > MAX_EXCERPT ? `${s.slice(0, MAX_EXCERPT - 1)}…` : s;
}

/** Skill and prerequisite ids for a block (exercise blocks inherit their exercise's ids). */
function blockSkills(block: Block): { skillIds: string[]; prerequisiteIds: string[] } {
  if (block.type !== 'exercise') return { skillIds: [], prerequisiteIds: [] };
  const ex = getCourse().exercises.get(block.exerciseId);
  return { skillIds: ex?.skillIds ?? [], prerequisiteIds: ex?.prerequisiteIds ?? [] };
}

export function buildAnchor(args: {
  lesson: Lesson; pageId: string; block: Block; excerpt: string; fromSelection: boolean; contentRevision: number;
}): HelpAnchor {
  const { lesson, block } = args;
  const sk = blockSkills(block);
  return {
    lessonId: lesson.id,
    lessonTitle: `${lesson.titleFi} — ${lesson.titleEn}`,
    pageId: args.pageId,
    blockId: block.id,
    blockType: block.type,
    contentRevision: args.contentRevision,
    excerpt: clampExcerpt(args.excerpt),
    fromSelection: args.fromSelection,
    conceptIds: block.conceptIds ?? [],
    skillIds: sk.skillIds,
    prerequisiteIds: [...new Set([...sk.prerequisiteIds, ...lesson.prerequisiteIds])],
    helpIds: block.helpIds ?? [],
  };
}
