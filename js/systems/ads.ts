import { input } from './input';
import { game, getEquippedWeapon } from '../state';
import { isUsingArmor } from './armor';
import { WEAPONS, type WeaponKey } from '../weapons/definitions';
import { getWeaponSlot } from '../weapons/inventory';

// Aim-down-sights blend: 0 = hip, 1 = fully aimed.
let adsT = 0;

export const HIP_FOV = 75;

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function supportsAds(weapon: WeaponKey | null): boolean {
  return weapon !== null && weapon !== 'knife' && getWeaponSlot(weapon) === 1;
}

// Smooths adsT towards the held state. Aiming is cancelled while reloading or switching.
export function updateAds(dt: number): number {
  if (!supportsAds(getEquippedWeapon())) {
    input.adsHeld = false;
    adsT = 0;
    return adsT;
  }
  if (
    !game.started ||
    game.gameOver ||
    game.weapon.reloading ||
    game.weapon.switching ||
    isUsingArmor()
  ) {
    input.adsHeld = false;
  }
  const target = input.adsHeld ? 1 : 0;
  adsT += (target - adsT) * (1 - Math.exp(-WEAPONS[game.currentWeaponKey].adsSpeed * dt));
  if (Math.abs(target - adsT) < 1e-3) adsT = target;
  return adsT;
}

export function getAds(): number {
  return adsT;
}
