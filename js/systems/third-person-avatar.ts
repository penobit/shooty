import * as THREE from 'three';
import { player } from '../entities/player.ts';
import { game, getEquippedWeapon } from '../state.ts';
import type { EnemyUserData } from './enemy-ai.ts';
import { animateWalk, poseUpper } from './enemy-ai.ts';
import { applyTraversalPose } from './traversal-pose.ts';
import { ledgeRelativeToFeet, type LedgeTarget } from './traversal-path.ts';
import { getWeaponHandSide } from '../models/weapons/weapon-hand.ts';
import { getAds } from './ads.ts';
import { getArmorUseProgress } from './armor.ts';
import { input } from './input.ts';
import { movementState } from './movement-physics.ts';
import { getThirdPersonCameraCloseness } from './third-person-camera.ts';
import { updateLiveAimPoint } from './third-person-aim.ts';
import { isThirdPerson, onViewModeChange } from './view-mode.ts';
import { isLocalDowned } from './downed-state.ts';
import { getActiveHoldAction } from './hold-action.ts';
import { applyDownedPose, applyRevivePose } from './downed-pose.ts';
import { getLocalExecutionActor, poseExecutionActor } from './execution-coordinator.ts';
import type { LocalAvatar } from './third-person-avatar-types.ts';
import {
  KNIFE_SWING_TIME,
  syncAvatarWeapon,
  updateAvatarWeaponAnimation,
} from './third-person-avatar-weapon.ts';
import {
  ensureAvatar,
  getAvatar,
  hideThirdPersonAvatar,
  setThirdPersonAvatarOpacity,
} from './third-person-avatar-model.ts';
export { hideThirdPersonAvatar, setThirdPersonAvatarOpacity } from './third-person-avatar-model.ts';
import {
  aimToBodyFrame,
  poseArmor,
  poseWeaponActions,
  updateLimbPose,
} from './third-person-avatar-pose.ts';
export { magHandWeight } from './third-person-avatar-pose.ts';

// Local third-person body. It reuses the enemy character rig, but is driven by the
// local player state instead of AI, and is only rendered while the camera is in TPP.

const ARMOR_BLEND_RATE = 10;
/** Waist height in the torso frame; the torso leans and twists about this point. */
const TORSO_PIVOT_Y = 0.92;
/** Torso may twist this far from the legs before the hips turn to follow. */
export const TORSO_TWIST_LIMIT = Math.PI / 4;
const TURN_RECENTER_RATE = 1.6;
const FOLLOW_RATE = 12;
const MAX_LEAN_SPEED = 7;
const MAX_LANDING_DIP = 0.28;

export type ThirdPersonAvatarState = Readonly<
  Pick<
    LocalAvatar,
    | 'bodyYaw'
    | 'sprintBlend'
    | 'adsBlend'
    | 'reloadBlend'
    | 'switchBlend'
    | 'airBlend'
    | 'traversalBlend'
    | 'squash'
    | 'kick'
    | 'phaseDir'
    | 'alpha'
    | 'downedBlend'
    | 'actionBlend'
  >
> & { twist: number };

const ledgeScratch: LedgeTarget = { up: 0, fwd: 0 };

const TWO_PI = Math.PI * 2;

function wrapAngle(a: number): number {
  return a - TWO_PI * Math.round(a / TWO_PI);
}

function expK(dt: number, rate: number): number {
  return 1 - Math.exp(-dt * rate);
}

const aimTmp = new THREE.Vector3();
const bodyAim = new THREE.Vector3();
const MIN_AIM_DISTANCE = 2;

/** Current animation blends, for tests and debugging. Null until the avatar exists. */
export function getThirdPersonAvatarState(): ThirdPersonAvatarState | null {
  const avatar = getAvatar();
  if (!avatar) return null;
  return Object.assign({}, avatar, {
    twist: wrapAngle(player.yaw - avatar.bodyYaw),
  }) as ThirdPersonAvatarState;
}

export function updateThirdPersonAvatar(dt: number, _moving: boolean, sprinting: boolean): void {
  const execution = getLocalExecutionActor();
  if (!isThirdPerson() && !execution) {
    hideThirdPersonAvatar();
    return;
  }
  const av = ensureAvatar();
  const u = av.body.userData as EnemyUserData;
  const body = av.body;
  const g = av.group;
  const equipped = getEquippedWeapon();
  const unarmed = equipped === null;
  const holdingKnife = equipped === 'knife';
  const side = getWeaponHandSide();

  if (execution?.pistolVisible) syncAvatarWeapon(av, 'pistol', {});
  else syncAvatarWeapon(av, equipped, game.weaponCustomizations ?? {});
  setThirdPersonAvatarOpacity(
    execution ? 1 : 1 - THREE.MathUtils.clamp((getThirdPersonCameraCloseness() - 0.4) / 0.5, 0, 1),
  );

  const downed = isLocalDowned();
  const actionKind = !downed ? getActiveHoldAction()?.kind : undefined;
  const holdAction = actionKind !== undefined;
  av.animTime += dt;
  av.downedBlend += ((downed ? 1 : 0) - av.downedBlend) * expK(dt, 6);
  av.actionBlend += ((holdAction ? 1 : 0) - av.actionBlend) * expK(dt, 8);
  if (!downed && av.downedBlend < 0.001) av.downedBlend = 0;
  if (!holdAction && av.actionBlend < 0.001) av.actionBlend = 0;
  // Downed or busy with a hold action: the weapon is put away.
  const handsBusy = downed || holdAction;

  const armorProgress = getArmorUseProgress();
  av.armorBlend +=
    ((armorProgress > 0 ? 1 : 0) - av.armorBlend) * (1 - Math.exp(-dt * ARMOR_BLEND_RATE));

  // ---- motion relative to facing ----
  const dxm = player.pos.x - av.lastX;
  const dzm = player.pos.z - av.lastZ;
  const teleported = Math.hypot(dxm, dzm) > 4;
  av.lastX = player.pos.x;
  av.lastZ = player.pos.z;
  let vx = teleported ? 0 : player.velX;
  let vz = teleported ? 0 : player.velZ;
  if (!teleported && dt > 0 && Math.hypot(vx, vz) < 0.01) {
    // no momentum data (e.g. scripted movement): fall back to the measured displacement
    vx = dxm / dt;
    vz = dzm / dt;
  }
  const hSpeed = Math.hypot(vx, vz);
  const onGround = player.onGround;

  // Traversal (vault / climb / window): remember the move so the pose can blend out.
  const trav = player.traversal;
  if (trav) {
    av.travKind = trav.kind;
    av.travT = trav.duration > 0 ? THREE.MathUtils.clamp(trav.elapsed / trav.duration, 0, 1) : 1;
    av.travYaw = Math.atan2(-trav.dirX, -trav.dirZ);
  }
  av.traversalBlend += ((trav ? 1 : 0) - av.traversalBlend) * expK(dt, trav ? 25 : 10);
  if (!trav && av.traversalBlend < 0.001) av.traversalBlend = 0;
  const travActive = av.traversalBlend > 0.001;

  // Air state, takeoff and landing impact.
  if (trav) {
    // The move owns the body: no air pose, takeoff or landing squash from it.
    av.airTime = 0;
    av.wasOnGround = true;
    av.lastVelY = 0;
    av.landSquash = 0;
    av.takeoffBlend = 0;
  } else if (!onGround) {
    av.airTime += dt;
    if (av.wasOnGround && player.velY > 2.5) av.takeoffBlend = 1;
    av.lastVelY = player.velY;
  } else {
    if (!av.wasOnGround && av.airTime > 0.08) {
      const impact = Math.max(0, -av.lastVelY);
      av.landSquash = Math.max(av.landSquash, THREE.MathUtils.clamp((impact - 2) / 10, 0, 1));
    }
    av.airTime = 0;
  }
  if (!trav) av.wasOnGround = onGround;
  const dip = THREE.MathUtils.clamp(-movementState.landing.offset / MAX_LANDING_DIP, 0, 1);
  av.landSquash *= Math.exp(-dt * 6);
  const squashTarget = Math.max(av.landSquash, dip * 0.8) * (1 - av.traversalBlend);
  av.squash += (squashTarget - av.squash) * expK(dt, 30);
  av.takeoffBlend *= Math.exp(-dt * 9);
  const airTarget = !trav && !onGround && av.airTime > 0.1 && !player.sliding ? 1 : 0;
  av.airBlend += (airTarget - av.airBlend) * expK(dt, airTarget > 0 ? 14 : 12);
  av.riseBlend +=
    (THREE.MathUtils.clamp((player.velY + 1.5) / 5, 0, 1) - av.riseBlend) * expK(dt, 12);

  const grounded = airTarget === 0;
  const sprintNow = sprinting && hSpeed > 2 && grounded && !player.sliding;
  av.sprintBlend += ((sprintNow ? 1 : 0) - av.sprintBlend) * expK(dt, 9);

  // Gait speed eases in and out so the legs never snap between idle and walk.
  const gaitTarget = grounded && !player.sliding ? hSpeed : 0;
  av.speedSm += (gaitTarget - av.speedSm) * expK(dt, gaitTarget > av.speedSm ? 10 : 8);

  // Velocity relative to the aim: forward/back picks the gait direction (with a little
  // hysteresis), the remainder becomes a sideways stance of the legs.
  const moving = hSpeed > 0.4;
  let relTarget = 0;
  if (moving) {
    const rel = wrapAngle(Math.atan2(-vx, -vz) - player.yaw);
    const aRel = Math.abs(rel);
    if (av.moveDir > 0 && aRel > Math.PI / 2 + 0.25) av.moveDir = -1;
    else if (av.moveDir < 0 && aRel < Math.PI / 2 - 0.25) av.moveDir = 1;
    relTarget = av.moveDir > 0 ? rel : wrapAngle(rel + Math.PI);
  } else {
    av.moveDir = 1;
  }
  av.relSm += (relTarget - av.relSm) * expK(dt, 10);
  av.phaseDir += (av.moveDir - av.phaseDir) * expK(dt, 14);
  const moveW = THREE.MathUtils.clamp(av.speedSm / 1.5, 0, 1);

  // ---- legs vs torso yaw ----
  const yawRate = dt > 0 ? Math.abs(wrapAngle(player.yaw - av.lastYaw)) / dt : 0;
  av.lastYaw = player.yaw;
  av.yawStable = yawRate < 0.15 ? av.yawStable + dt : 0;
  const prevBodyYaw = av.bodyYaw;
  if (travActive) {
    // Face the direction of the move, then ease back to the aim once it is over.
    const goal = trav ? av.travYaw : player.yaw;
    av.bodyYaw += wrapAngle(goal - av.bodyYaw) * expK(dt, FOLLOW_RATE);
  } else if (moving || !grounded || player.sliding) {
    const targetYaw = player.yaw + av.relSm * 0.5 * moveW;
    av.bodyYaw += wrapAngle(targetYaw - av.bodyYaw) * expK(dt, FOLLOW_RATE);
  } else {
    // Standing: the torso twists freely; the legs only follow once the limit is hit
    // (plus a slow re-centre that reads as a turn-in-place step).
    const twist0 = wrapAngle(player.yaw - av.bodyYaw);
    const steady = av.yawStable > 0.4;
    if (Math.abs(twist0) > TORSO_TWIST_LIMIT * 0.45 || (steady && Math.abs(twist0) > 0.01)) {
      av.bodyYaw += twist0 * expK(dt, steady ? 2.5 : TURN_RECENTER_RATE);
    }
  }
  const twistNow = wrapAngle(player.yaw - av.bodyYaw);
  const excess = twistNow - THREE.MathUtils.clamp(twistNow, -TORSO_TWIST_LIMIT, TORSO_TWIST_LIMIT);
  if (!travActive) av.bodyYaw = wrapAngle(av.bodyYaw + excess);
  const twist = wrapAngle(player.yaw - av.bodyYaw);
  const turnSpeed = dt > 0 ? Math.abs(wrapAngle(av.bodyYaw - prevBodyYaw)) / dt : 0;
  av.turnRate += (turnSpeed - av.turnRate) * expK(dt, 10);

  g.visible = av.alpha > 0.02;
  g.position.set(player.pos.x, player.pos.y - player.stanceHeight, player.pos.z);
  g.rotation.y = av.bodyYaw + Math.PI; // model faces +Z; player forward is -Z at yaw 0
  body.scale.x = side; // mirror the whole rig when the weapon is in the left hand

  // Body-frame velocity -> lean toward the direction of travel.
  const cy = Math.cos(av.bodyYaw);
  const sy = Math.sin(av.bodyYaw);
  const velF = -vx * sy - vz * cy;
  const velS = vx * cy - vz * sy;
  av.leanF += (velF / MAX_LEAN_SPEED - av.leanF) * expK(dt, 6);
  av.leanS += (velS / MAX_LEAN_SPEED - av.leanS) * expK(dt, 6);
  const leanFwd = THREE.MathUtils.clamp(av.leanF, -1, 1) * 0.16 * (grounded ? 1 : 0.5);
  const leanRoll = THREE.MathUtils.clamp(av.leanS, -1, 1) * 0.14 * side * (grounded ? 1 : 0.5);

  // ---- weapon state ----
  const adsT = getAds();
  updateAvatarWeaponAnimation(av, equipped, game.weapon, adsT, dt);
  const reloading = game.weapon.reloading;

  const aiming = adsT > 0.15 || input.mouseDown || game.weapon.recoil > 0.05;
  const proneAim = player.stance === 'prone' && !unarmed && !holdingKnife;
  const aimTarget =
    unarmed || holdingKnife || av.sprintBlend > 0.5 || player.sliding || travActive || handsBusy
      ? 0
      : proneAim || aiming
        ? 1
        : 0.55;
  const reloadDrop = (reloading || game.weapon.switching ? 0.5 : 0) + av.armorBlend;
  u.aimBlend += (Math.max(0, aimTarget - reloadDrop) - u.aimBlend) * (1 - Math.exp(-dt * 8));

  // Both hands are busy with the plate during the armor animation.
  u.gun.visible = !holdingKnife && !unarmed && !handsBusy && av.armorBlend < 0.35 && av.alpha > 0.5;
  av.knife.visible = holdingKnife && !handsBusy && av.armorBlend < 0.35 && av.alpha > 0.5;

  // ---- legs ----
  // Turn-in-place shuffles the feet; crouching and crawling shorten the stride, sprinting lengthens it.
  const shuffle = grounded && !moving && !player.sliding ? Math.min(1.2, av.turnRate * 0.35) : 0;
  const gait = Math.max(av.speedSm, shuffle);
  const stride = (1 + 0.35 * av.sprintBlend) * (1 - 0.7 * av.crouchBlend * (1 - av.slideBlend));
  animateWalk(body, dt, gait, Infinity, {
    direction: av.phaseDir,
    stride,
    lift: 1 + 0.5 * av.sprintBlend,
    drop: 1 + 1.3 * av.sprintBlend,
  });
  u.hips.rotation.y = av.relSm * 0.3 * moveW * side;
  const gaitDrop = u.hips.position.y; // pelvis drop/bob from the walk cycle only
  const limbLean = updateLimbPose(av, dt);
  // The torso rides the pelvis bob so the waist never separates from the hips.
  const torsoBaseY = u.upper.position.y + gaitDrop * (1 - av.slideBlend);

  // ---- aim-driven upper body ----
  updateLiveAimPoint(dt, av.aimPoint);
  aimTmp.copy(av.aimPoint);
  const ex = aimTmp.x - player.pos.x;
  const ey = aimTmp.y - player.pos.y;
  const ez = aimTmp.z - player.pos.z;
  const eLen = Math.hypot(ex, ey, ez);
  if (eLen < MIN_AIM_DISTANCE) {
    // too close to the body for the arms to resolve: aim along the same ray further out
    const k = eLen > 1e-4 ? MIN_AIM_DISTANCE / eLen : 0;
    aimTmp.set(
      player.pos.x + (eLen > 1e-4 ? ex * k : -Math.sin(player.yaw)),
      player.pos.y + (eLen > 1e-4 ? ey * k : 0),
      player.pos.z + (eLen > 1e-4 ? ez * k : -Math.cos(player.yaw) * MIN_AIM_DISTANCE),
    );
  }
  aimToBodyFrame(av, aimTmp, bodyAim);

  const spinePitch = THREE.MathUtils.clamp(-player.pitch * 0.35, -0.5, 0.5);
  const kickLean = -0.05 * av.kick * (holdingKnife || unarmed ? 0 : 1);
  const torsoPitch =
    limbLean + leanFwd + 0.2 * av.sprintBlend + spinePitch * (1 - av.slideBlend) + kickLean;
  const knifeReach = holdingKnife
    ? Math.sin((av.knifeSwing / KNIFE_SWING_TIME) * Math.PI)
    : undefined;
  poseUpper(body, dt, bodyAim, knifeReach, {
    aimPitchMin: -1.6,
    aimPitchMax: 1.6,
    torsoYaw: twist * side,
    torsoPitch,
    torsoRoll: leanRoll,
    torsoPivotY: TORSO_PIVOT_Y,
    torsoBaseY,
  });
  av.knifeSwing = Math.max(0, av.knifeSwing - dt);

  if (!travActive) {
    poseWeaponActions(av);
    poseArmor(av, armorProgress);
  }
  // Last: the traversal pose overrides the aim / weapon / stance posing above.
  if (travActive) {
    const ledge =
      trav && (trav.kind === 'climb' || trav.kind === 'vault')
        ? ledgeRelativeToFeet(trav, av.travT, ledgeScratch)
        : undefined;
    applyTraversalPose(u, av.travKind, av.travT, av.traversalBlend, ledge);
  }
  // Knock-down / revive poses override everything above (systems/downed.ts).
  applyDownedPose(u, body, av.downedBlend, av.animTime, Math.min(1, hSpeed / 0.4));
  if (av.actionBlend > 0) applyRevivePose(u, body, av.actionBlend, av.animTime, actionKind);

  if (execution) {
    g.visible = true;
    g.position.copy(execution.position);
    g.rotation.y = execution.yaw + Math.PI;
    body.rotation.set(0, 0, 0);
    body.rotation.x = execution.bodyPitch;
    body.position.set(0, 0, 0);
    body.scale.set(1, 1, 1);
    u.gun.visible = execution.pistolVisible;
    av.knife.visible = execution.role === 'attacker' && execution.style === 'knife';
    av.plate.visible = false;
    poseExecutionActor(u, execution);
  }

  u.muzzleFlash.visible = execution ? execution.pistolFlash : u.flashT > 0;
  if (u.muzzleFlash.visible) u.muzzleFlash.scale.setScalar(0.8 + Math.random() * 0.4);
}

// Hide the body immediately when the camera returns to first person, so it never
// flashes across the view on the frame of the switch.
onViewModeChange((mode) => {
  if (mode === 'fpp') hideThirdPersonAvatar();
});
