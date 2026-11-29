/**
 * Tutor service (A5): one entry point for the UI.
 * - Refuses while an exam is unsubmitted (TutorBlockedError) — independent of the UI hiding the buttons.
 * - Button actions → authored help (always offline).
 * - Typed questions → online teacher only when enabled + consented + configured; otherwise an honest
 *   "online teacher is off" message plus the closest authored help. Never fakes an AI answer.
 * - Online failures (timeout, 429, malformed…) fall back to authored help with the reason shown.
 */
import type { HelpAnchor, TutorAction, TutorMessage, TutorResponse } from '@/contracts/help';
import { examActive } from '@/learning/examGuard';
import { closestAuthored, candidateHelp, resolveAuthored } from './authored';
import { askOnline, buildTutorRequest, ONLINE_ERROR_TEXT, OnlineTutorError, type OnlineErrorKind } from './online';
import { plainText, getCourse, type CourseIndex } from '@/content';

export class TutorBlockedError extends Error {
  constructor() {
    super('The teacher is turned off during a test. Submit or leave the test first.');
    this.name = 'TutorBlockedError';
  }
}

export type TutorConfig = {
  enabled: boolean;
  consented: boolean;
  endpoint: string;
  token: string;
  language: 'en' | 'en+bn';
};

export function onlineAvailable(c: TutorConfig | null | undefined): boolean {
  return !!c && c.enabled && c.consented && !!c.endpoint && !!c.token;
}

export type TutorReply = { responses: TutorResponse[]; usedOnline: boolean; error?: OnlineErrorKind };

/** Reviewed explanation text for the anchor's concept (sent as context to the online teacher). */
export function conceptSummaryFor(anchor: HelpAnchor, index: CourseIndex = getCourse()): string | undefined {
  const h = candidateHelp(anchor, index)[0];
  if (!h) return undefined;
  const parts = [h.meaning, h.why].filter(Boolean).map((s) => plainText(s!));
  return parts.length ? parts.join(' ') : undefined;
}

export async function askTutor(args: {
  anchor: HelpAnchor;
  action: TutorAction;
  question?: string;
  attempt: number;
  history: TutorMessage[];
  config: TutorConfig | null;
  /** Ask the online teacher even for a button action (used after authored help ran out). */
  preferOnline?: boolean;
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
  index?: CourseIndex;
}): Promise<TutorReply> {
  if (examActive()) throw new TutorBlockedError();
  const index = args.index ?? getCourse();
  const wantsOnline = args.action === 'question' || args.preferOnline;
  if (!wantsOnline) {
    return { responses: [resolveAuthored(args.anchor, args.action, args.attempt, index)], usedOnline: false };
  }
  const closest = closestAuthored(args.anchor, index);
  if (!onlineAvailable(args.config)) {
    const off = resolveAuthored(args.anchor, 'question', 0, index);
    return { responses: closest ? [off, closest] : [off], usedOnline: false, error: 'not-configured' };
  }
  const cfg = args.config!;
  try {
    const req = buildTutorRequest({
      anchor: args.anchor, action: args.action, question: args.question, history: args.history,
      conceptSummary: conceptSummaryFor(args.anchor, index), language: cfg.language,
    });
    const r = await askOnline(req, { endpoint: cfg.endpoint, token: cfg.token, signal: args.signal, fetchImpl: args.fetchImpl });
    if (examActive()) throw new TutorBlockedError(); // exam started meanwhile: drop the answer
    return { responses: [r], usedOnline: true };
  } catch (e) {
    if (e instanceof TutorBlockedError) throw e;
    const kind: OnlineErrorKind = e instanceof OnlineTutorError ? e.kind : 'network';
    const msg: TutorResponse = { source: 'none', answer: `${ONLINE_ERROR_TEXT[kind]} Here is the closest course help instead.` };
    return { responses: closest ? [msg, closest] : [msg], usedOnline: false, error: kind };
  }
}
