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
import { DOWNED_SPEED_MUL, TEAM_COLORS } from './protocol.ts';
import type { PoseState, TeamId } from './protocol.ts';
import { getWeaponSprintMultiplier, WEAPONS, type WeaponKey } from '../weapons/definitions.ts';
import type { CharacterBody } from '../world/character-collision.ts';
import { shatterGlassAt } from '../entities/glass.ts';
import { applyTraversalPose } from '../systems/traversal-pose.ts';
import type { TraversalKind } from '../systems/traversal.ts';
import { DEFAULT_SKIN, type SkinKey } from '../skins/definitions.ts';
import { applyDownedPose, applyRevivePose } from '../systems/downed-pose.ts';
import { castImpactRay, getImpactTargets } from '../core/raycaster.ts';
import { getExecutionActor, poseExecutionActor } from '../systems/execution-coordinator.ts';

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
const TRAVERSAL_BLEND_RATE = 20;
const TRAVERSAL_MAX_LEAD = 0.08; // local progress may run at most this far ahead of the snapshot
const WINDOW_BREAK_T = 0.25;
const WINDOW_BREAK_REACH = 0.6;
const DOWNED_BLEND_RATE = 6;
const ACTION_BLEND_RATE = 8;
const TAG_NEAR_DISTANCE = 4;
const tagOrigin = new THREE.Vector3();
const tagDirection = new THREE.Vector3();

interface Snapshot {
  t: number; // arrival time, seconds (performance.now() / 1000)
  s: PoseState;
}

export interface Avatar {
  id: string;
  name: string;
  skin: SkinKey;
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
  traversalBlend: number;
  traversalKind: TraversalKind | null; // last (or current) traversal kind, kept while fading out
  traversalT: number; // locally advanced progress 0..1, never decreases within a move
  traversalRate: number; // progress per second, estimated from consecutive snapshots
  traversalShattered: boolean;
  /** Knocked down (bomb mode): from the relayed pose or the host's downed/revived messages. */
  downed: boolean;
  downedBlend: number;
  /** Hold action (revive / plant / defuse) animation weight and clock. */
  actionBlend: number;
  animTime: number;
}

export interface RosterEntry {
  id: string;
  name: string;
  team: TeamId;
  skin?: SkinKey;
}

const avatars = new Map<string, Avatar>();

// Team colors are rendered relative to the local viewer: teammates are always BLUE and
// enemies are always RED, regardless of the host-assigned team id.
const ALLY_COLOR = TEAM_COLORS[1];
const ENEMY_COLOR = TEAM_COLORS[0];
let viewerTeam: TeamId | undefined;
// Free for all: every other player is an enemy whatever team id the host assigned.
let ffaMode = false;

const now = (): number => performance.now() / 1000;

const isWeaponKey = (key: string): key is WeaponKey => Object.hasOwn(WEAPONS, key);

function isFriendly(team: TeamId): boolean {
  return !ffaMode && viewerTeam !== undefined && team === viewerTeam;
}

/**
 * FFA rooms render every other player as an ENEMY (red tint, depth-tested ENEMY tag). Call when
 * the match starts (lobby.config.mode === 'ffa'); clearAvatars() turns it back off.
 */
export function setFfaMode(on: boolean): void {
  ffaMode = on;
  for (const avatar of avatars.values()) applyAvatarStyle(avatar, isFriendly(avatar.team));
}

export function isFfaMode(): boolean {
  return ffaMode;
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
  sprite.visible = false;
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
  if (av.skin === DEFAULT_SKIN) {
    for (const material of getEnemyRenderResources(av.body).hitMaterials) {
      if (material.map) material.color.copy(tint);
    }
    for (const eye of u.eyes) eye.material.color.copy(teamColor);
  } else {
    const markers = av.body.userData.teamMarkers as THREE.MeshStandardMaterial[] | undefined;
    for (const marker of markers ?? []) marker.color.copy(teamColor);
  }

  if (av.tag.userData.friendly !== friendly) {
    av.group.remove(av.tag);
    av.tag.material.map?.dispose();
    av.tag.material.dispose();
    av.tag = makeTag(av.name, friendly);
    av.tag.userData.friendly = friendly;
    av.group.add(av.tag);
  }
  // Neither team's tags should reveal players through cover.
  av.tag.material.depthTest = true;
  av.tag.renderOrder = 0;
}

function createAvatar(info: RosterEntry): Avatar {
  // buildEnemyModel() creates fresh materials per call, so tinting never leaks into solo enemies
  const body = buildEnemyModel(info.skin ?? DEFAULT_SKIN);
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
    skin: info.skin ?? DEFAULT_SKIN,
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
    traversalBlend: 0,
    traversalKind: null,
    traversalT: 0,
    traversalRate: 0,
    traversalShattered: false,
    downed: false,
    downedBlend: 0,
    actionBlend: 0,
    animTime: 0,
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
    existing.skin === (info.skin ?? DEFAULT_SKIN) &&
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
  ffaMode = false;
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
    // The host strips the client's copy and only sets `downed` while knocked down.
    av.downed = s.downed === true;
  }
}

export function setAvatarDead(id: string, dead: boolean): void {
  const av = avatars.get(id);
  if (!av) return;
  av.dead = dead;
  av.group.visible = !dead && av.hasPose;
  if (dead) {
    av.downed = false;
    av.downedBlend = 0;
    av.actionBlend = 0;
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
  av.sprinting = false;
  av.crouchBlend = 0;
  av.proneBlend = 0;
  av.slideBlend = 0;
  av.lastWeapon = weapon;
  av.knifeSwing = 0;
  av.firingHand = undefined;
  av.traversalBlend = 0;
  av.traversalKind = null;
  av.traversalT = 0;
  av.traversalRate = 0;
  av.traversalShattered = false;
  av.downed = false;
  av.downedBlend = 0;
  av.actionBlend = 0;
  av.body.position.set(0, 0, 0);
  av.body.rotation.set(0, 0, 0);
  av.body.scale.set(1, 1, 1);
  const rig = av.body.userData as EnemyUserData;
  rig.upper.position.set(0, 0, 0);
  rig.upper.rotation.set(0, 0, 0);
  rig.hips.position.set(0, 0, 0);
  rig.hips.rotation.set(0, 0, 0);
  for (const joint of [rig.legL, rig.legR, rig.kneeL, rig.kneeR, rig.footL, rig.footR]) {
    joint.rotation.set(0, 0, 0);
  }
  rig.walkW = 0;
  av.group.visible = true;
  av.tag.visible = false;
}

/**
 * Mirrors the host's downed / revived messages (the relayed pose also carries `downed`, this
 * keeps the avatar right between pose snapshots). Downed avatars stay hittable.
 */
export function setAvatarDowned(id: string, downed: boolean): void {
  const av = avatars.get(id);
  if (!av || av.dead) return;
  av.downed = downed;
}

export function isAvatarDowned(id: string): boolean {
  return avatars.get(id)?.downed === true;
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

// Live avatars for the minimap (position group, team, alive/visible, knocked down).
export function getAvatarList(): {
  id: string;
  group: THREE.Group;
  team: TeamId;
  alive: boolean;
  downed: boolean;
}[] {
  return [...avatars.values()].map((a) => ({
    id: a.id,
    group: a.group,
    team: a.team,
    alive: !a.dead && a.group.visible,
    downed: !a.dead && a.downed,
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
      height: Math.max(
        0.65,
        (1.8 - av.crouchBlend * 0.55 - av.proneBlend * 1.15) * (1 - av.traversalBlend * 0.5),
      ),
    });
  }
  return bodies;
}

export function getAvatarTeam(id: string): TeamId | undefined {
  return avatars.get(id)?.team;
}

// Meshes of living, visible avatars (raycast targets; each carries userData.playerId + zone).
// Downed avatars are included so enemies can finish them off.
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
  const ta = pa.traversal;
  const tb = pb.traversal;
  const traversal =
    ta && tb && ta.kind === tb.kind
      ? { kind: tb.kind, t: ta.t + (tb.t - ta.t) * k }
      : near.traversal;
  return {
    x: pa.x + (pb.x - pa.x) * k,
    y: pa.y + (pb.y - pa.y) * k,
    z: pa.z + (pb.z - pa.z) * k,
    yaw: lerpAngle(pa.yaw, pb.yaw, k),
    pitch: pa.pitch + (pb.pitch - pa.pitch) * k,
    ...(pa.eyeHeight !== undefined && pb.eyeHeight !== undefined
      ? { eyeHeight: pa.eyeHeight + (pb.eyeHeight - pa.eyeHeight) * k }
      : near.eyeHeight !== undefined
        ? { eyeHeight: near.eyeHeight }
        : {}),
    moving: near.moving,
    sprinting: near.sprinting,
    crouched: near.crouched,
    prone: near.prone,
    sliding: near.sliding,
    weapon: near.weapon,
    ...(near.customization ? { customization: near.customization } : {}),
    ...(near.view ? { view: near.view } : {}),
    ...(traversal ? { traversal } : {}),
    ...(near.downed ? { downed: true } : {}),
    ...(near.action ? { action: near.action } : {}),
  };
}

/** The same interpolated pose used to render a remote avatar. */
export function getAvatarPose(id: string): PoseState | null {
  const avatar = avatars.get(id);
  return avatar ? sample(avatar, now() - INTERP_DELAY) : null;
}

// Progress rate (1/s) of the traversal between the two newest snapshots that bracket `rt`.
function traversalRateOf(av: Avatar): number {
  const [a, b] = av.buffer;
  if (!a?.s.traversal || !b?.s.traversal || a.s.traversal.kind !== b.s.traversal.kind) return 0;
  const dt = b.t - a.t;
  return dt > 1e-3 ? Math.max(0, (b.s.traversal.t - a.s.traversal.t) / dt) : 0;
}

// Smoothly advance the locally played traversal progress between (and past) snapshots.
function advanceTraversal(av: Avatar, pose: PoseState | null, dt: number): void {
  const tr = pose?.traversal;
  if (!tr) {
    av.traversalRate = 0;
    av.traversalShattered = false;
    return;
  }
  const rate = traversalRateOf(av);
  if (rate > 0) av.traversalRate = rate;
  if (av.traversalKind !== tr.kind || av.traversalBlend < 0.001) {
    av.traversalKind = tr.kind;
    av.traversalT = tr.t;
    av.traversalShattered = false;
  } else {
    const ahead = Math.min(av.traversalT + av.traversalRate * dt, tr.t + TRAVERSAL_MAX_LEAD);
    av.traversalT = Math.max(av.traversalT, tr.t, ahead);
  }
  av.traversalT = Math.min(1, av.traversalT);
}

function breakWindowIfReached(av: Avatar, yaw: number): void {
  if (av.traversalKind !== 'window' || av.traversalShattered || av.traversalT <= WINDOW_BREAK_T)
    return;
  av.traversalShattered = true;
  const dir = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
  const p = av.group.position;
  shatterGlassAt(
    p.x + dir.x * WINDOW_BREAK_REACH,
    p.y + 1.2,
    p.z + dir.z * WINDOW_BREAK_REACH,
    dir,
  );
}

export function updateAvatars(dt: number): void {
  const rt = now() - INTERP_DELAY;
  for (const av of avatars.values()) {
    const g = av.group;
    const execution = getExecutionActor(av.id);
    if (av.dead && !execution) {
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
        !pose.moving || pose.sliding || pose.traversal
          ? 0
          : pose.sprinting
            ? sprintSpeed
            : av.downed
              ? WALK_SPEED * DOWNED_SPEED_MUL
              : pose.prone
                ? WALK_SPEED * 0.35
                : pose.crouched
                  ? WALK_SPEED * 0.68
                  : WALK_SPEED;
      av.sprinting = pose.sprinting;
      av.lastWeapon = pose.weapon;
    }
    if (execution) g.visible = true;
    if (!g.visible) continue;

    const body = av.body;
    av.animTime += dt;
    const holdAction = !av.downed && pose?.action !== undefined;
    av.downedBlend +=
      ((av.downed ? 1 : 0) - av.downedBlend) * (1 - Math.exp(-dt * DOWNED_BLEND_RATE));
    av.actionBlend +=
      ((holdAction ? 1 : 0) - av.actionBlend) * (1 - Math.exp(-dt * ACTION_BLEND_RATE));
    if (!av.downed && av.downedBlend < 0.001) av.downedBlend = 0;
    if (!holdAction && av.actionBlend < 0.001) av.actionBlend = 0;
    // Downed or busy with a hold action: the weapon is put away.
    const handsBusy = av.downed || holdAction;
    advanceTraversal(av, pose, dt);
    const traversing = pose?.traversal !== undefined;
    av.traversalBlend +=
      ((traversing ? 1 : 0) - av.traversalBlend) * (1 - Math.exp(-dt * TRAVERSAL_BLEND_RATE));
    if (!traversing && av.traversalBlend < 0.001) av.traversalBlend = 0;
    av.crouchBlend += ((pose?.crouched ? 1 : 0) - av.crouchBlend) * (1 - Math.exp(-dt * 9));
    av.proneBlend += ((pose?.prone || av.downed ? 1 : 0) - av.proneBlend) * (1 - Math.exp(-dt * 7));
    av.slideBlend += ((pose?.sliding ? 1 : 0) - av.slideBlend) * (1 - Math.exp(-dt * 14));
    const crouchPose = av.crouchBlend * (1 - av.slideBlend);
    const slidePose = av.slideBlend;
    body.scale.y = 1 - av.proneBlend * 0.04;
    body.rotation.x = av.proneBlend * PRONE_BODY_ANGLE;
    body.position.y = av.proneBlend * PRONE_BODY_LIFT;
    av.tag.position.y =
      2.25 -
      crouchPose * 0.55 -
      slidePose * 0.85 -
      av.proneBlend * 0.95 -
      av.actionBlend * (1 - av.proneBlend) * 0.6;
    const u = body.userData as EnemyUserData;
    const unarmed = av.lastWeapon === 'unarmed';
    const holdingKnife = av.lastWeapon === 'knife';
    u.gun.visible = !unarmed && !holdingKnife && !handsBusy;
    if (!execution && !holdingKnife && isWeaponKey(av.lastWeapon) && av.lastWeapon !== 'knife') {
      displayHeldFirearm(u.gun, av.lastWeapon, pose?.customization);
      if (av.lastWeapon === 'elites' && u.flashT > 0 && av.firingHand) {
        selectWorldPistolMuzzle(u.gun, av.firingHand);
      }
    }
    av.knife.visible = holdingKnife && !handsBusy;
    u.sinceShot += dt;
    u.recoilT -= dt;
    u.flashT -= dt;
    // shouldered rifle unless sprinting (low ready)
    const aimTarget =
      unarmed || holdingKnife || av.sprinting || pose?.sliding || traversing || handsBusy ? 0 : 1;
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
    // Special poses offset the torso around the waist. Rebuild the base pose every frame.
    u.upper.position.set(0, u.hips.position.y + crouchPose * 0.02, 0);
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

    if (av.traversalKind && av.traversalBlend > 0) {
      applyTraversalPose(u, av.traversalKind, av.traversalT, av.traversalBlend);
    }
    if (pose && traversing) breakWindowIfReached(av, pose.yaw);
    // Knock-down / revive poses override the stance and aim posing above.
    applyDownedPose(u, body, av.downedBlend, av.animTime, av.speed > 0 ? 1 : 0);
    if (av.actionBlend > 0) applyRevivePose(u, body, av.actionBlend, av.animTime, pose?.action);

    if (execution) {
      g.position.copy(execution.position);
      g.rotation.y = execution.yaw + Math.PI;
      body.rotation.set(0, 0, 0);
      body.rotation.x = execution.bodyPitch;
      body.position.set(0, 0, 0);
      body.scale.set(1, 1, 1);
      u.gun.visible = execution.pistolVisible;
      av.knife.visible = execution.role === 'attacker' && execution.style === 'knife';
      if (u.gun.visible) displayHeldFirearm(u.gun, 'pistol');
      poseExecutionActor(u, execution);
    }

    u.muzzleFlash.visible = execution ? execution.pistolFlash : u.flashT > 0;
    if (u.muzzleFlash.visible) u.muzzleFlash.scale.setScalar(0.8 + Math.random() * 0.4);

    if (av.hitFlash > 0) {
      av.hitFlash -= dt;
      const intensity = Math.max(0, av.hitFlash / HIT_FLASH_TIME);
      setEnemyHitFlash(body, intensity);
    }
  }
  camera.getWorldPosition(tagOrigin);
  camera.getWorldDirection(tagDirection);
  scene.updateMatrixWorld(true);
  const hit = castImpactRay(
    tagOrigin,
    tagDirection,
    getImpactTargets(getAvatarHitMeshes()),
    camera.far,
  );
  const aimedId: unknown = hit?.object.userData.playerId;
  for (const av of avatars.values()) {
    av.tag.visible =
      !av.dead &&
      av.group.visible &&
      (av.group.position.distanceToSquared(tagOrigin) <= TAG_NEAR_DISTANCE ** 2 ||
        av.id === aimedId);
  }
}
