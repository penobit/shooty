import { FIREARM_CATALOG, FIREARM_KEYS, type FirearmKey } from '../../weapons/catalog.ts';
import type { KitKey } from '../../weapons/kits.ts';
import { kitPrimaries, secondaryOptions, type Loadout } from '../../weapons/loadout.ts';

export type StatKey = 'damage' | 'fireRate' | 'accuracy' | 'magazine' | 'mobility';

export interface StatDefinition {
  key: StatKey;
  label: string;
}

export const STAT_DEFINITIONS: readonly StatDefinition[] = [
  { key: 'damage', label: 'DAMAGE' },
  { key: 'fireRate', label: 'FIRE RATE' },
  { key: 'accuracy', label: 'ACCURACY' },
  { key: 'magazine', label: 'MAGAZINE' },
  { key: 'mobility', label: 'MOBILITY' },
];

/** Each stat normalized to 0..1 across every firearm in the catalog (higher is better). */
export type WeaponStats = Record<StatKey, number>;

const MIN_BAR = 0.06;

function rawStats(key: FirearmKey): WeaponStats {
  const w = FIREARM_CATALOG[key];
  return {
    damage: w.damage,
    fireRate: 1 / w.interval,
    accuracy: 1 / Math.max(w.spread, 0.0001),
    magazine: w.magazine,
    mobility: 1 / Math.max(w.weight, 0.0001),
  };
}

function computeRanges(): Record<StatKey, [number, number]> {
  const ranges = {} as Record<StatKey, [number, number]>;
  for (const { key } of STAT_DEFINITIONS) ranges[key] = [Infinity, -Infinity];
  for (const weapon of FIREARM_KEYS) {
    const raw = rawStats(weapon);
    for (const { key } of STAT_DEFINITIONS) {
      const range = ranges[key];
      range[0] = Math.min(range[0], raw[key]);
      range[1] = Math.max(range[1], raw[key]);
    }
  }
  return ranges;
}

let ranges: Record<StatKey, [number, number]> | null = null;

export function weaponStats(key: FirearmKey): WeaponStats {
  ranges ??= computeRanges();
  const raw = rawStats(key);
  const out = {} as WeaponStats;
  for (const { key: stat } of STAT_DEFINITIONS) {
    const [min, max] = ranges[stat];
    const t = max > min ? (raw[stat] - min) / (max - min) : 1;
    out[stat] = MIN_BAR + (1 - MIN_BAR) * Math.min(1, Math.max(0, t));
  }
  return out;
}

/** Human readable value shown next to a stat bar. */
export function statValueLabel(key: FirearmKey, stat: StatKey): string {
  const w = FIREARM_CATALOG[key];
  switch (stat) {
    case 'damage':
      return String(w.damage);
    case 'fireRate':
      return `${Math.round(60 / w.interval)} RPM`;
    case 'accuracy':
      return `${Math.round(weaponStats(key).accuracy * 100)}`;
    case 'magazine':
      return String(w.magazine);
    case 'mobility':
      return `${Math.round(weaponStats(key).mobility * 100)}`;
  }
}

/** Switch class, keeping the primary/secondary when still allowed, otherwise the first allowed one. */
export function loadoutWithKit(current: Readonly<Loadout>, kit: KitKey): Loadout {
  const primaries = kitPrimaries(kit);
  const secondaries = secondaryOptions();
  return {
    kit,
    primary: primaries.includes(current.primary)
      ? current.primary
      : (primaries[0] ?? current.primary),
    secondary: secondaries.includes(current.secondary)
      ? current.secondary
      : (secondaries[0] ?? current.secondary),
  };
}
