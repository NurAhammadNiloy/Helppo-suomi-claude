/** Test helper: give each test a fresh fake IndexedDB. */
import { IDBFactory } from 'fake-indexeddb';
import { _resetDBForTests } from '@/storage/db';
import { _resetSettingsCache } from '@/storage/settings';

export function freshDB() {
  (globalThis as { indexedDB: IDBFactory }).indexedDB = new IDBFactory();
  _resetDBForTests();
  _resetSettingsCache();
}
