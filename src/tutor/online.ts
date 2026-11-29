/**
 * Optional online teacher client (A5). Calls the protected server adapter (api/tutor.ts).
 * Sends ONLY: promptVersion, action, question, visible excerpt, lesson title, reviewed concept summary,
 * bounded same-concept history (≤ 6 messages), language. Never ink, recordings, notes, progress or identity.
 * Timeout 20 s, cancellable, response validated with zod and rendered as text only.
 */
import type { HelpAnchor, TutorAction, TutorMessage, TutorRequest, TutorResponse } from '@/contracts/help';
import { LIMITS, PROMPT_VERSION, TutorEnvelopeZ, TutorRequestZ } from './schema';

export const ONLINE_TIMEOUT_MS = 20_000;

export type OnlineErrorKind = 'not-configured' | 'timeout' | 'aborted' | 'network' | 'rate-limit' | 'unauthorized' | 'http' | 'malformed';

export class OnlineTutorError extends Error {
  constructor(public kind: OnlineErrorKind, message: string) {
    super(message);
    this.name = 'OnlineTutorError';
  }
}

export const ONLINE_ERROR_TEXT: Record<OnlineErrorKind, string> = {
  'not-configured': 'The online teacher is off.',
  timeout: 'The online teacher took too long (20 seconds) and was stopped.',
  aborted: 'You cancelled the question.',
  network: 'The online teacher could not be reached (no connection?).',
  'rate-limit': 'The online teacher has reached its usage limit for now. Try again later.',
  unauthorized: 'The online teacher refused the access code. Check it in Settings.',
  http: 'The online teacher had a problem answering.',
  malformed: 'The online teacher sent an answer in the wrong format, so it was not shown.',
};

const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n) : s);

export function buildTutorRequest(args: {
  anchor: HelpAnchor; action: TutorAction; question?: string; history: TutorMessage[];
  conceptSummary?: string; language: 'en' | 'en+bn';
}): TutorRequest {
  const req: TutorRequest = {
    promptVersion: PROMPT_VERSION,
    action: args.action,
    excerpt: clip(args.anchor.excerpt, LIMITS.excerpt),
    lessonTitle: clip(args.anchor.lessonTitle, LIMITS.lessonTitle),
    history: args.history.slice(-LIMITS.historyMessages).map((m) => ({
      role: m.role, text: clip(m.text, LIMITS.historyText), ...(m.source ? { source: m.source } : {}),
    })),
    language: args.language,
  };
  const q = args.question?.trim();
  if (q) req.question = clip(q, LIMITS.question);
  if (args.conceptSummary) req.conceptSummary = clip(args.conceptSummary, LIMITS.conceptSummary);
  return req;
}

export function isAllowedEndpoint(endpoint: string): boolean {
  if (/^\/[^/]/.test(endpoint)) return true; // same-origin path
  try {
    const u = new URL(endpoint);
    return u.protocol === 'https:' || (u.protocol === 'http:' && (u.hostname === 'localhost' || u.hostname === '127.0.0.1'));
  } catch {
    return false;
  }
}

export async function askOnline(
  req: TutorRequest,
  opts: { endpoint: string; token: string; signal?: AbortSignal; timeoutMs?: number; fetchImpl?: typeof fetch },
): Promise<TutorResponse> {
  if (!opts.endpoint || !opts.token || !isAllowedEndpoint(opts.endpoint)) {
    throw new OnlineTutorError('not-configured', ONLINE_ERROR_TEXT['not-configured']);
  }
  const body = TutorRequestZ.parse(req); // never send anything outside the permitted shape
  const ctrl = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    ctrl.abort();
  }, opts.timeoutMs ?? ONLINE_TIMEOUT_MS);
  const onAbort = () => ctrl.abort();
  opts.signal?.addEventListener('abort', onAbort);
  const f = opts.fetchImpl ?? fetch;
  let res: Response;
  try {
    res = await f(opts.endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-helppo-access': opts.token },
      body: JSON.stringify(body),
      signal: ctrl.signal,
      credentials: 'omit',
      cache: 'no-store',
    });
  } catch {
    if (timedOut) throw new OnlineTutorError('timeout', ONLINE_ERROR_TEXT.timeout);
    if (opts.signal?.aborted) throw new OnlineTutorError('aborted', ONLINE_ERROR_TEXT.aborted);
    throw new OnlineTutorError('network', ONLINE_ERROR_TEXT.network);
  } finally {
    clearTimeout(timer);
    opts.signal?.removeEventListener('abort', onAbort);
  }
  if (res.status === 429) throw new OnlineTutorError('rate-limit', ONLINE_ERROR_TEXT['rate-limit']);
  if (res.status === 401 || res.status === 403) throw new OnlineTutorError('unauthorized', ONLINE_ERROR_TEXT.unauthorized);
  if (!res.ok) throw new OnlineTutorError('http', `${ONLINE_ERROR_TEXT.http} (HTTP ${res.status})`);
  let json: unknown;
  try {
    const text = await res.text();
    if (text.length > 20_000) throw new Error('too large');
    json = JSON.parse(text);
  } catch {
    throw new OnlineTutorError('malformed', ONLINE_ERROR_TEXT.malformed);
  }
  const parsed = TutorEnvelopeZ.safeParse(json);
  if (!parsed.success) throw new OnlineTutorError('malformed', ONLINE_ERROR_TEXT.malformed);
  const o = parsed.data.output;
  return {
    source: 'ai',
    answer: o.answer,
    breakdown: o.breakdown,
    examples: o.examples,
    check: o.check,
    caveat: o.caveat,
    reviewStatus: 'ai-generated-unreviewed',
  };
}
