/**
 * App settings (A5). Stored in kv 'settings'. The online-tutor access token is stored separately in
 * kv 'tutorAccessToken' and is EXCLUDED from backups (see backup.ts).
 */
import { kvGet, kvSet } from './db';

export const TOKEN_KEY = 'tutorAccessToken';
export const SETTINGS_KEY = 'settings';

export type AppSettings = {
  onlineTutorEnabled: boolean;
  /** Endpoint of the protected server adapter. */
  tutorEndpoint: string;
  /** Epoch ms when the learner accepted the online-teacher consent dialog (undefined = never). */
  tutorConsentAt?: number;
  /** Explanation language for the online teacher. */
  tutorLanguage: 'en' | 'en+bn';
  lastBackupAt?: number;
  /** Show Bengali vocabulary translations (not yet checked by a person). Default off. */
  showBengali?: boolean;
};

export const DEFAULT_SETTINGS: AppSettings = {
  onlineTutorEnabled: false,
  tutorEndpoint: '/api/tutor',
  tutorLanguage: 'en',
};

type Listener = (s: AppSettings) => void;
const listeners = new Set<Listener>();
let cache: AppSettings | null = null;

export async function loadSettings(): Promise<AppSettings> {
  if (cache) return cache;
  const stored = await kvGet<Partial<AppSettings>>(SETTINGS_KEY);
  cache = { ...DEFAULT_SETTINGS, ...(stored ?? {}) };
  return cache;
}

export async function saveSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
  const next = { ...(await loadSettings()), ...patch };
  await kvSet(SETTINGS_KEY, next);
  cache = next;
  listeners.forEach((l) => l(next));
  return next;
}

export function subscribeSettings(l: Listener): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** Test/restore hook: forget cached settings so the next load reads IndexedDB. */
export function _resetSettingsCache() {
  cache = null;
}

export async function getAccessToken(): Promise<string> {
  return (await kvGet<string>(TOKEN_KEY)) ?? '';
}
export async function setAccessToken(token: string): Promise<void> {
  await kvSet(TOKEN_KEY, token);
}
