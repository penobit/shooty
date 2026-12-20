import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { flushStore, initStore, resetStoreForTests, setSetting } from '../storage/store.ts';
import {
  DEFAULT_EXECUTION_TYPE,
  EXECUTION_SETTING_KEY,
  EXECUTION_TYPES,
  getExecutionType,
  setExecutionType,
} from './execution.ts';

describe('execution preference', () => {
  afterEach(async () => {
    await resetStoreForTests();
    vi.unstubAllGlobals();
  });

  it('defaults safely and ignores invalid values', async () => {
    await initStore();
    expect(getExecutionType()).toBe(DEFAULT_EXECUTION_TYPE);
    setSetting(EXECUTION_SETTING_KEY, 'invalid');
    expect(getExecutionType()).toBe(DEFAULT_EXECUTION_TYPE);
    setExecutionType('knife');
    setExecutionType('invalid');
    expect(getExecutionType()).toBe('knife');
  });

  it('persists each selection across store reloads', async () => {
    vi.stubGlobal('indexedDB', new IDBFactory());
    vi.stubGlobal('IDBKeyRange', IDBKeyRange);
    await initStore();
    for (const type of EXECUTION_TYPES) {
      setExecutionType(type);
      await flushStore();
      await resetStoreForTests();
      await initStore();
      expect(getExecutionType()).toBe(type);
    }
  });
});
