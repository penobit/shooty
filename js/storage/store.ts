// Persistent player data in IndexedDB via Dexie.
// initStore() is awaited once at boot (js/main.ts) before any menu renders; afterwards all
// getters are synchronous (served from an in-memory cache) and setters update the cache
// immediately and persist asynchronously. Every setter notifies onStoreChange listeners.
// When IndexedDB is unavailable (private mode, tests) the store works in memory only.
import Dexie, { type Table } from 'dexie';
import {
  DEFAULT_GAME_MODE,
  isCameraMode,
  isGameMode,
  type CameraMode,
  type GameMode,
  type NetMode,
} from '../net/protocol.ts';
import { DEFAULT_MAP, isMapKey, type MapKey } from '../maps/definitions.ts';
import {
  DEFAULT_LOADOUT,
  isValidLoadout,
  kitPrimaries,
  normalizeLoadout,
  type Loadout,
} from '../weapons/loadout.ts';
import { KITS, type KitKey } from '../weapons/kits.ts';
import { DEFAULT_SKIN, isSkinKey, type SkinKey } from '../skins/definitions.ts';
import { migrateLegacyCamos } from './legacy-camos.ts';

export interface PlayerProfile {
  name: string; // 1..16 chars
  emblem: string; // emblem id chosen on the player card
  skin: SkinKey;
}

export interface MatchPrefs {
  netMode: NetMode;
  gameMode: GameMode;
  camera: CameraMode;
  map: MapKey;
}

export type StoreSection = 'profile' | 'loadout' | 'prefs' | 'settings';

export const DB_NAME = 'shooty';
export const NAME_MAX_LENGTH = 16;
export const DEFAULT_EMBLEM = 'skull';

/** localStorage keys written by older builds; read once by the migration. */
export const LEGACY_KEYS = {
  name: 'fps.mpName',
  kit: 'fps.kit',
  camera: 'fps.mpCamera',
  gameMode: 'fps.mpGameMode',
  map: 'fps.map',
  quality: 'fps.quality',
  showFps: 'fps.showFps',
} as const;

type SectionKey = 'profile' | 'loadout' | 'prefs' | 'meta';

interface SectionRow {
  id: SectionKey;
  value: unknown;
}

interface SettingRow {
  key: string;
  value: unknown;
}

class ShootyDb extends Dexie {
  sections!: Table<SectionRow, SectionKey>;
  settings!: Table<SettingRow, string>;

  constructor(indexedDB: IDBFactory, keyRange: typeof IDBKeyRange | undefined) {
    super(DB_NAME, keyRange ? { indexedDB, IDBKeyRange: keyRange } : { indexedDB });
    this.version(1).stores({ sections: 'id', settings: 'key' });
  }
}

// ---------------------------------------------------------------------------------------
// VALIDATION
// ---------------------------------------------------------------------------------------

export function isValidName(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.trim() === value &&
    value.length >= 1 &&
    value.length <= NAME_MAX_LENGTH
  );
}

function isNetMode(value: unknown): value is NetMode {
  return value === 'internet' || value === 'lan';
}

function isValidEmblem(value: unknown): value is string {
  return typeof value === 'string' && value.length >= 1 && value.length <= 32;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/** Normalizes a user-entered name; returns null when nothing usable is left. */
export function sanitizeName(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim().slice(0, NAME_MAX_LENGTH).trim();
  return isValidName(trimmed) ? trimmed : null;
}

function randomName(): string {
  return `Player${String(Math.floor(Math.random() * 1000)).padStart(3, '0')}`;
}

function defaultProfile(): PlayerProfile {
  return { name: randomName(), emblem: DEFAULT_EMBLEM, skin: DEFAULT_SKIN };
}

function defaultPrefs(): MatchPrefs {
  return { netMode: 'internet', gameMode: DEFAULT_GAME_MODE, camera: 'free', map: DEFAULT_MAP };
}

function parseProfile(raw: unknown, base: PlayerProfile): PlayerProfile {
  if (!isRecord(raw)) return base;
  return {
    name: isValidName(raw.name) ? raw.name : base.name,
    emblem: isValidEmblem(raw.emblem) ? raw.emblem : base.emblem,
    skin: isSkinKey(raw.skin) ? raw.skin : DEFAULT_SKIN,
  };
}

function parsePrefs(raw: unknown, base: MatchPrefs): MatchPrefs {
  if (!isRecord(raw)) return base;
  return {
    netMode: isNetMode(raw.netMode) ? raw.netMode : base.netMode,
    gameMode: isGameMode(raw.gameMode) ? raw.gameMode : base.gameMode,
    camera: isCameraMode(raw.camera) ? raw.camera : base.camera,
    map: isMapKey(raw.map) ? raw.map : base.map,
  };
}

function parseLoadout(raw: unknown): Loadout | null {
  const migrated = migrateLegacyCamos(raw);
  return isValidLoadout(migrated) ? normalizeLoadout(migrated) : null;
}

// ---------------------------------------------------------------------------------------
// STATE
// ---------------------------------------------------------------------------------------

let profile: PlayerProfile = defaultProfile();
let loadout: Loadout = { ...DEFAULT_LOADOUT };
let prefs: MatchPrefs = defaultPrefs();
let settings = new Map<string, unknown>();
const listeners = new Set<(section: StoreSection) => void>();
let db: ShootyDb | null = null;
let initPromise: Promise<void> | null = null;
let pending: Promise<void> = Promise.resolve();

function resolveFactory(): IDBFactory | null {
  try {
    const factory: unknown = globalThis.indexedDB;
    return isRecord(factory) ? (factory as unknown as IDBFactory) : null;
  } catch {
    return null;
  }
}

function readLegacy(key: string): string | null {
  try {
    return globalThis.localStorage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

interface Snapshot {
  profile: boolean;
  loadout: boolean;
  prefs: boolean;
}

/**
 * Fills cache fields that the DB did not provide from legacy localStorage keys.
 * Returns which sections changed so they can be written back.
 */
function migrateLegacy(found: Snapshot, foundSettings: ReadonlySet<string>): Snapshot {
  const changed: Snapshot = { profile: false, loadout: false, prefs: false };

  if (!found.profile) {
    const name = sanitizeName(readLegacy(LEGACY_KEYS.name));
    if (name) profile = { ...profile, name };
    changed.profile = true; // persist the generated/migrated name so it stays stable
  }

  if (!found.loadout) {
    const kit = readLegacy(LEGACY_KEYS.kit);
    if (kit !== null && Object.prototype.hasOwnProperty.call(KITS, kit)) {
      const k = kit as KitKey;
      const candidate: Loadout = {
        kit: k,
        primary: kitPrimaries(k)[0] ?? DEFAULT_LOADOUT.primary,
        secondary: DEFAULT_LOADOUT.secondary,
      };
      if (isValidLoadout(candidate)) {
        loadout = candidate;
        changed.loadout = true;
      }
    }
  }

  if (!found.prefs) {
    const next: MatchPrefs = { ...prefs };
    const camera = readLegacy(LEGACY_KEYS.camera);
    if (isCameraMode(camera)) next.camera = camera;
    const mode = readLegacy(LEGACY_KEYS.gameMode);
    if (isGameMode(mode)) next.gameMode = mode;
    const map = readLegacy(LEGACY_KEYS.map);
    if (isMapKey(map)) next.map = map;
    prefs = next;
    changed.prefs = true;
  }

  if (!foundSettings.has(LEGACY_KEYS.quality)) {
    const quality = readLegacy(LEGACY_KEYS.quality);
    if (quality === 'low' || quality === 'medium' || quality === 'high' || quality === 'ultra') {
      settings.set(LEGACY_KEYS.quality, quality);
    }
  }
  if (!foundSettings.has(LEGACY_KEYS.showFps)) {
    const showFps = readLegacy(LEGACY_KEYS.showFps);
    if (showFps !== null) settings.set(LEGACY_KEYS.showFps, showFps === '1');
  }

  return changed;
}

async function openAndLoad(): Promise<void> {
  const factory = resolveFactory();
  if (!factory) {
    migrateLegacy({ profile: false, loadout: false, prefs: false }, new Set());
    return;
  }

  let opened: ShootyDb | null = null;
  try {
    const keyRange: unknown = (globalThis as { IDBKeyRange?: unknown }).IDBKeyRange;
    opened = new ShootyDb(
      factory,
      typeof keyRange === 'function' ? (keyRange as typeof IDBKeyRange) : undefined,
    );
    await opened.open();

    const rows = await opened.sections.toArray();
    const settingRows = await opened.settings.toArray();
    const byId = new Map<SectionKey, unknown>(rows.map((r) => [r.id, r.value]));

    const found: Snapshot = { profile: false, loadout: false, prefs: false };
    let profileIntact = false;
    if (byId.has('profile')) {
      const raw = byId.get('profile');
      profile = parseProfile(raw, profile);
      profileIntact = isRecord(raw) && isValidName(raw.name);
      found.profile = true;
    }
    const storedLoadout = parseLoadout(byId.get('loadout'));
    if (storedLoadout) {
      loadout = storedLoadout;
      found.loadout = true;
    }
    if (byId.has('prefs')) {
      prefs = parsePrefs(byId.get('prefs'), prefs);
      found.prefs = true;
    }
    const foundSettings = new Set<string>();
    for (const row of settingRows) {
      if (typeof row.key !== 'string') continue;
      settings.set(row.key, row.value);
      foundSettings.add(row.key);
    }

    const meta = byId.get('meta');
    const migrated = isRecord(meta) && meta.legacyMigrated === true;
    if (!migrated) {
      const changed = migrateLegacy(found, foundSettings);
      await opened.transaction('rw', opened.sections, opened.settings, async () => {
        if (changed.profile) await opened?.sections.put({ id: 'profile', value: { ...profile } });
        if (changed.loadout) await opened?.sections.put({ id: 'loadout', value: { ...loadout } });
        if (changed.prefs) await opened?.sections.put({ id: 'prefs', value: { ...prefs } });
        for (const key of [LEGACY_KEYS.quality, LEGACY_KEYS.showFps]) {
          if (!foundSettings.has(key) && settings.has(key)) {
            await opened?.settings.put({ key, value: settings.get(key) });
          }
        }
        await opened?.sections.put({ id: 'meta', value: { legacyMigrated: true } });
      });
    } else if (!profileIntact) {
      // A missing or corrupt profile row: persist the freshly generated name.
      await opened.sections.put({ id: 'profile', value: { ...profile } });
    }
    db = opened;
  } catch (err) {
    console.warn('[store] IndexedDB unavailable, using in-memory storage', err);
    opened?.close();
    db = null;
  }
}

/** Opens the database, fills the cache and migrates legacy localStorage data once. */
export function initStore(): Promise<void> {
  initPromise ??= openAndLoad();
  return initPromise;
}

/** Resolves once every queued write has been attempted. */
export function flushStore(): Promise<void> {
  return pending;
}

/** Test helper: closes the DB and resets the cache to defaults so initStore() runs again. */
export async function resetStoreForTests(): Promise<void> {
  await pending;
  if (initPromise) await initPromise;
  db?.close();
  db = null;
  initPromise = null;
  pending = Promise.resolve();
  profile = defaultProfile();
  loadout = { ...DEFAULT_LOADOUT };
  prefs = defaultPrefs();
  settings = new Map();
  listeners.clear();
}

function persist(write: (d: ShootyDb) => Promise<unknown>): void {
  const target = db;
  if (!target) return;
  pending = pending
    .then(() => write(target))
    .then(
      () => undefined,
      (err: unknown) => {
        console.warn('[store] failed to persist', err);
      },
    );
}

function putSection(id: SectionKey, value: unknown): void {
  persist((d) => d.sections.put({ id, value }));
}

// ---------------------------------------------------------------------------------------
// API
// ---------------------------------------------------------------------------------------

export function getProfile(): Readonly<PlayerProfile> {
  return profile;
}
/** Invalid fields (empty/too long name, bad emblem) are ignored; names are trimmed. */
export function updateProfile(patch: Partial<PlayerProfile>): void {
  const next = { ...profile };
  if (patch.name !== undefined) {
    const name = sanitizeName(patch.name);
    if (name) next.name = name;
  }
  if (patch.emblem !== undefined && isValidEmblem(patch.emblem)) next.emblem = patch.emblem;
  if (isSkinKey(patch.skin)) next.skin = patch.skin;
  profile = next;
  putSection('profile', { ...profile });
  emit('profile');
}
export function getLoadout(): Readonly<Loadout> {
  return loadout;
}
/** Invalid loadouts are rejected (cache unchanged, no notification). */
export function setLoadout(next: Loadout): void {
  const parsed = parseLoadout(next);
  if (!parsed) {
    console.warn('[store] rejected invalid loadout', next);
    return;
  }
  loadout = parsed;
  putSection('loadout', { ...loadout });
  emit('loadout');
}
export function getPrefs(): Readonly<MatchPrefs> {
  return prefs;
}
/** Invalid fields are ignored. */
export function updatePrefs(patch: Partial<MatchPrefs>): void {
  prefs = parsePrefs({ ...prefs, ...patch }, prefs);
  putSection('prefs', { ...prefs });
  emit('prefs');
}
/** Free-form settings (graphics quality, sensitivity, ...). `guard` narrows the stored value. */
export function getSetting<T>(key: string, guard: (v: unknown) => v is T, fallback: T): T {
  const v = settings.get(key);
  return guard(v) ? v : fallback;
}
/** `value` must be structured-cloneable (plain data). */
export function setSetting(key: string, value: unknown): void {
  settings.set(key, value);
  persist((d) => d.settings.put({ key, value }));
  emit('settings');
}
export function onStoreChange(fn: (section: StoreSection) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
function emit(section: StoreSection): void {
  for (const fn of listeners) {
    try {
      fn(section);
    } catch (err) {
      console.warn('[store] listener failed', err);
    }
  }
}
