import { FIREARM_CATALOG, FIREARM_KEYS, type FirearmKey } from './catalog';
import type { FiringHand } from './types';

export type WeaponSlot = 0 | 1;
export type WeaponSlots = [FirearmKey | null, FirearmKey | null];
export type FirearmLoadout = [FirearmKey, FirearmKey];

export interface DroppedWeapon {
  id: number;
  weapon: FirearmKey;
  ammo: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export const WEAPON_INTERACT_RANGE = 2.8;
export const WEAPON_WALKOVER_RADIUS = 0.65;
export const WEAPON_WALKOVER_HEIGHT = 0.75;
export const BUY_WINDOW_MS = 25_000;

export function getDualPistolHand(ammo: number): FiringHand {
  return (FIREARM_CATALOG.elites.magazine - ammo) % 2 === 0 ? 'right' : 'left';
}

export function getWeaponSlot(weapon: FirearmKey): WeaponSlot {
  return FIREARM_CATALOG[weapon].category === 'Pistols' ? 0 : 1;
}

const sidearms = FIREARM_KEYS.filter((key) => getWeaponSlot(key) === 0);
const primaries = FIREARM_KEYS.filter((key) => getWeaponSlot(key) === 1);

export function randomFirearmLoadout(random: () => number): FirearmLoadout {
  return [
    sidearms[Math.floor(random() * sidearms.length)]!,
    primaries[Math.floor(random() * primaries.length)]!,
  ];
}
