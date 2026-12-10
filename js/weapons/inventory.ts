import { FIREARM_CATALOG, type FirearmKey } from './catalog.ts';
import type { FiringHand } from './types.ts';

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
// Every multiplayer respawn reopens a shorter buy window for the new life.
export const RESPAWN_BUY_WINDOW_MS = 10_000;

export function getDualPistolHand(ammo: number): FiringHand {
  return (FIREARM_CATALOG.elites.magazine - ammo) % 2 === 0 ? 'right' : 'left';
}

export function getWeaponSlot(weapon: FirearmKey): WeaponSlot {
  return FIREARM_CATALOG[weapon].category === 'Pistols' ? 0 : 1;
}
