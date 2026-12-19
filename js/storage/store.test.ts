import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import Dexie from 'dexie';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_MAP } from '../maps/definitions.ts';
import { DEFAULT_LOADOUT } from '../weapons/loadout.ts';
import { DEFAULT_CUSTOMIZATION } from '../weapons/customization.ts';
import {
  DB_NAME,
  flushStore,
  getLoadout,
  getPrefs,
  getProfile,
  getSetting,
  initStore,
  onStoreChange,
  resetStoreForTests,
  setLoadout,
  setSetting,
  updatePrefs,
  updateProfile,
  type StoreSection,
} from './store.ts';

const isString = (v: unknown): v is string => typeof v === 'string';
const isBool = (v: unknown): v is boolean => typeof v === 'boolean';

function fakeLocalStorage(entries: Record<string, string>): Storage {
  const data = new Map(Object.entries(entries));
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (k: string) => data.get(k) ?? null,
    key: (i: number) => [...data.keys()][i] ?? null,
    removeItem: (k: string) => void data.delete(k),
    setItem: (k: string, v: string) => void data.set(k, v),
  };
}

/** Re-opens the store against the same fake IndexedDB (simulates a page reload). */
async function reload(): Promise<void> {
  await flushStore();
  await resetStoreForTests();
  await initStore();
}

async function writeRaw(rows: { id: string; value: unknown }[]): Promise<void> {
  const raw = new Dexie(DB_NAME, { indexedDB, IDBKeyRange });
  raw.version(1).stores({ sections: 'id', settings: 'key' });
  await raw.open();
  await raw.table('sections').bulkPut(rows);
  raw.close();
}

describe('store with IndexedDB', () => {
  beforeEach(() => {
    vi.stubGlobal('indexedDB', new IDBFactory());
    vi.stubGlobal('IDBKeyRange', IDBKeyRange);
  });
  it('persists weapon customization across reloads', async () => {
    await initStore();
    const customization = {
      ...DEFAULT_CUSTOMIZATION,
      camo: 'glacier',
      magazine: 'extended',
    } as const;
    setLoadout({ ...DEFAULT_LOADOUT, customization: { primary: customization } });
    await reload();
    expect(getLoadout().customization?.primary).toEqual(customization);
  });
  afterEach(async () => {
    await resetStoreForTests();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('provides defaults on first run', async () => {
    await initStore();
    expect(getProfile().name).toMatch(/^Player\d{3}$/);
    expect(getProfile().emblem).toBe('skull');
    expect(getLoadout()).toEqual(DEFAULT_LOADOUT);
    expect(getPrefs()).toEqual({
      netMode: 'internet',
      gameMode: 'tdm',
      camera: 'free',
      map: DEFAULT_MAP,
    });
    expect(getSetting('fps.quality', isString, 'medium')).toBe('medium');
  });

  it('keeps the generated default name across reloads', async () => {
    await initStore();
    const name = getProfile().name;
    await reload();
    expect(getProfile().name).toBe(name);
  });

  it('persists every section across a re-init', async () => {
    await initStore();
    updateProfile({ name: '  Ghost  ', emblem: 'wolf', skin: 'batman' });
    setLoadout({ kit: 'recon', primary: 'sniper', secondary: 'pistol' });
    updatePrefs({ netMode: 'lan', gameMode: 'bomb', camera: 'fpp', map: 'bunker' });
    setSetting('sensitivity', 1.5);
    await reload();
    expect(getProfile()).toEqual({ name: 'Ghost', emblem: 'wolf', skin: 'batman' });
    expect(getLoadout()).toEqual({ kit: 'recon', primary: 'sniper', secondary: 'pistol' });
    expect(getPrefs()).toEqual({ netMode: 'lan', gameMode: 'bomb', camera: 'fpp', map: 'bunker' });
    expect(getSetting('sensitivity', (v): v is number => typeof v === 'number', 1)).toBe(1.5);
  });

  it('migrates legacy localStorage keys once', async () => {
    vi.stubGlobal(
      'localStorage',
      fakeLocalStorage({
        'fps.mpName': 'Viper',
        'fps.kit': 'engineer',
        'fps.mpCamera': 'tpp',
        'fps.mpGameMode': 'ffa',
        'fps.map': 'jungle',
        'fps.quality': 'high',
        'fps.showFps': '1',
      }),
    );
    await initStore();
    expect(getProfile().name).toBe('Viper');
    expect(getLoadout()).toEqual({ kit: 'engineer', primary: 'mp5', secondary: 'pistol' });
    expect(getPrefs()).toMatchObject({ camera: 'tpp', gameMode: 'ffa', map: 'jungle' });
    expect(getSetting('fps.quality', isString, 'medium')).toBe('high');
    expect(getSetting('fps.showFps', isBool, false)).toBe(true);

    // Later changes win over the legacy keys, which are never read again.
    updatePrefs({ map: 'bunker' });
    await reload();
    expect(getPrefs().map).toBe('bunker');
    expect(getProfile().name).toBe('Viper');
    expect(getSetting('fps.quality', isString, 'medium')).toBe('high');
  });

  it('ignores invalid legacy values', async () => {
    vi.stubGlobal(
      'localStorage',
      fakeLocalStorage({
        'fps.mpName': '   ',
        'fps.kit': 'wizard',
        'fps.map': 'moon',
        'fps.mpCamera': 'top',
      }),
    );
    await initStore();
    expect(getProfile().name).toMatch(/^Player\d{3}$/);
    expect(getLoadout()).toEqual(DEFAULT_LOADOUT);
    expect(getPrefs().map).toBe(DEFAULT_MAP);
    expect(getPrefs().camera).toBe('free');
  });

  it('rejects invalid data stored in the database', async () => {
    await writeRaw([
      { id: 'meta', value: { legacyMigrated: true } },
      { id: 'profile', value: { name: 'x'.repeat(17), emblem: 42 } },
      { id: 'loadout', value: { kit: 'assault', primary: 'sniper', secondary: 'pistol' } },
      { id: 'prefs', value: { netMode: 'wifi', gameMode: 'ctf', camera: 'tpp', map: 'nowhere' } },
    ]);
    await initStore();
    expect(getProfile().name).toMatch(/^Player\d{3}$/);
    expect(getProfile().emblem).toBe('skull');
    expect(getLoadout()).toEqual(DEFAULT_LOADOUT);
    expect(getPrefs()).toEqual({
      netMode: 'internet',
      gameMode: 'tdm',
      camera: 'tpp',
      map: DEFAULT_MAP,
    });
  });

  it('rejects invalid updates from setters', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    await initStore();
    updateProfile({ name: 'Ace' });
    updateProfile({ name: '' });
    updateProfile({ name: '12345678901234567890' });
    expect(getProfile().name).toBe('1234567890123456');
    updateProfile({ name: '   ' });
    expect(getProfile().name).toBe('1234567890123456');
    setLoadout({ kit: 'medic', primary: 'ar', secondary: 'pistol' });
    expect(getLoadout()).toEqual(DEFAULT_LOADOUT);
  });

  it('notifies listeners per section and supports unsubscribing', async () => {
    await initStore();
    const seen: StoreSection[] = [];
    const off = onStoreChange((s) => seen.push(s));
    updateProfile({ name: 'Ace' });
    setLoadout({ kit: 'medic', primary: 'm249', secondary: 'pistol' });
    updatePrefs({ camera: 'fpp' });
    setSetting('fps.quality', 'low');
    off();
    updatePrefs({ camera: 'tpp' });
    expect(seen).toEqual(['profile', 'loadout', 'prefs', 'settings']);
  });

  it('getSetting falls back when the guard rejects the stored value', async () => {
    await initStore();
    setSetting('fps.quality', 7);
    expect(getSetting('fps.quality', isString, 'medium')).toBe('medium');
  });
});

describe('store without IndexedDB', () => {
  afterEach(async () => {
    await resetStoreForTests();
    vi.unstubAllGlobals();
  });

  it('resolves initStore and works in memory', async () => {
    vi.stubGlobal('indexedDB', undefined);
    await expect(initStore()).resolves.toBeUndefined();
    updatePrefs({ map: 'foundry' });
    setLoadout({ kit: 'recon', primary: 'sniper', secondary: 'pistol' });
    await flushStore();
    expect(getPrefs().map).toBe('foundry');
    expect(getLoadout().kit).toBe('recon');
  });

  it('still reads legacy localStorage values in memory', async () => {
    vi.stubGlobal('indexedDB', undefined);
    vi.stubGlobal('localStorage', fakeLocalStorage({ 'fps.mpName': 'Solo' }));
    await initStore();
    expect(getProfile().name).toBe('Solo');
  });

  it('falls back to memory when opening the database fails', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const broken = {
      open: () => {
        throw new Error('blocked');
      },
    };
    vi.stubGlobal('indexedDB', broken);
    await expect(initStore()).resolves.toBeUndefined();
    updateProfile({ name: 'Mem' });
    await flushStore();
    expect(getProfile().name).toBe('Mem');
  });
});
