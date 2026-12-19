import * as THREE from 'three';
import { scene } from '../core/scene.ts';
import { player } from '../entities/player.ts';
import { buildEnemyModel, disposeEnemyModel } from '../models/characters/enemy.ts';
import { getProfile } from '../storage/store.ts';
import type { SkinKey } from '../skins/definitions.ts';
import type { EnemyUserData } from './enemy-ai.ts';
import { buildKnife } from '../models/weapons/knife.ts';
import { makePlateGeometry } from '../models/armor-plate.ts';
import type { LocalAvatar } from './third-person-avatar-types.ts';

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

let avatar: LocalAvatar | null = null;
let avatarSkin: SkinKey | null = null;

function createAvatar(): LocalAvatar {
  const body = buildEnemyModel(getProfile().skin);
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
    traversalBlend: 0,
    travKind: 'vault',
    travT: 0,
    travYaw: player.yaw,
    lastX: player.pos.x,
    lastZ: player.pos.z,
    bodyYaw: player.yaw,
    speedSm: 0,
    moveDir: 1,
    phaseDir: 1,
    relSm: 0,
    leanF: 0,
    leanS: 0,
    turnRate: 0,
    yawStable: 0,
    lastYaw: player.yaw,
    sprintBlend: 0,
    adsBlend: 0,
    reloadBlend: 0,
    switchBlend: 0,
    reloadT0: 0,
    kick: 0,
    airTime: 0,
    airBlend: 0,
    riseBlend: 0,
    takeoffBlend: 0,
    landSquash: 0,
    squash: 0,
    wasOnGround: true,
    lastVelY: 0,
    alpha: 1,
    fadeMaterials: collectMaterials(body),
    aimPoint: new THREE.Vector3(),
    downedBlend: 0,
    actionBlend: 0,
    animTime: 0,
  };
}

function collectMaterials(root: THREE.Object3D): THREE.Material[] {
  const set = new Set<THREE.Material>();
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) set.add(m);
  });
  return [...set];
}

export function ensureAvatar(): LocalAvatar {
  const skin = getProfile().skin;
  if (avatar && avatarSkin !== skin) {
    scene.remove(avatar.group);
    disposeEnemyModel(avatar.body);
    avatar = null;
  }
  avatar ??= createAvatar();
  avatarSkin = skin;
  return avatar;
}

export function getAvatar(): LocalAvatar | null {
  return avatar;
}

export function hideThirdPersonAvatar(): void {
  if (avatar) avatar.group.visible = false;
}

/** Fades the avatar (0 hidden, 1 opaque), e.g. when the camera is very close. */
export function setThirdPersonAvatarOpacity(alpha: number): void {
  const a = THREE.MathUtils.clamp(alpha, 0, 1);
  const av = ensureAvatar();
  if (Math.abs(a - av.alpha) < 0.005) return;
  av.alpha = a;
  for (const m of av.fadeMaterials) {
    m.transparent = a < 0.999;
    m.opacity = a;
    m.depthWrite = a >= 0.5;
    m.needsUpdate = true;
  }
}
