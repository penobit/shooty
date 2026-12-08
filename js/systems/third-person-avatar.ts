import * as THREE from 'three';
import { scene } from '../core/scene.ts';
import { player } from '../entities/player.ts';
import { game, getEquippedWeapon } from '../state.ts';
import { buildEnemyModel, ARM } from '../models/characters/enemy.ts';
import type { EnemyUserData } from './enemy-ai.ts';
import { animateWalk, poseUpper, PRONE_BODY_ANGLE, PRONE_BODY_LIFT } from './enemy-ai.ts';
import { solveArm } from './enemy-rig.ts';
import { displayHeldFirearm } from '../models/weapons/firearms.ts';
import { buildKnife } from '../models/weapons/knife.ts';
import { makePlateGeometry } from '../models/armor-plate.ts';
import { getWeaponHandSide } from '../models/weapons/weapon-hand.ts';
import { getAds } from './ads.ts';
import { getArmorUseProgress } from './armor.ts';
import { input } from './input.ts';
import { isThirdPerson, onViewModeChange } from './view-mode.ts';

// Local third-person body. It reuses the enemy character rig, but is driven by the
// local player state instead of AI, and is only rendered while the camera is in TPP.

const AIM_DISTANCE = 10;
const EYE_HEIGHT = 1.6;
const RECOIL_TIME = 0.12;
const FLASH_TIME = 0.06;
const KNIFE_SWING_TIME = 0.3;
const ARMOR_BLEND_RATE = 10;

const plateMat = new THREE.MeshStandardMaterial({
  color: 0x8a7650,
  roughness: 0.85,
  metalness: 0.05,
});
const platePanelMat = new THREE.MeshStandardMaterial({
  color: 0x23282c,
  roughness: 0.4,
  metalness: 0.55,
});

interface LocalAvatar {
  group: THREE.Group;
  body: THREE.Group;
  knife: THREE.Group;
  plate: THREE.Group;
  lastWeapon: string;
  lastAmmo: number;
  wasAttacking: boolean;
  knifeSwing: number;
  crouchBlend: number;
  proneBlend: number;
  slideBlend: number;
  armorBlend: number;
  lastX: number;
  lastZ: number;
}

let avatar: LocalAvatar | null = null;

function createAvatar(): LocalAvatar {
  const body = buildEnemyModel();
  const group = new THREE.Group();
  group.add(body);
  scene.add(group);

  const u = body.userData as EnemyUserData;
  // Values createEnemy() normally initialises; the pose helpers rely on them.
  u.walkPhase = 0;
  u.walkW = 0;
  u.stepIdx = 0;
  u.aimBlend = 0;
  u.headYaw = 0;
  u.headPitch = 0;
  u.holdT = 0;
  u.engaged = false;
  u.sinceShot = 99;
  u.recoilT = 0;
  u.flashT = 0;
  u.stepTimer = 0;
  u.baseY = 0;
  u.hitFlash = 0;
  u.radius = 0.5;
  u.muzzleFlash.visible = false;

  const knife = new THREE.Group();
  const knifeModel = buildKnife();
  knifeModel.rotation.y = Math.PI;
  knifeModel.position.z = 0.025;
  knife.add(knifeModel);
  knife.visible = false;
  // The hand mesh is scaled into a palm shape; cancel that at the grip.
  knife.scale.set(1 / u.handR.scale.x, 1 / u.handR.scale.y, 1 / u.handR.scale.z);
  u.handR.add(knife);

  // Ballistic plate used by the third-person armor animation.
  const plate = new THREE.Group();
  plate.add(new THREE.Mesh(makePlateGeometry(0.17, 0.22, 0.03, 0.008), plateMat));
  const panel = new THREE.Mesh(makePlateGeometry(0.13, 0.17, 0.012, 0.004), platePanelMat);
  panel.position.z = 0.017;
  plate.add(panel);
  plate.visible = false;
  u.upper.add(plate);

  group.visible = false;
  return {
    group,
    body,
    knife,
    plate,
    lastWeapon: '',
    lastAmmo: -1,
    wasAttacking: false,
    knifeSwing: 0,
    crouchBlend: 0,
    proneBlend: 0,
    slideBlend: 0,
    armorBlend: 0,
    lastX: player.pos.x,
    lastZ: player.pos.z,
  };
}

function ensureAvatar(): LocalAvatar {
  avatar ??= createAvatar();
  return avatar;
}

export function hideThirdPersonAvatar(): void {
  if (avatar) avatar.group.visible = false;
}

function syncWeapon(av: LocalAvatar, equipped: ReturnType<typeof getEquippedWeapon>): void {
  const key = equipped ?? 'unarmed';
  if (key === av.lastWeapon) return;
  av.lastWeapon = key;
  av.lastAmmo = -1; // a new weapon must not look like a shot
  const u = av.body.userData as EnemyUserData;
  const holdingKnife = key === 'knife';
  u.gun.visible = !holdingKnife && key !== 'unarmed';
  av.knife.visible = holdingKnife;
  if (!holdingKnife && key !== 'unarmed') displayHeldFirearm(u.gun, key);
  if (holdingKnife) av.knifeSwing = 0;
}

function triggerLocalShot(av: LocalAvatar): void {
  const u = av.body.userData as EnemyUserData;
  u.recoilT = RECOIL_TIME;
  u.flashT = FLASH_TIME;
}

function updateLimbPose(av: LocalAvatar, dt: number): void {
  const u = av.body.userData as EnemyUserData;
  const body = av.body;
  const sliding = player.sliding;
  const crouchTarget = sliding
    ? 0.9
    : player.stance === 'prone'
      ? 1
      : player.stance === 'crouching'
        ? 0.5
        : 0;
  av.crouchBlend += (crouchTarget - av.crouchBlend) * Math.min(1, dt * (sliding ? 18 : 10));
  av.slideBlend += ((sliding ? 1 : 0) - av.slideBlend) * (1 - Math.exp(-dt * 14));
  av.proneBlend += ((player.stance === 'prone' ? 1 : 0) - av.proneBlend) * (1 - Math.exp(-dt * 7));

  const crouchPose = av.crouchBlend * (1 - av.slideBlend);
  const slidePose = av.slideBlend;
  body.scale.y = 1 - av.proneBlend * 0.04;
  body.rotation.x = av.proneBlend * PRONE_BODY_ANGLE;
  body.position.y = av.proneBlend * PRONE_BODY_LIFT;

  // Same stance/slide joint offsets the remote avatars use, so poses read consistently.
  u.hips.position.y -= crouchPose * 0.18;
  u.legL.rotation.x += crouchPose * -0.5;
  u.legR.rotation.x += crouchPose * -0.5;
  u.kneeL.rotation.x += crouchPose * 1.05;
  u.kneeR.rotation.x += crouchPose * 1.05;
  u.footL.rotation.x += crouchPose * -0.55;
  u.footR.rotation.x += crouchPose * -0.55;
  u.upper.position.y = -crouchPose * 0.16;
  u.upper.rotation.x += crouchPose * 0.08;
  u.hips.position.y = THREE.MathUtils.lerp(u.hips.position.y, -0.48, slidePose);
  u.upper.position.y = THREE.MathUtils.lerp(u.upper.position.y, -0.48, slidePose);
  u.upper.rotation.x = THREE.MathUtils.lerp(u.upper.rotation.x, -0.18, slidePose);
  u.legL.rotation.x = THREE.MathUtils.lerp(u.legL.rotation.x, -1.28, slidePose);
  u.legR.rotation.x = THREE.MathUtils.lerp(u.legR.rotation.x, -1.18, slidePose);
  u.kneeL.rotation.x = THREE.MathUtils.lerp(u.kneeL.rotation.x, 0.3, slidePose);
  u.kneeR.rotation.x = THREE.MathUtils.lerp(u.kneeR.rotation.x, 0.34, slidePose);
  u.footL.rotation.x = THREE.MathUtils.lerp(u.footL.rotation.x, 0.98, slidePose);
  u.footR.rotation.x = THREE.MathUtils.lerp(u.footR.rotation.x, 0.84, slidePose);
}

// Plate path in the torso frame while the armor is fitted. Negative X is the
// character's right side, +Z is in front of the chest.
const PLATE_KEYS: readonly [number, number, number, number][] = [
  [0, -0.38, 1.02, 0.12],
  [0.12, -0.46, 1.34, 0.32],
  [0.32, -0.24, 1.32, 0.4],
  [0.56, 0.0, 1.2, 0.29],
  [0.64, 0.0, 1.18, 0.23],
  [1, 0.0, 1.18, 0.2],
];
const LEFT_HAND_KEYS: readonly [number, number, number, number][] = [
  [0, 0.24, 1.02, 0.16],
  [0.15, 0.18, 1.2, 0.3],
  [0.5, 0.16, 1.2, 0.3],
  [0.66, 0.2, 1.04, 0.2],
  [1, 0.24, 0.98, 0.12],
];

function smooth(t: number): number {
  const x = THREE.MathUtils.clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
}

function sampleKeyframes(
  keys: readonly [number, number, number, number][],
  q: number,
  out: THREE.Vector3,
): THREE.Vector3 {
  const t = THREE.MathUtils.clamp(q, 0, 1);
  for (let i = 1; i < keys.length; i++) {
    const b = keys[i]!;
    if (t <= b[0]) {
      const a = keys[i - 1]!;
      const u = smooth((t - a[0]) / Math.max(1e-5, b[0] - a[0]));
      out.set(
        THREE.MathUtils.lerp(a[1], b[1], u),
        THREE.MathUtils.lerp(a[2], b[2], u),
        THREE.MathUtils.lerp(a[3], b[3], u),
      );
      return out;
    }
  }
  const last = keys[keys.length - 1]!;
  out.set(last[1], last[2], last[3]);
  return out;
}

const targetR = new THREE.Vector3();
const targetL = new THREE.Vector3();
const restR = new THREE.Vector3();
const restL = new THREE.Vector3();
const worldTmp = new THREE.Vector3();
const upperQ = new THREE.Quaternion();
const foreQ = new THREE.Quaternion();
const elbowQ = new THREE.Quaternion();
const handQ = new THREE.Quaternion();
const elbowTarget = new THREE.Vector3();
const POLE_R = new THREE.Vector3(-0.5, -1, 0.2);
const POLE_L = new THREE.Vector3(0.5, -1, 0.2);

function poseArm(
  shoulder: THREE.Object3D,
  elbow: THREE.Object3D,
  hand: THREE.Object3D,
  target: THREE.Vector3,
  pole: THREE.Vector3,
  blend: number,
): void {
  solveArm(shoulder.position, target, pole, ARM.upper, ARM.fore, upperQ, foreQ, elbowTarget);
  shoulder.quaternion.slerp(upperQ, blend);
  elbowQ.copy(upperQ).invert().multiply(foreQ);
  elbow.quaternion.slerp(elbowQ, blend);
  hand.quaternion.slerp(handQ, blend);
}

// Third-person armor fitting: both hands pull a plate from the side, present it,
// then press it into the chest. Runs after poseUpper so it overrides the gun grip.
function poseArmor(av: LocalAvatar, q: number): void {
  const u = av.body.userData as EnemyUserData;
  const blend = av.armorBlend;
  if (blend < 0.001) {
    av.plate.visible = false;
    return;
  }

  // Current grip pose, so the arms ease out of and back into the weapon hold.
  u.upper.updateWorldMatrix(true, true);
  restR.copy(u.upper.worldToLocal(u.handR.getWorldPosition(worldTmp)));
  restL.copy(u.upper.worldToLocal(u.handL.getWorldPosition(worldTmp)));

  sampleKeyframes(PLATE_KEYS, q, targetR);
  sampleKeyframes(LEFT_HAND_KEYS, q, targetL);

  targetR.lerpVectors(restR, targetR, blend);
  targetL.lerpVectors(restL, targetL, blend);
  poseArm(u.armR, u.elbowR, u.handR, targetR, POLE_R, blend);
  poseArm(u.armL, u.elbowL, u.handL, targetL, POLE_L, blend);

  sampleKeyframes(PLATE_KEYS, q, av.plate.position);
  av.plate.visible = blend > 0.03 && q < 0.655;
  av.plate.rotation.set(0.15 * (1 - q), -0.2 * (1 - q), 0.05);
}

export function updateThirdPersonAvatar(dt: number, moving: boolean, sprinting: boolean): void {
  if (!isThirdPerson()) {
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

  syncWeapon(av, equipped);

  const armorProgress = getArmorUseProgress();
  av.armorBlend +=
    ((armorProgress > 0 ? 1 : 0) - av.armorBlend) * (1 - Math.exp(-dt * ARMOR_BLEND_RATE));

  const covered = Math.hypot(player.pos.x - av.lastX, player.pos.z - av.lastZ);
  const teleported = covered > 4;
  const speed = teleported || dt <= 0 ? 0 : covered / dt;
  av.lastX = player.pos.x;
  av.lastZ = player.pos.z;

  g.visible = true;
  g.position.set(player.pos.x, player.pos.y - player.stanceHeight, player.pos.z);
  g.rotation.y = player.yaw + Math.PI; // model faces +Z; player forward is -Z at yaw 0
  body.scale.x = getWeaponHandSide(); // mirror the whole rig when the weapon is in the left hand

  // Detected from the ammo change so every firing path (single, auto, dual) shows the kick.
  const ammo = game.weapon.ammo;
  if (!unarmed && !holdingKnife && av.lastAmmo >= 0 && ammo < av.lastAmmo) triggerLocalShot(av);
  av.lastAmmo = ammo;

  const attacking = game.weapon.knifeAttack !== null;
  if (attacking && !av.wasAttacking) av.knifeSwing = KNIFE_SWING_TIME;
  av.wasAttacking = attacking;

  u.sinceShot += dt;
  u.recoilT -= dt;
  u.flashT -= dt;

  const adsT = getAds();
  const aiming = adsT > 0.15 || input.mouseDown || game.weapon.recoil > 0.05;
  const proneAim = player.stance === 'prone' && !unarmed && !holdingKnife;
  const aimTarget =
    unarmed || holdingKnife || sprinting || player.sliding ? 0 : proneAim || aiming ? 1 : 0.55;
  const reloadDrop = (game.weapon.reloading || game.weapon.switching ? 0.5 : 0) + av.armorBlend;
  u.aimBlend += (Math.max(0, aimTarget - reloadDrop) - u.aimBlend) * (1 - Math.exp(-dt * 8));

  // Both hands are busy with the plate during the armor animation.
  u.gun.visible = !holdingKnife && !unarmed && av.armorBlend < 0.35;
  av.knife.visible = holdingKnife && av.armorBlend < 0.35;

  animateWalk(body, dt, moving ? speed : 0, Infinity);

  const pitch = player.pitch;
  const eyeY = player.stance === 'prone' ? 0.58 : player.stance === 'crouching' ? 1.02 : EYE_HEIGHT;
  // The prone body is rotated forward, so aim in its local frame rises by that angle.
  const localPitch = pitch + av.proneBlend * PRONE_BODY_ANGLE;
  const aim = new THREE.Vector3(
    0,
    eyeY + AIM_DISTANCE * Math.sin(localPitch),
    AIM_DISTANCE * Math.cos(localPitch),
  );
  const knifeReach = holdingKnife
    ? Math.sin((av.knifeSwing / KNIFE_SWING_TIME) * Math.PI)
    : undefined;
  poseUpper(body, dt, aim, knifeReach, { aimPitchMin: -1.6, aimPitchMax: 1.6 });
  av.knifeSwing = Math.max(0, av.knifeSwing - dt);

  updateLimbPose(av, dt);
  poseArmor(av, armorProgress);

  u.muzzleFlash.visible = u.flashT > 0;
  if (u.muzzleFlash.visible) u.muzzleFlash.scale.setScalar(0.8 + Math.random() * 0.4);
}

// Hide the body immediately when the camera returns to first person, so it never
// flashes across the view on the frame of the switch.
onViewModeChange((mode) => {
  if (mode === 'fpp') hideThirdPersonAvatar();
});
