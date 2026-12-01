/** Settings (A5): audio status, online teacher (consent), storage, backup/restore, reset. */
import { useEffect, useState } from 'react';
import { getDB, requestPersistentStorage, storageEstimate, type StoreName } from '@/storage/db';
import { getAccessToken, saveSettings, setAccessToken, _resetSettingsCache } from '@/storage/settings';
import {
  backupFileName, canShareFiles, downloadText, exportBackup, readBackupFile, restoreBackup, shareText,
  BackupValidationError, type BackupFile, type BackupPreview, type RestorePolicy,
} from '@/storage/backup';
import { buildTutorRequest, isAllowedEndpoint } from '@/tutor/online';
import type { HelpAnchor } from '@/contracts/help';
import { useSettings } from './hooks';
import { useSpeechStatus } from './audio/SpeakButtons';
import { NO_VOICE_TEXT, VOICE_HINT, speakFi } from './audio/speech';

const fmtBytes = (n?: number) => (n === undefined ? 'unknown' : n > 1e9 ? `${(n / 1e9).toFixed(1)} GB` : `${(n / 1e6).toFixed(1)} MB`);

const SAMPLE_ANCHOR: HelpAnchor = {
  lessonId: 'k0-l1', lessonTitle: 'Hei! — Hello!', pageId: 'p', blockId: 'b', blockType: 'breakdown', contentRevision: 1,
  excerpt: 'Minä olen opiskelija.', fromSelection: true, conceptIds: [], skillIds: [], prerequisiteIds: [], helpIds: [],
};

function ConsentDialog({ onAccept, onCancel, language }: { onAccept: () => void; onCancel: () => void; language: 'en' | 'en+bn' }) {
  const sample = buildTutorRequest({
    anchor: SAMPLE_ANCHOR, action: 'question', question: 'Why is it olen and not on?', history: [],
    conceptSummary: 'olen means “I am”. The ending -n shows the person is minä (I).', language,
  });
  return (
    <div className="dialog-backdrop" role="presentation">
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="consent-title">
        <h2 id="consent-title">Turn on the online teacher?</h2>
        <p>When you type a question (or tap “Ask the online teacher”), this app sends <strong>only</strong> the following to the teacher server you configured, which forwards it to an AI language-model provider:</p>
        <ul>
          <li>the text you selected or the visible text of that part of the page,</li>
          <li>your typed question,</li>
          <li>the lesson title and the course’s reviewed explanation of that concept,</li>
          <li>up to 6 earlier messages about the same part.</li>
        </ul>
        <p><strong>Never sent:</strong> your handwriting, notebooks, recordings, progress, mistakes, backups, name or any account.</p>
        <p>Example of exactly what is sent:</p>
        <pre className="payload">{JSON.stringify(sample, null, 2)}</pre>
        <p>The provider’s terms apply and the person who runs the server may pay fees for each question. AI answers can be wrong and are marked “not reviewed”. Course help keeps working without this.</p>
        <div className="row">
          <button type="button" className="btn btn-primary" onClick={onAccept}>I understand — turn it on</button>
          <button type="button" className="btn" onClick={onCancel}>Cancel</button>
        </div>
      </div>
    </div>
  );
}

function AudioSection() {
  const st = useSpeechStatus();
  return (
    <section className="card stack" aria-labelledby="set-audio">
      <h2 id="set-audio" style={{ margin: 0, fontSize: 19 }}>Finnish audio</h2>
      {!st.supported && !st.loading && <p>This browser has no speech synthesis. Audio buttons are disabled.</p>}
      {st.supported && st.voice && (
        <p style={{ margin: 0 }}>Voice: <strong>{st.voice.name}</strong> ({st.voice.lang}) · {st.voice.localService ? 'on this iPad — works offline' : 'network voice — may need internet'}. This is a synthetic voice, not a native-speaker recording.</p>
      )}
      {st.supported && !st.voice && <p style={{ margin: 0 }}>{st.loading ? 'Looking for a Finnish voice…' : `${NO_VOICE_TEXT}. ${VOICE_HINT}`} The app never uses an English voice instead.</p>}
      {st.voice && <div><button type="button" className="btn" onClick={() => speakFi('Hei! Minä olen opiskelija.')}>Test: “Hei! Minä olen opiskelija.”</button></div>}
    </section>
  );
}

function TutorSection() {
  const s = useSettings();
  const [token, setToken] = useState('');
  const [endpoint, setEndpoint] = useState('');
  const [consent, setConsent] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    void getAccessToken().then(setToken);
  }, []);
  useEffect(() => {
    if (s.loaded) setEndpoint(s.tutorEndpoint);
  }, [s.loaded, s.tutorEndpoint]);

  const toggle = async () => {
    if (s.onlineTutorEnabled) return void saveSettings({ onlineTutorEnabled: false });
    if (!s.tutorConsentAt) return setConsent(true);
    await saveSettings({ onlineTutorEnabled: true });
  };
  const saveConn = async () => {
    if (!isAllowedEndpoint(endpoint)) return setMsg('The address must start with / (same site) or https://');
    await saveSettings({ tutorEndpoint: endpoint });
    await setAccessToken(token.trim());
    setMsg('Saved on this iPad. The access code is never included in backups.');
  };
  const ready = s.onlineTutorEnabled && !!s.tutorConsentAt && !!token;
  return (
    <section className="card stack" aria-labelledby="set-tutor">
      <h2 id="set-tutor" style={{ margin: 0, fontSize: 19 }}>Online teacher (optional)</h2>
      <p style={{ margin: 0 }}>Course help works offline without this. The online teacher answers typed questions using an AI service through a protected server. It only works if someone has set up that server and given you an access code.</p>
      <p style={{ margin: 0 }}>Status: <strong>{ready ? 'on' : 'off'}</strong>{s.onlineTutorEnabled && !token ? ' — add the access code below' : ''}. No live AI connection has been verified by the app developers.</p>
      <div className="row">
        <button type="button" className="btn" aria-pressed={s.onlineTutorEnabled} onClick={() => void toggle()}>{s.onlineTutorEnabled ? 'Turn off the online teacher' : 'Turn on the online teacher'}</button>
        {s.tutorConsentAt && <button type="button" className="btn" onClick={() => void saveSettings({ tutorConsentAt: undefined, onlineTutorEnabled: false })}>Withdraw consent</button>}
      </div>
      <label>Server address<br /><input type="url" value={endpoint} onChange={(e) => setEndpoint(e.target.value)} style={{ width: '100%' }} autoCapitalize="off" autoCorrect="off" /></label>
      <label>Access code<br /><input type="password" value={token} onChange={(e) => setToken(e.target.value)} style={{ width: '100%' }} autoComplete="off" /></label>
      <label>Explanations in<br />
        <select value={s.tutorLanguage} onChange={(e) => void saveSettings({ tutorLanguage: e.target.value as 'en' | 'en+bn' })}>
          <option value="en">Simple English</option>
          <option value="en+bn">Simple English + Bengali (AI Bengali is not reviewed)</option>
        </select>
      </label>
      <label className="row"><input type="checkbox" checked={!!s.showBengali} onChange={(e) => void saveSettings({ showBengali: e.target.checked })} /> Show Bengali translations (not yet checked by a person)</label>
      <div className="row"><button type="button" className="btn btn-primary" onClick={() => void saveConn()}>Save connection</button>{msg && <span role="status">{msg}</span>}</div>
      {consent && (
        <ConsentDialog
          language={s.tutorLanguage}
          onCancel={() => setConsent(false)}
          onAccept={() => { setConsent(false); void saveSettings({ tutorConsentAt: Date.now(), onlineTutorEnabled: true }); }}
        />
      )}
    </section>
  );
}

function StorageSection() {
  const [est, setEst] = useState<{ usage?: number; quota?: number }>({});
  const [persist, setPersist] = useState<string | null>(null);
  useEffect(() => {
    void storageEstimate().then(setEst).catch(() => undefined);
    void navigator.storage?.persisted?.().then((p) => p && setPersist('The browser has agreed to keep this app’s data.')).catch(() => undefined);
  }, []);
  return (
    <section className="card stack" aria-labelledby="set-storage">
      <h2 id="set-storage" style={{ margin: 0, fontSize: 19 }}>Storage on this iPad</h2>
      <p style={{ margin: 0 }}>Used: {fmtBytes(est.usage)} of about {fmtBytes(est.quota)} available to this app.</p>
      <p style={{ margin: 0 }} className="muted">Everything (handwriting, notes, progress) is stored only on this iPad. iPadOS can still delete website data — for example if storage is very low, or if the app is not opened for a long time in Safari. Export a backup regularly.</p>
      <div className="row">
        <button type="button" className="btn" onClick={async () => {
          const r = await requestPersistentStorage();
          setPersist(!r.supported ? 'This browser does not support this request.' : r.persisted ? 'The browser has agreed to keep this app’s data. Backups are still recommended.' : 'The browser did not agree (yet). Adding the app to the Home Screen and using it often helps. Keep making backups.');
        }}>Ask browser to keep my data</button>
        {persist && <span role="status">{persist}</span>}
      </div>
    </section>
  );
}

function BackupSection() {
  const s = useSettings();
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<{ data: BackupFile; preview: BackupPreview } | null>(null);
  const [policy, setPolicy] = useState<RestorePolicy>('merge');
  const [confirmReplace, setConfirmReplace] = useState('');
  const days = s.lastBackupAt ? Math.floor((Date.now() - s.lastBackupAt) / 86_400_000) : null;

  const doExport = async (share: boolean) => {
    setBusy(true);
    try {
      const data = await exportBackup();
      const text = JSON.stringify(data);
      const name = backupFileName();
      if (share) await shareText(name, text);
      else downloadText(name, text);
      await saveSettings({ lastBackupAt: Date.now() });
      setMsg(`Backup created (${fmtBytes(text.length)}). Keep it in Files or iCloud Drive.`);
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError')) setMsg(`Backup failed: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(false);
    }
  };
  const pick = async (f: File | undefined) => {
    setMsg(null);
    setPending(null);
    if (!f) return;
    try {
      setPending(await readBackupFile(f));
    } catch (e) {
      setMsg(e instanceof BackupValidationError ? e.message : `Could not read the file: ${e instanceof Error ? e.message : String(e)}`);
    }
  };
  const restore = async () => {
    if (!pending) return;
    setBusy(true);
    try {
      const r = await restoreBackup(pending.data, policy, async () => {
        const pre = await exportBackup();
        downloadText(backupFileName(Date.now(), 'helppo-suomi-before-restore'), JSON.stringify(pre));
      });
      _resetSettingsCache();
      setPending(null);
      setMsg(`Restored ${r.written} records. A backup of your data from before the restore was downloaded first. Reload the app to see everything.`);
    } catch (e) {
      setMsg(`Restore failed — nothing was changed: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="card stack" aria-labelledby="set-backup">
      <h2 id="set-backup" style={{ margin: 0, fontSize: 19 }}>Backup</h2>
      <p style={{ margin: 0 }}>{days === null ? 'You have not made a backup yet.' : `Last backup: ${days === 0 ? 'today' : `${days} day${days === 1 ? '' : 's'} ago`}.`}
        {(days === null || days >= 7) && <strong> Please make a backup now.</strong>}</p>
      <p className="muted" style={{ margin: 0 }}>Includes handwriting, notebooks, progress, reviews, mistakes, tests, saved explanations, bookmarks and settings. Not included: audio recordings and the online-teacher access code.</p>
      <div className="row">
        <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void doExport(false)}>Download backup</button>
        {canShareFiles() && <button type="button" className="btn" disabled={busy} onClick={() => void doExport(true)}>Share / Save to Files…</button>}
      </div>
      <h3 style={{ margin: '8px 0 0', fontSize: 17 }}>Restore</h3>
      <label>Choose a backup file<br /><input type="file" accept="application/json,.json" onChange={(e) => void pick(e.target.files?.[0])} /></label>
      {pending && (
        <div className="notice stack">
          <div>Backup from {new Date(pending.preview.exportedAt).toLocaleString()} — {pending.preview.total} records:</div>
          <ul style={{ margin: 0 }}>{Object.entries(pending.preview.counts).filter(([, n]) => n > 0).map(([k, n]) => <li key={k}>{k}: {n}</li>)}</ul>
          <fieldset style={{ border: 'none', padding: 0, margin: 0 }}>
            <legend style={{ padding: 0, fontWeight: 600 }}>How to restore</legend>
            <label className="row"><input type="radio" name="policy" checked={policy === 'merge'} onChange={() => setPolicy('merge')} /> Merge: add missing items; for items in both, keep the newer version</label>
            <label className="row"><input type="radio" name="policy" checked={policy === 'replace'} onChange={() => setPolicy('replace')} /> Replace: delete current data and use only the backup</label>
          </fieldset>
          {policy === 'replace' && <label>Type REPLACE to confirm<br /><input type="text" value={confirmReplace} onChange={(e) => setConfirmReplace(e.target.value)} autoCapitalize="characters" /></label>}
          <p className="muted" style={{ margin: 0 }}>Before restoring, the app downloads a backup of your current data automatically.</p>
          <div className="row">
            <button type="button" className="btn btn-primary" disabled={busy || (policy === 'replace' && confirmReplace !== 'REPLACE')} onClick={() => void restore()}>Restore now</button>
            <button type="button" className="btn" onClick={() => setPending(null)}>Cancel</button>
          </div>
        </div>
      )}
      {msg && <p role="status" style={{ margin: 0 }}>{msg}</p>}
    </section>
  );
}

const ALL_STORES: StoreName[] = ['inkPages', 'notebooks', 'notebookPages', 'attempts', 'reviewCards', 'mistakes', 'exams', 'explanations', 'bookmarks', 'recordings', 'kv'];

function ResetSection() {
  const [word, setWord] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const reset = async () => {
    try {
      const db = await getDB();
      const tx = db.transaction(ALL_STORES, 'readwrite');
      for (const st of ALL_STORES) await tx.objectStore(st).clear();
      await tx.done;
      _resetSettingsCache();
      setWord('');
      setMsg('All data on this iPad was deleted. Reload the app.');
    } catch (e) {
      setMsg(`Reset failed: ${e instanceof Error ? e.message : String(e)}`);
    }
  };
  return (
    <section className="card stack" aria-labelledby="set-reset">
      <h2 id="set-reset" style={{ margin: 0, fontSize: 19 }}>Delete everything</h2>
      <p style={{ margin: 0 }}>Deletes all handwriting, notebooks, progress, recordings and settings on this iPad. This cannot be undone. Make a backup first.</p>
      <label>Type DELETE to confirm<br /><input type="text" value={word} onChange={(e) => setWord(e.target.value)} autoCapitalize="characters" /></label>
      <div><button type="button" className="btn btn-danger" disabled={word !== 'DELETE'} onClick={() => void reset()}>Delete all my data</button></div>
      {msg && <p role="status" style={{ margin: 0 }}>{msg}</p>}
    </section>
  );
}

export function SettingsPage() {
  return (
    <div className="main-narrow stack">
      <h1 style={{ margin: 0 }}>Settings</h1>
      <AudioSection />
      <TutorSection />
      <StorageSection />
      <BackupSection />
      <ResetSection />
    </div>
  );
}
