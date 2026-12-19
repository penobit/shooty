import { FIREARM_CATALOG, FIREARM_KEYS, type FirearmKey } from '../../weapons/catalog.ts';
import type { KitKey } from '../../weapons/kits.ts';
import { kitPrimaries, secondaryOptions, type Loadout } from '../../weapons/loadout.ts';
import type { WeaponCustomization } from '../../weapons/customization.ts';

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

function rawStats(key: FirearmKey, build?: WeaponCustomization): WeaponStats {
  const w = FIREARM_CATALOG[key];
  if (build) {
    const damage = build.barrel === 'long' ? 1.1 : build.barrel === 'short' ? 0.9 : 1;
    const spread = build.grip === 'angled' ? 0.8 : build.grip === 'vertical' ? 1.05 : 1;
    const weight = build.stock === 'heavy' ? 1.12 : build.stock === 'light' ? 0.9 : 1;
    return {
      damage: w.damage * damage,
      fireRate: 1 / w.interval,
      accuracy: 1 / Math.max(w.spread * spread, 0.0001),
      magazine: build.magazine === 'extended' ? Math.ceil(w.magazine * 1.5) : w.magazine,
      mobility: 1 / Math.max(w.weight * weight, 0.0001),
    };
  }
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

export function weaponStats(key: FirearmKey, build?: WeaponCustomization): WeaponStats {
  ranges ??= computeRanges();
  const raw = rawStats(key, build);
  const out = {} as WeaponStats;
  for (const { key: stat } of STAT_DEFINITIONS) {
    const [min, max] = ranges[stat];
    const t = max > min ? (raw[stat] - min) / (max - min) : 1;
    out[stat] = MIN_BAR + (1 - MIN_BAR) * Math.min(1, Math.max(0, t));
  }
  return out;
}

/** Human readable value shown next to a stat bar. */
export function statValueLabel(
  key: FirearmKey,
  stat: StatKey,
  build?: WeaponCustomization,
): string {
  const w = FIREARM_CATALOG[key];
  const raw = rawStats(key, build);
  switch (stat) {
    case 'damage':
      return String(Math.round(raw.damage * 10) / 10);
    case 'fireRate':
      return `${Math.round(60 / w.interval)} RPM`;
    case 'accuracy':
      return `${Math.round(weaponStats(key, build).accuracy * 100)}`;
    case 'magazine':
      return String(raw.magazine);
    case 'mobility':
      return `${Math.round(weaponStats(key, build).mobility * 100)}`;
  }
}

/** Switch class, keeping the primary/secondary when still allowed, otherwise the first allowed one. */
export function loadoutWithKit(current: Readonly<Loadout>, kit: KitKey): Loadout {
  const primaries = kitPrimaries(kit);
  const secondaries = secondaryOptions();
  const next: Loadout = {
    ...current,
    kit,
    primary: primaries.includes(current.primary)
      ? current.primary
      : (primaries[0] ?? current.primary),
    secondary: secondaries.includes(current.secondary)
      ? current.secondary
      : (secondaries[0] ?? current.secondary),
  };
  if (next.primary !== current.primary && next.customization) {
    next.customization = { ...next.customization };
    delete next.customization.primary;
  }
  return next;
}
