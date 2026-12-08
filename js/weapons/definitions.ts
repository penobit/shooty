import type { HitZone, WeaponDefinition, WeaponKey } from './types.ts';
import { ar } from './assault/m4a1.ts';
import { mp5 } from './smg/mp5.ts';
import { pistol } from './pistols/desert-eagle.ts';
import { sniper } from './snipe/awp.ts';
import { knife } from './knife.ts';
import { FIREARM_CATALOG, FIREARM_KEYS, type FirearmCategory } from './catalog.ts';
import { sounds } from '../audio/sounds.ts';

export type {
  HitZone,
  RecoilPattern,
  WeaponDefinition,
  WeaponKey,
  WeaponPresentation,
} from './types.ts';
export type { KitDefinition, KitKey } from './kits.ts';
export { KIT_KEYS, KITS } from './kits.ts';

const baseByCategory: Record<FirearmCategory, WeaponDefinition> = {
  Pistols: pistol,
  Shotguns: ar,
  SMGs: mp5,
  Rifles: ar,
  'Sniper rifles': sniper,
  'Machine guns': ar,
};
export const WEAPONS = { pistol, ar, sniper, mp5, knife } as Record<WeaponKey, WeaponDefinition>;
for (const key of FIREARM_KEYS) {
  if (Object.hasOwn(WEAPONS, key)) continue;
  const entry = FIREARM_CATALOG[key];
  const base = baseByCategory[entry.category];
  const shotgun = entry.category === 'Shotguns';
  const scoped = entry.category === 'Sniper rifles';
  WEAPONS[key] = {
    ...base,
    name: entry.name,
    magSize: entry.magazine,
    fireRate: entry.interval,
    damage: entry.damage,
    weight: entry.weight,
    hipSpread: entry.spread,
    zoneDamage: scoped
      ? { head: 100, torso: entry.damage, arm: entry.damage * 0.55, leg: entry.damage * 0.55 }
      : undefined,
    boltAction: key === 'scout',
    pellets: shotgun ? (key === 'm3' ? 9 : 7) : undefined,
    recoilKick: shotgun ? 0.12 : base.recoilKick,
    adsSpreadMul: shotgun ? 0.75 : base.adsSpreadMul,
    adsFov: key === 'aug' || key === 'sg552' ? 34 : base.adsFov,
    scopeFov: key === 'scout' ? 16 : scoped ? 20 : undefined,
    reloadTime: key === 'm249' ? 3.9 : shotgun ? 2.9 : base.reloadTime,
    sound: shotgun ? sounds.shotgunShot : base.sound,
  };
}

/**
 * Sprint penalty based on weapon mass (kg): each kg above 1 kg adds 6% to
 * the denominator, with a 0.65 floor so even the heaviest weapon stays usable.
 */
export function getWeaponSprintMultiplier(weightKg: number): number {
  return Math.max(0.65, 1 / (1 + Math.max(0, weightKg - 1) * 0.06));
}

export function zoneDamage(weapon: WeaponDefinition, zone: HitZone): number {
  if (weapon.zoneDamage) return weapon.zoneDamage[zone];
  return weapon.damage * { head: 3, torso: 1, arm: 0.5, leg: 0.5 }[zone];
}
