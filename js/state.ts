import { WEAPONS } from './weapons/definitions.ts';
import type { WeaponKey, KitKey } from './weapons/definitions.ts';
import { loadoutWeapons, normalizeLoadout, withKit, type Loadout } from './weapons/loadout.ts';
import { getLoadout, setLoadout } from './storage/store.ts';
import type { WeaponSlots } from './weapons/inventory.ts';
import { type WeaponCustomization } from './weapons/customization.ts';
import type { FirearmKey } from './weapons/catalog.ts';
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
  /** Kit of the active loadout (always game.loadout.kit). */
  kit: KitKey;
  /** Loadout the player spawned with this life. */
  loadout: Loadout;
  currentWeaponKey: WeaponKey;
  weaponSlots: WeaponSlots;
  weaponCustomizations: Partial<Record<FirearmKey, WeaponCustomization>>;
  weapon: WeaponState;
  magAmmo: Record<WeaponKey, number>;
  started: boolean;
  armor: number;
  grenades: GrenadeCounts;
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

// The active loadout is the one the player spawned with. Edits made in the menus go to the
// store (js/storage/store.ts) and only take effect on the next spawn (solo start / mp
// respawn) via applyStoredLoadout(), never mid-life.
export function storedLoadout(): Loadout {
  return normalizeLoadout(getLoadout());
}

/** Makes the stored loadout the active one. Call right before a spawn. */
export function applyStoredLoadout(): Loadout {
  const loadout = storedLoadout();
  game.loadout = loadout;
  game.kit = loadout.kit;
  return loadout;
}

/** Picks a kit in the menus (keeps the primary if the kit allows it). Applies on next spawn. */
export function setKit(kit: KitKey): void {
  setLoadout(withKit(storedLoadout(), kit));
  if (!game.started) applyStoredLoadout();
}

const initialLoadout = storedLoadout();

export const game: GameState = {
  score: 0,
  gameOver: false,
  kit: initialLoadout.kit,
  loadout: initialLoadout,
  currentWeaponKey: 'pistol',
  weaponSlots: loadoutWeapons(initialLoadout),
  weaponCustomizations: {},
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
