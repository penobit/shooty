import { FIREARM_CATALOG, FIREARM_KEYS, type FirearmKey } from '../../weapons/catalog.ts';
import type { KitKey } from '../../weapons/kits.ts';
import { kitPrimaries, secondaryOptions, type Loadout } from '../../weapons/loadout.ts';
import { effectiveWeapon, type WeaponCustomization } from '../../weapons/customization.ts';
import { getWeaponSprintMultiplier, WEAPONS } from '../../weapons/definitions.ts';

export type StatKey =
  | 'damage'
  | 'fireRate'
  | 'accuracy'
  | 'magazine'
  | 'mobility'
  | 'control'
  | 'aimSpeed'
  | 'reloadSpeed'
  | 'zoom'
  | 'aimAccuracy';

export interface StatDefinition {
  key: StatKey;
  label: string;
}

export const STAT_DEFINITIONS: readonly StatDefinition[] = [
  { key: 'damage', label: 'DAMAGE' },
  { key: 'fireRate', label: 'FIRE RATE' },
  { key: 'accuracy', label: 'HIP ACCURACY' },
  { key: 'aimAccuracy', label: 'AIM ACCURACY' },
  { key: 'control', label: 'RECOIL CONTROL' },
  { key: 'aimSpeed', label: 'AIM SPEED' },
  { key: 'reloadSpeed', label: 'RELOAD SPEED' },
  { key: 'zoom', label: 'ZOOM' },
  { key: 'magazine', label: 'MAGAZINE' },
  { key: 'mobility', label: 'MOBILITY' },
];

/** Each stat normalized to 0..1 across every firearm in the catalog (higher is better). */
export type WeaponStats = Record<StatKey, number>;

const MIN_BAR = 0.06;

function rawStats(key: FirearmKey, build?: WeaponCustomization): WeaponStats {
  const w = effectiveWeapon(WEAPONS[key], build);
  return {
    damage: w.damage,
    fireRate: 1 / w.fireRate,
    accuracy: 1 / Math.max(w.hipSpread, 0.0001),
    aimAccuracy: 1 / Math.max(w.hipSpread * w.adsSpreadMul, 0.0001),
    control: 1 / Math.max(w.recoilPattern.pitch, 0.0001),
    aimSpeed: w.adsSpeed,
    reloadSpeed: 1 / w.reloadTime,
    zoom: 1 / (w.scoped ? (w.scopeFov ?? w.adsFov) : w.adsFov),
    magazine: w.magSize,
    mobility: getWeaponSprintMultiplier(w.weight),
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
    case 'aimAccuracy':
    case 'control':
    case 'aimSpeed':
    case 'reloadSpeed':
    case 'zoom':
      return `${Math.round((raw[stat] / rawStats(key)[stat]) * 100)}%`;
    case 'magazine':
      return String(raw.magazine);
    case 'mobility':
      return `${(raw.mobility * 100).toFixed(1)}%`;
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
