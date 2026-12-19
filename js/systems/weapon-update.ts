import { getWeaponDefinition } from '../weapons/equipped.ts';
import { isThrowingGrenade } from './grenades.ts';
import * as THREE from 'three';
import { game, getEquippedWeapon } from '../state.ts';
import type { WeaponKey } from '../weapons/definitions.ts';
import { sounds } from '../audio/sounds.ts';
import { updateHUD } from '../ui/hud.ts';
import {
  gunGroup,
  getWeaponRestPosition,
  poseKnifeHands,
  setActiveWeaponModel,
  updateWeaponHand,
} from '../models/weapons/viewmodel.ts';
import { input } from './input.ts';
import { shoot } from './shooting.ts';
import { startReload, SWITCH_TIME, SWITCH_SWAP_TIME, SWITCH_SHOW_TIME } from './weapon-actions.ts';
import { sampleReloadPose, sampleBoltPose, applyReloadPose, REST_POSE } from './animations.ts';
import { getAds, lerp } from './ads.ts';
import { getArmorLower } from './armor.ts';
import { player } from '../entities/player.ts';
import { hideSlideLegs, updateSlideLegs } from '../models/slide-legs.ts';
import { camera } from '../core/scene.ts';
import { mapColliders } from '../world/map.ts';
import { applyWeaponInspect, cancelWeaponInspect } from './weapon-inspect.ts';
import { isMultiplayerWeaponActionPending } from './mp-game.ts';
import { KNIFE_SLASH, KNIFE_STAB } from '../weapons/melee.ts';
import { getDualPistols } from '../models/weapons/firearms.ts';
import { isThirdPerson } from './view-mode.ts';
import { traversalProgress } from './traversal.ts';
import { updateTraversalHands } from '../models/traversal-hands.ts';
import { updateReviveHands } from '../models/revive-hands.ts';
import { isLocalDowned } from './downed-state.ts';
import { getActiveHoldAction, getHoldActionProgress } from './hold-action.ts';
import { consumeTouchSniperShot } from './touch-shot.ts';

type FlashMesh = THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;

function fadeMuzzleFlash(flash: FlashMesh | undefined, dt: number): void {
  if (!flash?.visible) return;
  flash.material.opacity -= dt * 12;
  if (flash.material.opacity <= 0) flash.visible = false;
}

// 0 = weapon ready, 1 = fully sprint-posed (eased so it blends in and out)
let sprintT = 0;
let crouchT = 0;
let sprintFireTimer = 0;
let wallTuck = 0;
let traversalT = 0;
const SPRINT_FIRE_HOLD = 0.16;
const wallRay = new THREE.Raycaster();
const muzzlePosition = new THREE.Vector3();
const muzzleDirection = new THREE.Vector3();
let lastKnifeSwing = 0;

export function getViewmodelKnifeSwing(): number {
  return lastKnifeSwing;
}

const EYE_RIM_BACK = 0.005; // eyepiece bell rim sits this far behind the lens (sniper.ts)
const EYE_LENS_R = 0.021; // keep in sync with the eye lens in models/weapons/snipe/awp.ts

function smooth(e0: number, e1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

export function updateWeapon(dt: number, moving: boolean, sprinting: boolean): void {
  const touchShot =
    consumeTouchSniperShot() && getEquippedWeapon() === 'sniper' && input.pointerLocked;
  updateWeaponHand(dt);
  const thirdPerson = isThirdPerson();
  let slidePose: number;
  if (thirdPerson) {
    hideSlideLegs();
    slidePose = 0;
  } else {
    slidePose = updateSlideLegs(dt);
  }
  const traversal = player.traversal ?? null;
  if (traversal && !thirdPerson) {
    updateTraversalHands(traversal.kind, traversalProgress(traversal), traversal);
  } else {
    updateTraversalHands(null, 0);
  }
  // Knocked down / holding F (systems/downed.ts): gun put away, no fire or reload; a hold
  // action shows its own hands and equipment instead.
  const downed = isLocalDowned();
  const action = !downed ? getActiveHoldAction() : null;
  const holding = action !== null;
  updateReviveHands(!thirdPerson ? (action?.kind ?? null) : null, dt, getHoldActionProgress() ?? 0);
  if (downed || holding) {
    cancelWeaponInspect();
    game.weapon.reloading = false;
    gunGroup.visible = false;
    return;
  }
  if (getEquippedWeapon() === null) {
    cancelWeaponInspect();
    gunGroup.visible = false;
    return;
  }
  const pendingWeaponAction = isMultiplayerWeaponActionPending();
  if (pendingWeaponAction) cancelWeaponInspect();

  // ---- weapon cooldowns ----
  if (game.weapon.shootCooldown > 0) game.weapon.shootCooldown -= dt;
  if (game.weapon.boltCycleTimer > 0)
    game.weapon.boltCycleTimer = Math.max(0, game.weapon.boltCycleTimer - dt);

  // ---- reload ----
  if (game.weapon.reloading && !pendingWeaponAction) {
    game.weapon.reloadTimer -= dt;
    const reloadProgress =
      1 - game.weapon.reloadTimer / getWeaponDefinition(game.currentWeaponKey).reloadTime;
    if (game.weapon.reloadBolt && !game.weapon.boltSoundPlayed && reloadProgress >= 0.7) {
      game.weapon.boltSoundPlayed = true;
      getWeaponDefinition(game.currentWeaponKey).boltSound();
    }
    if (game.weapon.reloadTimer <= 0) {
      game.weapon.reloading = false;
      game.weapon.ammo = getWeaponDefinition(game.currentWeaponKey).magSize;
      game.magAmmo[game.currentWeaponKey] = game.weapon.ammo;
      sounds.reloadEnd();
      updateHUD();
    }
  }

  // ---- switch: the model is swapped at the midpoint, hidden by the dip ----
  if (game.weapon.switching) {
    game.weapon.switchTimer -= dt;
    if (!game.weapon.switchSwapped && game.weapon.switchTimer <= SWITCH_TIME - SWITCH_SWAP_TIME) {
      game.weapon.switchSwapped = true;
      setActiveWeaponModel(game.currentWeaponKey);
    }
    if (game.weapon.switchTimer <= 0) game.weapon.switching = false;
  }

  // ---- gun recoil ----
  game.weapon.recoilVel += -game.weapon.recoil * 0.5;
  game.weapon.recoilVel *= Math.exp(-8 * dt);
  game.weapon.recoil += game.weapon.recoilVel * dt;
  game.weapon.recoil = Math.max(0, game.weapon.recoil);

  // ---- animation poses ----
  const key = gunGroup.userData.key as WeaponKey;
  const holdingKnife = key === 'knife';
  const boltHand = getWeaponDefinition(key).boltAction ? 'right' : 'left';
  const model = gunGroup.userData.activeModel as THREE.Object3D | undefined;
  const dual = model && getDualPistols(model);

  const switchElapsed = game.weapon.switching ? SWITCH_TIME - game.weapon.switchTimer : 0;
  if (
    game.weapon.switching &&
    !holdingKnife &&
    game.weapon.switchSwapped &&
    switchElapsed >= SWITCH_SHOW_TIME &&
    !game.weapon.boltSoundPlayed
  ) {
    game.weapon.boltSoundPlayed = true;
    getWeaponDefinition(game.currentWeaponKey).boltSound();
  }

  const pose =
    game.weapon.boltCycleTimer > 0
      ? sampleBoltPose(1 - game.weapon.boltCycleTimer / 0.7, boltHand)
      : game.weapon.reloading
        ? sampleReloadPose(
            1 - game.weapon.reloadTimer / getWeaponDefinition(key).reloadTime,
            boltHand,
            game.weapon.reloadBolt,
          )
        : !holdingKnife &&
            game.weapon.switching &&
            game.weapon.switchSwapped &&
            switchElapsed >= SWITCH_SHOW_TIME
          ? sampleBoltPose(
              Math.min(1, (switchElapsed - SWITCH_SHOW_TIME) / (SWITCH_TIME - SWITCH_SHOW_TIME)),
              boltHand,
            )
          : REST_POSE;

  const swing = game.weapon.switching
    ? Math.sin(Math.min(1, Math.max(0, 1 - game.weapon.switchTimer / SWITCH_TIME)) * Math.PI)
    : 0;

  // ---- gun bob & pose ----
  const adsT = getAds();
  const bobSpeed = moving ? (sprinting ? 16 : 12) : 4;
  const bobAmt = (moving ? 0.012 : 0.003) * lerp(1, 0.25, adsT); // bob ~25% when aimed
  const bobT = performance.now() * 0.001 * bobSpeed;

  const base = getWeaponRestPosition(key);
  const baseGunX = base.x;
  const baseGunY = base.y;
  const baseGunZ = base.z;

  // aimed pose: sights centred on screen
  const adsOff = model && (model.userData.adsOffset as THREE.Vector3 | undefined);
  const adsDefault = getWeaponDefinition(key).presentation.adsDefault;
  // adsOffset is a translation relative to the hip pose (models/weapons/*.js)
  let adsY = adsOff && adsOff.isVector3 ? baseGunY + adsOff.y : adsDefault.y;
  if (typeof model?.userData.customOpticY === 'number') adsY = -model.userData.customOpticY;
  let adsZ = adsOff && adsOff.isVector3 ? baseGunZ + adsOff.z : adsDefault.z;
  // scoped weapons (AR): hold the gun so the scope's eyepiece sits `adsEyeDist` in front of the
  // eye (COD-style: the weapon stays visible and you look through the scope from a short distance)
  const eyepiece = model && (model.userData.scopeEyepiece as THREE.Object3D | null | undefined);
  const eyeDist = getWeaponDefinition(key).adsEyeDist;
  // sniper: phase 1 (adsT 0..0.65) raises the gun to the eye, phase 2 pushes the eyepiece right up
  // to the camera as the full-screen scope fades in (see ui/scope.ts)
  const sniper = getWeaponDefinition(key).scoped === true;
  const poseT = sniper ? smooth(0, 0.5, adsT) : adsT;
  if (eyepiece && eyeDist) {
    // end distance: the eyepiece lens (radius EYE_LENS_R) fills exactly the overlay window
    // (86vh diameter, see #scopeWindow) at the full scope FOV, so the hand-off is seamless
    const fovRad = ((getWeaponDefinition(key).scopeFov ?? 12) * Math.PI) / 180;
    // (the rim of the eyepiece bell sits EYE_RIM_BACK behind the lens)
    const dEnd = EYE_LENS_R / (0.86 * Math.tan(fovRad / 2)) - EYE_RIM_BACK;
    const approach = smooth(0.4, 0.75, adsT);
    const d = sniper ? lerp(eyeDist, dEnd, approach) : eyeDist;
    // the scope tube / objective would otherwise be a narrower aperture than the eyepiece and
    // show up as a smaller circle: flare them outwards while the eye closes in
    const flare = model.userData.scopeFlare as
      | { obj: THREE.Object3D; axis: 'y' | 'z' }[]
      | undefined;
    if (sniper && flare) {
      const k = lerp(1, 6, approach);
      for (const f of flare) {
        if (f.axis === 'y') f.obj.scale.set(k, 1, k);
        else f.obj.scale.set(k, k, 1);
      }
    }
    adsZ = -d - eyepiece.position.z;
  }
  // recoil kick on the viewmodel is 40% weaker while aimed
  const kick = game.weapon.recoil * lerp(1, 0.6, adsT);

  // sprint: weapon drops to the right (CoD-style); per-weapon pose parameters.
  // rotX > 0 tips the muzzle up, < 0 points it down.
  if (input.mouseDown && sprinting) sprintFireTimer = SPRINT_FIRE_HOLD;
  else sprintFireTimer = Math.max(0, sprintFireTimer - dt);
  const firingFromSprint = sprintFireTimer > 0;
  const sprintTarget = moving && sprinting && !firingFromSprint ? 1 : 0;
  const sprintRate = firingFromSprint ? 28 : 8;
  sprintT += (sprintTarget - sprintT) * (1 - Math.exp(-dt * sprintRate));
  const sp = sprintT * sprintT * (3 - 2 * sprintT);
  if (dual) {
    for (const [hand, pistol] of Object.entries(dual) as [
      keyof typeof dual,
      (typeof dual)['right'],
    ][]) {
      const side = hand === 'right' ? 1 : -1;
      pistol.group.position.x = (hand === 'left' ? -0.27 : 0) + side * sp * 0.065;
      pistol.group.position.y = (hand === 'left' ? -0.018 : 0) - sp * 0.035;
      pistol.group.position.z = pistol.recoil * 0.045;
      pistol.group.rotation.x = pistol.recoil * 0.18;
      pistol.group.rotation.y = side * sp * 0.18;
      pistol.group.rotation.z = -side * sp * 0.32;
      pistol.recoil = Math.max(0, pistol.recoil - dt * 12);
    }
  }
  const crouchTarget = player.sliding
    ? 0.9
    : player.stance === 'prone'
      ? 1
      : player.stance === 'crouching'
        ? 0.5
        : 0;
  crouchT += (crouchTarget - crouchT) * Math.min(1, dt * (player.sliding ? 18 : 10));
  const crouchPose = crouchT * crouchT * (3 - 2 * crouchT);
  const sprintPose = getWeaponDefinition(key).presentation.sprintPose;

  // hipness: 1 at hip, 0 when fully aimed. Sprint / reload / switch tilts and the
  // hip yaw fade out so the aimed gun is perfectly straight. Recoil kick is kept.
  const hip = 1 - poseT;
  const { dip: reloadDip, rotation: reloadRot } = getWeaponDefinition(key).presentation.reloadPose;
  const dip = (pose.tilt * reloadDip + swing * 0.35 + sp * sprintPose.dip) * hip;
  const rot = (pose.tilt * reloadRot + swing * 0.4 + sp * sprintPose.rotX) * hip;

  gunGroup.position.x =
    lerp(baseGunX, 0, poseT) + Math.sin(bobT) * bobAmt + sp * sprintPose.posX * hip;
  gunGroup.position.y =
    lerp(baseGunY, adsY, poseT) +
    Math.abs(Math.cos(bobT)) * bobAmt -
    dip +
    kick * 0.3 -
    crouchPose * 0.11 * hip;
  if (game.weapon.switching) {
    const switchDip =
      switchElapsed < SWITCH_SWAP_TIME
        ? smooth(0, SWITCH_SWAP_TIME, switchElapsed)
        : switchElapsed < SWITCH_SHOW_TIME
          ? 1 - smooth(SWITCH_SWAP_TIME, SWITCH_SHOW_TIME, switchElapsed)
          : 0;
    gunGroup.position.y -= switchDip * 2;
  }
  gunGroup.position.z =
    lerp(baseGunZ, adsZ, poseT) + kick * 1.5 + sp * sprintPose.posZ * hip - crouchPose * 0.06 * hip;
  gunGroup.rotation.x = -kick * 2 + rot + crouchPose * 0.07 * hip;
  gunGroup.rotation.y = (0.05 + sp * sprintPose.rotY) * hip;
  gunGroup.rotation.z = (pose.tilt * 0.18 + sp * sprintPose.rotZ + crouchPose * 0.035) * hip;
  gunGroup.position.x += slidePose * 0.16 * hip;
  gunGroup.position.y -= slidePose * 0.25 * hip;
  gunGroup.rotation.z += slidePose * 0.16 * hip;

  let knifeSwing = 0;
  if (holdingKnife && !game.weapon.switching && game.weapon.knifeAttack) {
    const stab = game.weapon.knifeAttack === 'stab';
    const duration = stab ? KNIFE_STAB.cooldown : KNIFE_SLASH.cooldown;
    const t = 1 - THREE.MathUtils.clamp(game.weapon.shootCooldown / duration, 0, 1);
    const windup = smooth(0, 0.12, t) * (1 - smooth(0.12, 0.27, t));
    knifeSwing = smooth(0.12, 0.32, t) * (1 - smooth(0.32, 0.82, t));
    gunGroup.position.z += windup * (stab ? 0.065 : 0.025) - knifeSwing * (stab ? 0.28 : 0.12);
    gunGroup.position.y += knifeSwing * (stab ? 0.1 : 0.13);
    gunGroup.position.x += windup * 0.055 - knifeSwing * (stab ? 0.11 : 0.29);
    gunGroup.rotation.y += knifeSwing * (stab ? 0.1 : 0.73) - windup * 0.17;
    gunGroup.rotation.z -= knifeSwing * (stab ? 0.07 : 0.28);
    if (t >= 1) game.weapon.knifeAttack = null;
  }
  lastKnifeSwing = knifeSwing;

  // armor use: the gun drops out of view (0..1 blend from armor.js)
  const armorLow = getArmorLower();
  gunGroup.position.y -= armorLow * 0.9;
  gunGroup.position.x += armorLow * 0.15;
  gunGroup.rotation.x -= armorLow * 0.6;
  // traversal: the gun dips down-right out of view while the hands take over
  const traversalTarget = traversal ? 1 : 0;
  traversalT += (traversalTarget - traversalT) * (1 - Math.exp(-dt * (traversal ? 20 : 10)));
  const trav = smooth(0, 1, traversalT);
  gunGroup.position.y -= trav * 0.9;
  gunGroup.position.x += trav * 0.2;
  gunGroup.rotation.x -= trav * 0.5;
  gunGroup.rotation.z -= trav * 0.3;
  applyWeaponInspect(dt, gunGroup.position, gunGroup.rotation);

  // The viewmodel is attached to the camera, so player collision does not stop
  // its barrel. Lower and pull it back when the muzzle reaches solid scenery.
  const muzzle = gunGroup.userData.muzzle as THREE.Object3D | undefined;
  const muzzles = dual ? [dual.right.muzzle, dual.left.muzzle] : muzzle ? [muzzle] : [];
  let wallRetreat = 0;
  for (const barrel of muzzles) {
    barrel.getWorldPosition(muzzlePosition);
    muzzleDirection.subVectors(muzzlePosition, camera.position);
    const muzzleDistance = muzzleDirection.length();
    if (muzzleDistance > 0) {
      wallRay.set(camera.position, muzzleDirection.multiplyScalar(1 / muzzleDistance));
      wallRay.far = muzzleDistance + 0.08;
      const hit = wallRay.intersectObjects(mapColliders, false)[0];
      if (hit) wallRetreat = Math.max(wallRetreat, muzzleDistance + 0.08 - hit.distance);
    }
  }
  const tuckTarget = smooth(0, 0.85, wallRetreat);
  wallTuck += (tuckTarget - wallTuck) * (1 - Math.exp(-dt * (tuckTarget > wallTuck ? 20 : 12)));
  gunGroup.position.z += Math.min(wallRetreat, 0.85);
  gunGroup.position.y -= wallTuck * 1.6;
  gunGroup.rotation.x -= wallTuck * 0.25;
  // Past the available pullback, the barrel would still cross the surface.
  gunGroup.visible = wallRetreat < 0.85 && !isThrowingGrenade();

  // reload: mags, left hand and slide/bolt (animations.js); rest pose when not reloading
  if (holdingKnife) poseKnifeHands(Math.max(0, baseGunY - gunGroup.position.y), knifeSwing);
  else if (model) {
    applyReloadPose(model, pose, game.weapon.reloading);
    if (dual) {
      const leftHand = model.userData.leftHand as THREE.Group;
      leftHand.position.z += dual.left.group.position.z;
      leftHand.rotation.x = -0.29 + dual.left.group.rotation.x;
    }
  }

  // ---- shoot ----
  const stabbing = getEquippedWeapon() === 'knife' && input.secondaryDown;
  if ((input.mouseDown || stabbing || touchShot) && !pendingWeaponAction && !traversal) {
    shoot(sprinting || player.sliding, stabbing);
  }

  // ---- auto reload after emptying the mag, once the mouse is released ----
  if (
    !pendingWeaponAction &&
    game.weapon.reloadOnRelease &&
    !input.mouseDown &&
    !game.weapon.reloading &&
    !game.weapon.switching &&
    !traversal
  ) {
    game.weapon.reloadOnRelease = false;
    if (game.weapon.ammo <= 0) startReload(game.weapon.reloadBolt);
  }

  // muzzle flash decay
  fadeMuzzleFlash(gunGroup.userData.flash as FlashMesh | undefined, dt);
  fadeMuzzleFlash(dual?.left.flash, dt);

  // In third person the body (systems/third-person-avatar.ts) is the weapon view.
  if (thirdPerson) gunGroup.visible = false;
}
