import { beforeEach, describe, expect, it, vi } from 'vitest';
import { freshDB } from './dbReset';
import { getAll, kvSet, putRecord, inkRepository } from '@/storage/db';
import { BackupValidationError, exportBackup, parseBackup, restoreBackup, MAX_BACKUP_BYTES } from '@/storage/backup';
import { setAccessToken, TOKEN_KEY } from '@/storage/settings';
import type { InkPage } from '@/contracts/ink';
import type { Attempt } from '@/contracts/learning';

beforeEach(() => freshDB());

const page: InkPage = {
  id: 'lesson:k0-l1-p1', documentId: 'k0-l1', templateVersion: 1, contentRevision: 1, width: 768, height: 1400, revision: 3,
  strokes: [{ id: 's1', tool: 'pen', color: '#112233', width: 2, opacity: 1, createdAt: 1, points: [{ x: 1, y: 2, t: 0, pressure: 0.5 }, { x: 3, y: 4, t: 8 }] }],
  updatedAt: 100, schemaVersion: 1,
};
const attempt: Attempt = { id: 'a1', exerciseId: 'ex', lessonId: 'l', at: 5, answer: 'olen', result: 'correct', grading: 'objective', hintsUsed: 0, mode: 'practice' };

async function seed() {
  await inkRepository.savePage(page);
  await putRecord('attempts', attempt);
  await kvSet('settings', { onlineTutorEnabled: false });
  await setAccessToken('secret-token');
}

describe('backup', () => {
  it('round trip: export → wipe → import restores equal records; token never exported', async () => {
    await seed();
    const file = await exportBackup(123);
    const text = JSON.stringify(file);
    expect(text).not.toContain('secret-token');
    expect(file).toMatchObject({ app: 'helppo-suomi', backupVersion: 1, exportedAt: 123 });

    freshDB();
    const { data, preview } = parseBackup(text);
    expect(preview.counts.inkPages).toBe(1);
    expect(preview.counts.attempts).toBe(1);
    const before = vi.fn(async () => undefined);
    await restoreBackup(data, 'replace', before);
    expect(before).toHaveBeenCalledOnce();
    expect(await getAll('inkPages')).toEqual([page]);
    expect(await getAll('attempts')).toEqual([attempt]);
    expect((await getAll('kv')).map((k) => k.key)).toEqual(['settings']);
  });

  it('rejects invalid files and keeps data unchanged', async () => {
    await seed();
    expect(() => parseBackup('not json')).toThrow(BackupValidationError);
    expect(() => parseBackup(JSON.stringify({ app: 'other', backupVersion: 1 }))).toThrow(BackupValidationError);
    const bad = { app: 'helppo-suomi', backupVersion: 1, dbVersion: 1, exportedAt: 1, stores: { inkPages: [{ ...page, strokes: [{ ...page.strokes[0], color: 'javascript:alert(1)' }] }] } };
    expect(() => parseBackup(JSON.stringify(bad))).toThrow(BackupValidationError);
    expect(() => parseBackup(JSON.stringify({ ...bad, dbVersion: 999 }))).toThrow(BackupValidationError);
    expect(() => parseBackup('x'.repeat(MAX_BACKUP_BYTES + 1))).toThrow(/too large/);
    expect(await getAll('inkPages')).toHaveLength(1);
  });

  it('strips unknown fields and ignores an imported access token', async () => {
    const f = { app: 'helppo-suomi', backupVersion: 1, dbVersion: 1, exportedAt: 1, stores: {
      attempts: [{ ...attempt, evil: '<script>' }], kv: [{ key: TOKEN_KEY, value: 'stolen', updatedAt: 1 }],
    } };
    const { data } = parseBackup(JSON.stringify(f));
    expect('evil' in data.stores.attempts[0]).toBe(false);
    expect(data.stores.kv).toHaveLength(0);
  });

  it('merge keeps the newer ink revision and adds missing records', async () => {
    await seed();
    const file = await exportBackup();
    await inkRepository.savePage({ ...page, revision: 4, strokes: [] }); // local is newer
    const older = parseBackup(JSON.stringify(file)).data;
    older.stores.attempts.push({ ...attempt, id: 'a2' });
    await restoreBackup(older, 'merge', async () => undefined);
    expect((await getAll('inkPages'))[0].revision).toBe(4);
    expect((await getAll('attempts')).map((a) => a.id).sort()).toEqual(['a1', 'a2']);
  });

  it('aborts the restore if the pre-restore backup fails', async () => {
    await seed();
    const { data } = parseBackup(JSON.stringify(await exportBackup()));
    await expect(restoreBackup(data, 'replace', async () => { throw new Error('download failed'); })).rejects.toThrow('download failed');
    expect(await getAll('attempts')).toHaveLength(1);
  });
});
