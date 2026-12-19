import * as THREE from 'three';
import { scene, camera } from '../../core/scene.ts';
import { buildFirearmModel, getDualPistols } from './firearms.ts';
import { buildKnifeViewmodel } from './knife.ts';
import type { WeaponKey } from '../../weapons/definitions.ts';
import { WEAPONS } from '../../weapons/definitions.ts';
import { getWeaponHandSide, toggleWeaponHandSide } from './weapon-hand.ts';
import { game } from '../../state.ts';
import { decorateWeapon } from './customization.ts';
import type { WeaponCustomization } from '../../weapons/customization.ts';

export const gunGroup = new THREE.Group();
// Mirror the entire pose in camera space, including its position and both arms.
const weaponHand = new THREE.Group();
weaponHand.add(gunGroup);
camera.add(weaponHand);
scene.add(camera);

const HAND_LOWER_TIME = 0.15;
const HAND_RAISE_TIME = 0.25;
const HAND_SWITCH_TIME = HAND_LOWER_TIME + HAND_RAISE_TIME;
let requestedHand = getWeaponHandSide();
let handSwitchTime = 0;

export function toggleWeaponHand(): void {
  toggleWeaponHandSide();
  requestedHand = getWeaponHandSide();
}

export function updateWeaponHand(dt: number): void {
  if (handSwitchTime === 0 && weaponHand.scale.x === requestedHand) return;

  const previousTime = handSwitchTime;
  handSwitchTime += dt;
  // Change sides at the bottom of the motion, while the model is off screen.
  if (previousTime < HAND_LOWER_TIME && handSwitchTime >= HAND_LOWER_TIME) {
    weaponHand.scale.x = requestedHand;
  }
  if (handSwitchTime >= HAND_SWITCH_TIME) {
    handSwitchTime = 0;
    weaponHand.position.set(0, 0, 0);
    weaponHand.rotation.set(0, 0, 0);
    return;
  }

  const lowering = handSwitchTime < HAND_LOWER_TIME;
  const progress = lowering
    ? handSwitchTime / HAND_LOWER_TIME
    : (HAND_SWITCH_TIME - handSwitchTime) / HAND_RAISE_TIME;
  const dip = THREE.MathUtils.smoothstep(progress, 0, 1) ** 1.65;
  const side = weaponHand.scale.x;
  weaponHand.position.set(side * 0.08 * dip, -0.94 * dip, 0.11 * dip);
  weaponHand.rotation.set(-0.24 * dip, 0, side * 0.14 * dip);
}

export function finishWeaponHandSwitch(): void {
  handSwitchTime = 0;
  weaponHand.scale.x = requestedHand;
  weaponHand.position.set(0, 0, 0);
  weaponHand.rotation.set(0, 0, 0);
}

export function getWeaponHandScale(): number {
  return weaponHand.scale.x;
}

export function setSpectatorWeaponHand(side: number): void {
  weaponHand.scale.x = side < 0 ? -1 : 1;
  weaponHand.position.set(0, 0, 0);
  weaponHand.rotation.set(0, 0, 0);
}

const knifeViewmodel = buildKnifeViewmodel();

const models = new Map<string, THREE.Group>([['knife', knifeViewmodel.model]]);

export function poseKnifeHands(lowered: number, swing: number): void {
  knifeViewmodel.poseHands(gunGroup, lowered, swing);
}

export function getWeaponRestPosition(key: WeaponKey): THREE.Vector3 {
  const { x, y, z } = WEAPONS[key].presentation.restPosition;
  return new THREE.Vector3(x, y, z);
}

// Each model is built in gun-group space: the group's own position/rotation
// (set below and in weaponUpdate) places it in front of the camera.
// userData on the group: flash, muzzle, adsOffset, scope (AR only), scopeEyepiece.
export function setActiveWeaponModel(
  key: WeaponKey,
  customization?: WeaponCustomization | null,
): void {
  while (gunGroup.children.length) gunGroup.remove(gunGroup.children[0]!);
  const build =
    key === 'knife'
      ? undefined
      : customization === undefined
        ? game.weaponCustomizations?.[key]
        : (customization ?? undefined);
  const cacheKey = build ? `${key}:${JSON.stringify(build)}` : key;
  let model = models.get(cacheKey);
  if (!model) {
    model = key === 'knife' ? knifeViewmodel.model : buildFirearmModel(key, true);
    if (key !== 'knife') decorateWeapon(model, build, key, true);
    models.set(cacheKey, model);
  }
  gunGroup.add(model);
  const dual = getDualPistols(model);
  if (dual) {
    for (const pistol of Object.values(dual)) {
      pistol.recoil = 0;
      pistol.flash.visible = false;
    }
  }
  gunGroup.userData.activeModel = model;
  gunGroup.userData.key = key;
  gunGroup.userData.flash = model.userData.flash;
  gunGroup.userData.muzzle = model.userData.muzzle;
  gunGroup.userData.adsOffset = model.userData.adsOffset;
  gunGroup.userData.scope = !!model.userData.scope;
  gunGroup.userData.scopeEyepiece = model.userData.scopeEyepiece || null;

  gunGroup.position.copy(getWeaponRestPosition(key));
  gunGroup.rotation.y = 0.05;
}
