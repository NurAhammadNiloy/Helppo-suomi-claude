/**
 * SHARED CONTRACT — owned by A0 (lead). Ask My Finnish Teacher anchor + tutor port.
 */
import type { HelpAction } from './content';

/** Everything the tutor knows about where the learner asked. Built only from VISIBLE content. */
export type HelpAnchor = {
  lessonId: string;
  lessonTitle: string;
  pageId: string;
  blockId: string;
  blockType: string;
  contentRevision: number;
  /** Exactly the visible selected text (never hidden/masked text). */
  excerpt: string;
  /** True when the learner selected a text range, false when using the block Ask button. */
  fromSelection: boolean;
  conceptIds: string[];
  skillIds: string[];
  prerequisiteIds: string[];
  helpIds: string[];
};

export type TutorAction = HelpAction | 'question';

export type TutorMessage = { role: 'learner' | 'teacher'; text: string; source?: 'authored' | 'ai' };

/** Structured response format (both authored and AI help are rendered through this). */
export type TutorResponse = {
  source: 'authored' | 'ai' | 'none';
  answer: string; // short direct answer (rich markup allowed, never HTML)
  breakdown?: { fi: string; en: string; note?: string }[];
  examples?: { fi: string; en: string }[];
  check?: { question: string; answer: string };
  caveat?: string;
  /** For authored help: which entry and its review status. */
  helpId?: string;
  reviewStatus?: string;
};

/** Request body accepted by the optional server endpoint (api/tutor). Validated server side. */
export type TutorRequest = {
  promptVersion: string;
  action: TutorAction;
  question?: string; // learner typed question (untrusted)
  excerpt: string; // visible selected text (untrusted)
  lessonTitle: string;
  conceptSummary?: string; // reviewed explanation text for this concept, if any
  history: TutorMessage[]; // bounded, same concept only
  language: 'en' | 'en+bn';
};

export interface TutorProvider {
  readonly kind: 'authored' | 'online';
  ask(anchor: HelpAnchor, action: TutorAction, opts: { question?: string; attempt: number; history: TutorMessage[]; signal?: AbortSignal }): Promise<TutorResponse>;
}
