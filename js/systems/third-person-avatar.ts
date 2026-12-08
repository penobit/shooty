import * as THREE from 'three';
import { scene } from '../core/scene.ts';
import { player } from '../entities/player.ts';
import { game, getEquippedWeapon } from '../state.ts';
import { buildEnemyModel } from '../models/characters/enemy.ts';
import type { EnemyUserData } from './enemy-ai.ts';
import { animateWalk, poseUpper } from './enemy-ai.ts';
import { displayHeldFirearm } from '../models/weapons/firearms.ts';
import { buildKnife } from '../models/weapons/knife.ts';
import { getWeaponHandSide } from '../models/weapons/weapon-hand.ts';
import { getAds } from './ads.ts';
import { input } from './input.ts';
import { isThirdPerson, onViewModeChange } from './view-mode.ts';

// Local third-person body. It reuses the enemy character rig, but is driven by the
// local player state instead of AI, and is only rendered while the camera is in TPP.

const AIM_DISTANCE = 10;
const EYE_HEIGHT = 1.6;
const RECOIL_TIME = 0.12;
const FLASH_TIME = 0.06;
const KNIFE_SWING_TIME = 0.3;

interface LocalAvatar {
  group: THREE.Group;
  body: THREE.Group;
  knife: THREE.Group;
  lastWeapon: string;
  lastAmmo: number;
  wasAttacking: boolean;
  knifeSwing: number;
  crouchBlend: number;
  proneBlend: number;
  slideBlend: number;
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

  group.visible = false;
  return {
    group,
    body,
    knife,
    lastWeapon: '',
    lastAmmo: -1,
    wasAttacking: false,
    knifeSwing: 0,
    crouchBlend: 0,
    proneBlend: 0,
    slideBlend: 0,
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
  body.rotation.x = av.proneBlend * 1.42;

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
  const aimTarget = unarmed || holdingKnife || sprinting || player.sliding ? 0 : aiming ? 1 : 0.55;
  const reloadDrop = game.weapon.reloading || game.weapon.switching ? 0.5 : 0;
  u.aimBlend += (Math.max(0, aimTarget - reloadDrop) - u.aimBlend) * (1 - Math.exp(-dt * 8));

  animateWalk(body, dt, moving ? speed : 0, Infinity);

  const pitch = player.pitch;
  const eyeY = player.stance === 'prone' ? 0.58 : player.stance === 'crouching' ? 1.02 : EYE_HEIGHT;
  const aim = new THREE.Vector3(
    0,
    eyeY + AIM_DISTANCE * Math.sin(pitch),
    AIM_DISTANCE * Math.cos(pitch),
  );
  const knifeReach = holdingKnife
    ? Math.sin((av.knifeSwing / KNIFE_SWING_TIME) * Math.PI)
    : undefined;
  poseUpper(body, dt, aim, knifeReach);
  av.knifeSwing = Math.max(0, av.knifeSwing - dt);

  updateLimbPose(av, dt);

  u.muzzleFlash.visible = u.flashT > 0;
  if (u.muzzleFlash.visible) u.muzzleFlash.scale.setScalar(0.8 + Math.random() * 0.4);
}

// Hide the body immediately when the camera returns to first person, so it never
// flashes across the view on the frame of the switch.
onViewModeChange((mode) => {
  if (mode === 'fpp') hideThirdPersonAvatar();
});
