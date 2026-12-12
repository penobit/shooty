import { describe, expect, it, vi } from 'vitest';
vi.mock('../audio/sounds.ts', () => ({ sounds: new Proxy({}, { get: () => () => undefined }) }));
vi.mock('../audio/audio.ts', () => ({ playNoise: () => undefined }));
import { FIREARM_CATALOG, FIREARM_KEYS } from './catalog.ts';
import { WEAPONS } from './definitions.ts';
import { KIT_KEYS, KITS } from './kits.ts';
import {
  DEFAULT_LOADOUT,
  defaultLoadoutForKit,
  isValidLoadout,
  kitPrimaries,
  loadoutWeapons,
  normalizeLoadout,
  sameLoadout,
  secondaryOptions,
  withKit,
} from './loadout.ts';

const categories = (keys: string[]): Set<string> =>
  new Set(keys.map((key) => FIREARM_CATALOG[key as keyof typeof FIREARM_CATALOG].category));

describe('loadout options', () => {
  it('maps each kit to its primary categories with the stock primary first', () => {
    expect(categories(kitPrimaries('assault'))).toEqual(new Set(['Rifles']));
    expect(categories(kitPrimaries('recon'))).toEqual(new Set(['Sniper rifles']));
    expect(categories(kitPrimaries('engineer'))).toEqual(new Set(['SMGs', 'Shotguns']));
    expect(categories(kitPrimaries('medic'))).toEqual(new Set(['Machine guns']));
    for (const kit of KIT_KEYS) {
      const primaries = kitPrimaries(kit);
      expect(primaries[0]).toBe(KITS[kit].weapons[1]);
      expect(new Set(primaries).size).toBe(primaries.length);
      const expected = FIREARM_KEYS.filter((key) =>
        KITS[kit].primaryCategories.includes(FIREARM_CATALOG[key].category),
      );
      expect([...primaries].sort()).toEqual([...expected].sort());
    }
    expect(kitPrimaries('assault')).toEqual(
      expect.arrayContaining(['ar', 'ak47', 'famas', 'galil', 'sg552', 'aug']),
    );
    expect(kitPrimaries('engineer')).toEqual(expect.arrayContaining(['mp5', 'm3', 'xm1014']));
  });

  it('offers every pistol as a secondary', () => {
    const pistols = FIREARM_KEYS.filter((key) => FIREARM_CATALOG[key].category === 'Pistols');
    expect(secondaryOptions()).toEqual(pistols);
    expect(secondaryOptions()).toContain('pistol');
  });

  it('only offers weapons that exist in-game', () => {
    for (const kit of KIT_KEYS) {
      for (const key of [...kitPrimaries(kit), ...secondaryOptions()]) {
        expect(WEAPONS[key]).toBeDefined();
        expect(WEAPONS[key].magSize).toBeGreaterThan(0);
      }
    }
  });

  it('returns copies so callers cannot mutate the option lists', () => {
    kitPrimaries('assault').length = 0;
    secondaryOptions().push('ar');
    expect(kitPrimaries('assault').length).toBeGreaterThan(0);
    expect(secondaryOptions()).not.toContain('ar');
  });
});

describe('loadout validation', () => {
  it('accepts the default and every kit default', () => {
    expect(isValidLoadout(DEFAULT_LOADOUT)).toBe(true);
    for (const kit of KIT_KEYS) expect(isValidLoadout(defaultLoadoutForKit(kit))).toBe(true);
    expect(defaultLoadoutForKit('medic')).toEqual({
      kit: 'medic',
      primary: 'm249',
      secondary: 'pistol',
    });
  });

  it('rejects wrong kits, cross-kit primaries and non-pistol secondaries', () => {
    expect(isValidLoadout(null)).toBe(false);
    expect(isValidLoadout('assault')).toBe(false);
    expect(isValidLoadout({ kit: 'pilot', primary: 'ar', secondary: 'pistol' })).toBe(false);
    expect(isValidLoadout({ kit: 'assault', primary: 'sniper', secondary: 'pistol' })).toBe(false);
    expect(isValidLoadout({ kit: 'assault', primary: 'ar', secondary: 'ak47' })).toBe(false);
    expect(isValidLoadout({ kit: 'assault', primary: 'ar', secondary: 'nope' })).toBe(false);
    expect(isValidLoadout({ kit: 'assault', primary: 'toString', secondary: 'pistol' })).toBe(
      false,
    );
    expect(isValidLoadout({ kit: 'engineer', primary: 'm3', secondary: 'glock' })).toBe(true);
  });
});

describe('loadout helpers', () => {
  it('normalizes partial or stale loadouts', () => {
    expect(normalizeLoadout(undefined)).toEqual(DEFAULT_LOADOUT);
    expect(normalizeLoadout({ kit: 'recon' })).toEqual(defaultLoadoutForKit('recon'));
    expect(normalizeLoadout({ kit: 'recon', primary: 'ar', secondary: 'usp' })).toEqual({
      kit: 'recon',
      primary: 'sniper',
      secondary: 'usp',
    });
    expect(normalizeLoadout({ kit: 'bogus', primary: 'ak47', secondary: 'm249' })).toEqual({
      kit: 'assault',
      primary: 'ak47',
      secondary: 'pistol',
    });
    const valid = { kit: 'engineer', primary: 'p90', secondary: 'elites' } as const;
    expect(normalizeLoadout(valid)).toEqual(valid);
  });

  it('switches kits, keeping the secondary and a still-allowed primary', () => {
    const current = { kit: 'assault', primary: 'ak47', secondary: 'usp' } as const;
    expect(withKit(current, 'medic')).toEqual({ kit: 'medic', primary: 'm249', secondary: 'usp' });
    expect(withKit(current, 'assault')).toEqual(current);
  });

  it('compares loadouts and maps them to inventory slots', () => {
    const a = { kit: 'engineer', primary: 'xm1014', secondary: 'glock' } as const;
    expect(sameLoadout(a, { ...a })).toBe(true);
    expect(sameLoadout(a, { ...a, primary: 'mp5' })).toBe(false);
    expect(loadoutWeapons(a)).toEqual(['glock', 'xm1014']);
  });
});
