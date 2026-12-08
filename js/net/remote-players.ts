import * as THREE from 'three';
import { scene, camera } from '../core/scene.ts';
import {
  buildEnemyModel,
  disposeEnemyModel,
  getEnemyRenderResources,
  setEnemyHitFlash,
} from '../models/characters/enemy.ts';
import { buildKnife } from '../models/weapons/knife.ts';
import { displayHeldFirearm, selectWorldPistolMuzzle } from '../models/weapons/firearms.ts';
import type { FiringHand } from '../weapons/types.ts';
import {
  animateWalk,
  poseUpper,
  triggerShotFx,
  PRONE_BODY_ANGLE,
  PRONE_BODY_LIFT,
  type EnemyUserData,
} from '../systems/enemy-ai.ts';
import { sounds } from '../audio/sounds.ts';
import { toListenerSpace } from '../audio/spatial.ts';
import { TEAM_COLORS } from './protocol.ts';
import type { PoseState, TeamId } from './protocol.ts';
import { getWeaponSprintMultiplier, WEAPONS, type WeaponKey } from '../weapons/definitions.ts';
import type { CharacterBody } from '../world/character-collision.ts';

// One avatar per remote player. Poses arrive at ~20 Hz and are rendered INTERP_DELAY seconds
// in the past so there are normally two snapshots to interpolate between.
const INTERP_DELAY = 0.1;
const MAX_BUFFER = 24;
const WALK_SPEED = 5;
const SPRINT_SPEED = 8;
const EYE_HEIGHT = 1.55;
const AIM_DISTANCE = 10;
const HIT_FLASH_TIME = 0.1;
const FLASH_TIME = 0.06;
const RECOIL_TIME = 0.12;

interface Snapshot {
  t: number; // arrival time, seconds (performance.now() / 1000)
  s: PoseState;
}

export interface Avatar {
  id: string;
  name: string;
  team: TeamId; // actual team assigned by the host
  friendly: boolean; // how this avatar is rendered to the local viewer
  group: THREE.Group;
  body: THREE.Group;
  knife: THREE.Group;
  knifeSwing: number;
  firingHand?: FiringHand;
  tag: THREE.Sprite;
  buffer: Snapshot[];
  hasPose: boolean;
  dead: boolean;
  hitFlash: number;
  speed: number;
  sprinting: boolean;
  crouchBlend: number;
  proneBlend: number;
  slideBlend: number;
  lastWeapon: string;
}

export interface RosterEntry {
  id: string;
  name: string;
  team: TeamId;
}

const avatars = new Map<string, Avatar>();

// Team colors are rendered relative to the local viewer: teammates are always BLUE and
// enemies are always RED, regardless of the host-assigned team id.
const ALLY_COLOR = TEAM_COLORS[1];
const ENEMY_COLOR = TEAM_COLORS[0];
let viewerTeam: TeamId | undefined;

const now = (): number => performance.now() / 1000;

const isWeaponKey = (key: string): key is WeaponKey => Object.hasOwn(WEAPONS, key);

function isFriendly(team: TeamId): boolean {
  return viewerTeam !== undefined && team === viewerTeam;
}

function makeTag(name: string, friendly: boolean): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const color = '#' + (friendly ? ALLY_COLOR : ENEMY_COLOR).toString(16).padStart(6, '0');
  if (ctx) {
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(0, 0, 256, 64);
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, 256, 6);
    ctx.font = 'bold 26px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    const label = name.length > 16 ? name.slice(0, 15) + '…' : name;
    ctx.fillText(label, 128, 28);
    ctx.font = 'bold 16px sans-serif';
    ctx.fillStyle = color;
    ctx.fillText(friendly ? 'TEAMMATE' : 'ENEMY', 128, 50);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, fog: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(1.2, 0.3, 1);
  sprite.position.set(0, 2.25, 0);
  return sprite;
}

function applyAvatarStyle(av: Avatar, friendly: boolean): void {
  av.friendly = friendly;
  const color = friendly ? ALLY_COLOR : ENEMY_COLOR;
  const teamColor = new THREE.Color(color);
  const tint = new THREE.Color(0xffffff).lerp(teamColor, 0.65);
  const u = av.body.userData as EnemyUserData;
  for (const material of getEnemyRenderResources(av.body).hitMaterials) {
    if (material.map) material.color.copy(tint);
  }
  for (const eye of u.eyes) eye.material.color.copy(teamColor);

  if (av.tag.userData.friendly !== friendly) {
    av.group.remove(av.tag);
    av.tag.material.map?.dispose();
    av.tag.material.dispose();
    av.tag = makeTag(av.name, friendly);
    av.tag.userData.friendly = friendly;
    av.group.add(av.tag);
  }
  // Teammate tags stay visible through geometry; enemy tags are depth-tested.
  av.tag.material.depthTest = !friendly;
  av.tag.renderOrder = friendly ? 1000 : 0;
}

function createAvatar(info: RosterEntry): Avatar {
  // buildEnemyModel() creates fresh materials per call, so tinting never leaks into solo enemies
  const body = buildEnemyModel();
  const group = new THREE.Group();
  group.add(body);
  const u = body.userData as EnemyUserData;

  group.traverse((child: THREE.Object3D) => {
    child.userData.playerId = info.id; // every node; meshes are what the raycaster sees
  });

  const knife = new THREE.Group();
  const knifeModel = buildKnife();
  knifeModel.rotation.y = Math.PI;
  knifeModel.position.z = 0.025;
  knife.add(knifeModel);
  knife.visible = false;
  // The hand mesh is scaled into a palm shape. Cancel its scale at the grip.
  knife.scale.set(1 / u.handR.scale.x, 1 / u.handR.scale.y, 1 / u.handR.scale.z);
  u.handR.add(knife);

  const tag = makeTag(info.name, isFriendly(info.team));
  group.add(tag);
  group.visible = false;
  scene.add(group);

  // fields createEnemy() initialises for solo enemies; poseUpper/animateWalk read them (undefined -> NaN -> invisible head)
  u.headYaw = 0;
  u.headPitch = 0;
  u.holdT = 0;
  u.engaged = false;
  u.stepTimer = 0;
  u.baseY = 0;
  u.hitFlash = 0;
  u.radius = 0.5;
  u.aimBlend = 1;
  u.walkW = 0;
  u.walkPhase = 0;
  u.sinceShot = 99;
  u.recoilT = 0;
  u.flashT = 0;
  u.muzzleFlash.visible = false;

  const av: Avatar = {
    id: info.id,
    name: info.name,
    team: info.team,
    friendly: isFriendly(info.team),
    group,
    body,
    knife,
    knifeSwing: 0,
    tag,
    buffer: [],
    hasPose: false,
    dead: false,
    hitFlash: 0,
    speed: 0,
    sprinting: false,
    crouchBlend: 0,
    proneBlend: 0,
    slideBlend: 0,
    lastWeapon: 'pistol',
  };
  tag.userData.friendly = av.friendly;
  applyAvatarStyle(av, av.friendly);
  return av;
}

function disposeAvatar(av: Avatar): void {
  scene.remove(av.group);
  disposeEnemyModel(av.body);
  av.knife.traverse((child) => {
    if (child instanceof THREE.Mesh) child.geometry.dispose();
  });
  av.tag.material.map?.dispose();
  av.tag.material.dispose();
}

export function ensureAvatar(info: RosterEntry): Avatar {
  const existing = avatars.get(info.id);
  const friendly = isFriendly(info.team);
  if (
    existing &&
    existing.team === info.team &&
    existing.name === info.name &&
    existing.friendly === friendly
  ) {
    return existing;
  }
  if (existing) removeAvatar(info.id); // team / name / relation changed: rebuild (tint + tag)
  const av = createAvatar(info);
  avatars.set(info.id, av);
  return av;
}

export function removeAvatar(id: string): void {
  const av = avatars.get(id);
  if (!av) return;
  disposeAvatar(av);
  avatars.delete(id);
}

export function clearAvatars(): void {
  for (const id of [...avatars.keys()]) removeAvatar(id);
  viewerTeam = undefined;
}

// Create avatars for new players, drop the ones that left (`myId` is never given an avatar).
export function syncRoster(roster: readonly RosterEntry[], myId: string): void {
  const me = roster.find((p) => p.id === myId);
  if (me) viewerTeam = me.team;
  const keep = new Set<string>();
  for (const p of roster) {
    if (p.id === myId) continue;
    keep.add(p.id);
    ensureAvatar(p);
  }
  for (const id of [...avatars.keys()]) if (!keep.has(id)) removeAvatar(id);
}

export function pushPoses(poses: Record<string, PoseState>): void {
  const t = now();
  for (const id of Object.keys(poses)) {
    const av = avatars.get(id);
    const s = poses[id];
    if (!av || !s || av.dead) continue;
    av.buffer.push({ t, s });
    if (av.buffer.length > MAX_BUFFER) av.buffer.shift();
  }
}

export function setAvatarDead(id: string, dead: boolean): void {
  const av = avatars.get(id);
  if (!av) return;
  av.dead = dead;
  av.group.visible = !dead && av.hasPose;
  if (dead) {
    av.buffer.length = 0;
    av.hitFlash = 0;
    setEnemyHitFlash(av.body, 0);
  }
}

export function teleportAvatar(
  id: string,
  x: number,
  y: number,
  z: number,
  yaw: number,
  weapon: WeaponKey = 'pistol',
): void {
  const av = avatars.get(id);
  if (!av) return;
  av.dead = false;
  av.buffer.length = 0;
  av.hasPose = true;
  av.group.position.set(x, y, z);
  av.group.rotation.y = yaw + Math.PI;
  av.speed = 0;
  av.lastWeapon = weapon;
  av.knifeSwing = 0;
  av.firingHand = undefined;
  av.group.visible = true;
}

export function avatarShot(id: string, weapon: string, hand?: FiringHand): void {
  const av = avatars.get(id);
  if (!av || av.dead || !av.group.visible) return;
  const position = toListenerSpace(av.group.position);
  if (weapon === 'knife') {
    av.knifeSwing = 0.3;
    if (av.group.position.distanceTo(camera.position) < 12) WEAPONS.knife.sound(position);
    return;
  }
  triggerShotFx(av.body);
  av.group.userData.lastShotAt = now(); // minimap reveal
  if (weapon === 'elites') av.firingHand = hand ?? (av.firingHand === 'right' ? 'left' : 'right');
  const u = av.body.userData as EnemyUserData;
  u.flashT = FLASH_TIME;
  u.recoilT = RECOIL_TIME;
  if (av.group.position.distanceTo(camera.position) < 45) {
    if (isWeaponKey(weapon)) WEAPONS[weapon].sound(position);
    else sounds.enemyShot(position);
  }
}

export function avatarDamaged(id: string): void {
  const av = avatars.get(id);
  if (av) av.hitFlash = HIT_FLASH_TIME;
}

export function getAvatarPosition(id: string): THREE.Vector3 | undefined {
  return avatars.get(id)?.group.position;
}

export function getAvatar(id: string): Avatar | undefined {
  return avatars.get(id);
}

export function setTeammateTagsVisible(myTeam: TeamId): void {
  viewerTeam = myTeam;
  for (const avatar of avatars.values()) applyAvatarStyle(avatar, isFriendly(avatar.team));
}

export function getAvatarWeapon(id: string): WeaponKey | null {
  const weapon = avatars.get(id)?.lastWeapon;
  return weapon && isWeaponKey(weapon) ? weapon : null;
}

// Live avatars for the minimap (position group, team, alive/visible).
export function getAvatarList(): { group: THREE.Group; team: TeamId; alive: boolean }[] {
  return [...avatars.values()].map((a) => ({
    group: a.group,
    team: a.team,
    alive: !a.dead && a.group.visible,
  }));
}

export function getAvatarColliders(): CharacterBody[] {
  const bodies: CharacterBody[] = [];
  for (const av of avatars.values()) {
    if (av.dead || !av.group.visible) continue;
    const proneOffset = av.proneBlend * 0.7;
    bodies.push({
      x: av.group.position.x + Math.sin(av.group.rotation.y) * proneOffset,
      y: av.group.position.y,
      z: av.group.position.z + Math.cos(av.group.rotation.y) * proneOffset,
      radius: 0.5 + av.proneBlend * 0.35,
      height: Math.max(0.65, 1.8 - av.crouchBlend * 0.55 - av.proneBlend * 1.15),
    });
  }
  return bodies;
}

export function getAvatarTeam(id: string): TeamId | undefined {
  return avatars.get(id)?.team;
}

// Meshes of living, visible avatars (raycast targets; each carries userData.playerId + zone).
export function getAvatarHitMeshes(): THREE.Mesh[] {
  const out: THREE.Mesh[] = [];
  for (const av of avatars.values()) {
    if (av.dead || !av.group.visible) continue;
    av.group.traverseVisible((child: THREE.Object3D) => {
      if ((child as THREE.Mesh).isMesh && child.userData.playerId === av.id)
        out.push(child as THREE.Mesh);
    });
  }
  return out;
}

const lerpAngle = (a: number, b: number, t: number): number => {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  else if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
};

// Pose at render time `rt`, interpolated between the two bracketing snapshots.
function sample(av: Avatar, rt: number): PoseState | null {
  const buf = av.buffer;
  if (buf.length === 0) return null;
  while (buf.length > 2 && buf[1]!.t <= rt) buf.shift();
  const a = buf[0]!;
  const b = buf[1];
  if (!b || rt <= a.t) return a.s;
  if (rt >= b.t) return b.s;
  const k = (rt - a.t) / (b.t - a.t);
  const pa = a.s;
  const pb = b.s;
  const near = k < 0.5 ? pa : pb;
  return {
    x: pa.x + (pb.x - pa.x) * k,
    y: pa.y + (pb.y - pa.y) * k,
    z: pa.z + (pb.z - pa.z) * k,
    yaw: lerpAngle(pa.yaw, pb.yaw, k),
    pitch: pa.pitch + (pb.pitch - pa.pitch) * k,
    moving: near.moving,
    sprinting: near.sprinting,
    crouched: near.crouched,
    prone: near.prone,
    sliding: near.sliding,
    weapon: near.weapon,
  };
}

export function updateAvatars(dt: number): void {
  const rt = now() - INTERP_DELAY;
  for (const av of avatars.values()) {
    const g = av.group;
    if (av.dead) {
      g.visible = false;
      continue;
    }
    const pose = sample(av, rt);
    if (pose) {
      if (!av.hasPose) {
        av.hasPose = true;
        g.position.set(pose.x, pose.y, pose.z);
      }
      g.visible = true;
      g.position.set(pose.x, pose.y, pose.z);
      g.rotation.y = pose.yaw + Math.PI; // model faces +Z, the player's forward is -Z at yaw 0
      const sprintSpeed =
        SPRINT_SPEED *
        (isWeaponKey(pose.weapon) ? getWeaponSprintMultiplier(WEAPONS[pose.weapon].weight) : 1);
      av.speed =
        !pose.moving || pose.sliding
          ? 0
          : pose.sprinting
            ? sprintSpeed
            : pose.prone
              ? WALK_SPEED * 0.35
              : pose.crouched
                ? WALK_SPEED * 0.68
                : WALK_SPEED;
      av.sprinting = pose.sprinting;
      av.lastWeapon = pose.weapon;
    }
    if (!g.visible) continue;

    const body = av.body;
    av.crouchBlend += ((pose?.crouched ? 1 : 0) - av.crouchBlend) * (1 - Math.exp(-dt * 9));
    av.proneBlend += ((pose?.prone ? 1 : 0) - av.proneBlend) * (1 - Math.exp(-dt * 7));
    av.slideBlend += ((pose?.sliding ? 1 : 0) - av.slideBlend) * (1 - Math.exp(-dt * 14));
    const crouchPose = av.crouchBlend * (1 - av.slideBlend);
    const slidePose = av.slideBlend;
    body.scale.y = 1 - av.proneBlend * 0.04;
    body.rotation.x = av.proneBlend * PRONE_BODY_ANGLE;
    body.position.y = av.proneBlend * PRONE_BODY_LIFT;
    av.tag.position.y = 2.25 - crouchPose * 0.55 - slidePose * 0.85 - av.proneBlend * 0.95;
    const u = body.userData as EnemyUserData;
    const unarmed = av.lastWeapon === 'unarmed';
    const holdingKnife = av.lastWeapon === 'knife';
    u.gun.visible = !unarmed && !holdingKnife;
    if (!holdingKnife && isWeaponKey(av.lastWeapon) && av.lastWeapon !== 'knife') {
      displayHeldFirearm(u.gun, av.lastWeapon);
      if (av.lastWeapon === 'elites' && u.flashT > 0 && av.firingHand) {
        selectWorldPistolMuzzle(u.gun, av.firingHand);
      }
    }
    av.knife.visible = holdingKnife;
    u.sinceShot += dt;
    u.recoilT -= dt;
    u.flashT -= dt;
    // shouldered rifle unless sprinting (low ready)
    const aimTarget = unarmed || holdingKnife || av.sprinting || pose?.sliding ? 0 : 1;
    u.aimBlend += (aimTarget - u.aimBlend) * (1 - Math.exp(-dt * 8));

    const dist = g.position.distanceTo(camera.position);
    animateWalk(body, dt, av.speed, dist);

    // aim point in the avatar's own frame, along its look pitch. A prone body is
    // rotated flat, so the local aim pitch includes that rotation.
    const pitch = (pose ? pose.pitch : 0) + av.proneBlend * PRONE_BODY_ANGLE;
    const aim = new THREE.Vector3(
      0,
      (pose?.prone ? 0.58 : pose?.sliding ? 0.78 : pose?.crouched ? 1.02 : EYE_HEIGHT) +
        AIM_DISTANCE * Math.sin(pitch),
      AIM_DISTANCE * Math.cos(pitch),
    );
    const knifeReach = holdingKnife ? Math.sin((av.knifeSwing / 0.3) * Math.PI) : undefined;
    poseUpper(body, dt, aim, knifeReach, { aimPitchMin: -1.6, aimPitchMax: 1.6 });
    av.knifeSwing = Math.max(0, av.knifeSwing - dt);

    // Keep the crouch squat, then blend into a low seated slide with both legs
    // stretched ahead of the player. animateWalk resets these joints each frame.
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

    u.muzzleFlash.visible = u.flashT > 0;
    if (u.muzzleFlash.visible) u.muzzleFlash.scale.setScalar(0.8 + Math.random() * 0.4);

    if (av.hitFlash > 0) {
      av.hitFlash -= dt;
      const intensity = Math.max(0, av.hitFlash / HIT_FLASH_TIME);
      setEnemyHitFlash(body, intensity);
    }
  }
}
