import { afterEach, describe, expect, it } from 'vitest';
import { getPrefs, initStore, resetStoreForTests } from '../storage/store.ts';
import { DEFAULT_MAP, type MapKey } from './definitions.ts';
import { getSelectedMapKey, setSelectedMap } from './selection.ts';

describe('map selection', () => {
  afterEach(() => resetStoreForTests());

  it('defaults to the default map', async () => {
    await initStore();
    expect(getSelectedMapKey()).toBe(DEFAULT_MAP);
  });

  it('stores the selection in the match prefs', async () => {
    await initStore();
    setSelectedMap('bunker');
    expect(getPrefs().map).toBe('bunker');
    expect(getSelectedMapKey()).toBe('bunker');
  });

  it('ignores invalid keys', async () => {
    await initStore();
    setSelectedMap('nowhere' as MapKey);
    expect(getSelectedMapKey()).toBe(DEFAULT_MAP);
  });
});
