import { WEAPONS, KITS } from './weapons/definitions.ts';
import type { WeaponKey, KitKey } from './weapons/definitions.ts';
import type { WeaponSlots } from './weapons/inventory.ts';
import { createGrenadeCounts, type GrenadeCounts } from './weapons/grenades.ts';

export interface WeaponState {
  ammo: number;
  reserve: number;
  reloading: boolean;
  reloadTimer: number;
  reloadOnRelease: boolean;
  shootCooldown: number;
  recoil: number;
  recoilVel: number;
  switching: boolean;
  switchTimer: number;
  switchSwapped: boolean;
  boltCycleTimer: number;
  boltSoundPlayed: boolean;
  reloadBolt: boolean;
  knifeAttack: 'slash' | 'stab' | null;
}

export interface GameState {
  score: number;
  gameOver: boolean;
  kit: KitKey;
  currentWeaponKey: WeaponKey;
  weaponSlots: WeaponSlots;
  weapon: WeaponState;
  magAmmo: Record<WeaponKey, number>;
  started: boolean;
  armor: number;
  grenades: GrenadeCounts; // HE / flash / smoke left this life
  mode: 'solo' | 'mp';
  mpScores: [number, number]; // team kills (red, blue), mp only
}

export function createWeaponState(key: WeaponKey = 'pistol'): WeaponState {
  return {
    ammo: WEAPONS[key].magSize,
    reserve: key === 'knife' ? 0 : Infinity,
    reloading: false,
    reloadTimer: 0,
    reloadOnRelease: false,
    shootCooldown: 0,
    recoil: 0,
    recoilVel: 0,
    switching: false,
    switchTimer: 0,
    switchSwapped: false,
    boltCycleTimer: 0,
    boltSoundPlayed: false,
    reloadBolt: true,
    knifeAttack: null,
  };
}

// Rounds left in each weapon's mag, remembered while another weapon is equipped
export function createMagAmmo(): Record<WeaponKey, number> {
  const mags = {} as Record<WeaponKey, number>;
  for (const key in WEAPONS) mags[key as WeaponKey] = WEAPONS[key as WeaponKey].magSize;
  return mags;
}

const KIT_STORAGE_KEY = 'fps.kit';

function loadKit(): KitKey {
  try {
    const v = localStorage.getItem(KIT_STORAGE_KEY);
    if (v && v in KITS) return v as KitKey;
  } catch {
    /* storage unavailable */
  }
  return 'assault';
}

// The kit is chosen in the menus before a game starts (solo or multiplayer)
export function setKit(kit: KitKey): void {
  game.kit = kit;
  try {
    localStorage.setItem(KIT_STORAGE_KEY, kit);
  } catch {
    /* ignore */
  }
}

const initialKit = loadKit();

export const game: GameState = {
  score: 0,
  gameOver: false,
  kit: initialKit,
  currentWeaponKey: 'pistol',
  weaponSlots: [...KITS[initialKit].weapons],
  weapon: createWeaponState('pistol'),
  magAmmo: createMagAmmo(),
  started: false,
  armor: 2,
  grenades: createGrenadeCounts(),
  mode: 'solo',
  mpScores: [0, 0],
};

export function getEquippedWeapon(): WeaponKey | null {
  const key = game.currentWeaponKey;
  return key === 'knife' || game.weaponSlots.includes(key) ? key : null;
}
