import * as THREE from 'three';
import { displayHeldFirearm } from '../models/weapons/firearms.ts';
import type { WeaponState } from '../state.ts';
import type { FirearmKey } from '../weapons/catalog.ts';
import type { WeaponCustomization } from '../weapons/customization.ts';
import type { WeaponKey } from '../weapons/types.ts';
import type { EnemyUserData } from './enemy-ai.ts';
import type { LocalAvatar } from './third-person-avatar-types.ts';

const RECOIL_TIME = 0.12;
const FLASH_TIME = 0.06;
export const KNIFE_SWING_TIME = 0.3;

/** Update the held model without treating a weapon switch as a shot. */
export function syncAvatarWeapon(
  av: LocalAvatar,
  equipped: WeaponKey | null,
  customizations: Partial<Record<FirearmKey, WeaponCustomization>>,
): void {
  const key = equipped ?? 'unarmed';
  if (key === av.lastWeapon) {
    if (key !== 'knife' && key !== 'unarmed' && customizations[key])
      displayHeldFirearm(av.body.userData.gun as THREE.Object3D, key, customizations[key]);
    return;
  }
  av.lastWeapon = key;
  av.lastAmmo = -1;
  const u = av.body.userData as EnemyUserData;
  const holdingKnife = key === 'knife';
  u.gun.visible = !holdingKnife && key !== 'unarmed';
  av.knife.visible = holdingKnife;
  if (!holdingKnife && key !== 'unarmed') {
    const build = customizations[key];
    if (build) displayHeldFirearm(u.gun, key, build);
    else displayHeldFirearm(u.gun, key);
  }
  if (holdingKnife) av.knifeSwing = 0;
}

/** Advance shot, knife and reload animation state using the current weapon snapshot. */
export function updateAvatarWeaponAnimation(
  av: LocalAvatar,
  equipped: WeaponKey | null,
  weapon: WeaponState,
  adsT: number,
  dt: number,
): void {
  const u = av.body.userData as EnemyUserData;
  if (equipped !== null && equipped !== 'knife' && av.lastAmmo >= 0 && weapon.ammo < av.lastAmmo) {
    u.recoilT = RECOIL_TIME;
    u.flashT = FLASH_TIME;
    const kickScale = weapon.recoilVel > 0 ? weapon.recoilVel / 0.05 : 0.6;
    av.kick = Math.min(1.6, av.kick + THREE.MathUtils.clamp(kickScale, 0.3, 1.4));
  }
  av.lastAmmo = weapon.ammo;
  av.kick *= Math.exp(-dt * 13);

  const attacking = weapon.knifeAttack !== null;
  if (attacking && !av.wasAttacking) av.knifeSwing = KNIFE_SWING_TIME;
  av.wasAttacking = attacking;

  u.sinceShot += dt;
  u.recoilT -= dt;
  u.flashT -= dt;

  if (weapon.reloading && av.reloadT0 === 0) av.reloadT0 = Math.max(0.1, weapon.reloadTimer);
  if (!weapon.reloading) av.reloadT0 = 0;
  av.reloadBlend += ((weapon.reloading ? 1 : 0) - av.reloadBlend) * (1 - Math.exp(-dt * 9));
  av.switchBlend += ((weapon.switching ? 1 : 0) - av.switchBlend) * (1 - Math.exp(-dt * 9));
  av.adsBlend += (adsT - av.adsBlend) * (1 - Math.exp(-dt * 16));
}
