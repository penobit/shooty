import { FIREARM_CATALOG, type FirearmKey } from './catalog.ts';
import type { FiringHand } from './types.ts';
import type { WeaponCustomization } from './customization.ts';

export type WeaponSlot = 0 | 1;
export type WeaponSlots = [FirearmKey | null, FirearmKey | null];
export type FirearmLoadout = [FirearmKey, FirearmKey];

export interface DroppedWeapon {
  id: number;
  weapon: FirearmKey;
  ammo: number;
  customization?: WeaponCustomization;
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export const WEAPON_INTERACT_RANGE = 2.8;
export const WEAPON_WALKOVER_RADIUS = 0.65;
export const WEAPON_WALKOVER_HEIGHT = 0.75;

export function getDualPistolHand(ammo: number): FiringHand {
  return (FIREARM_CATALOG.elites.magazine - ammo) % 2 === 0 ? 'right' : 'left';
}

export function getWeaponSlot(weapon: FirearmKey): WeaponSlot {
  return FIREARM_CATALOG[weapon].category === 'Pistols' ? 0 : 1;
}
