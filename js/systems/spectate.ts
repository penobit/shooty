// Bomb mode spectating: after the local player is eliminated (and the death camera finished),
// the camera follows living teammates in third person. Click / right-click / Space cycles the
// target. With no teammate alive it follows any living player, or falls back to a slow overview
// orbit of the arena. Stops when the next round respawns the local player.
import * as THREE from 'three';
import { camera } from '../core/scene.ts';
import { getAvatarList } from '../net/remote-players.ts';
import { mapColliders, getMapHalf } from '../world/map.ts';
import type { PlayerInfo, TeamId } from '../net/protocol.ts';

const FOLLOW_DISTANCE = 3.4;
const FOLLOW_HEIGHT = 1.9;
const LOOK_HEIGHT = 1.4;
const FOLLOW_RATE = 8; // 1/s exponential smoothing
const OVERVIEW_RATE = 0.08; // rad/s orbit speed
const WALL_PADDING = 0.25;

export interface SpectateCandidate {
  id: string;
  name: string;
  team: TeamId;
}

export interface SpectateBinding {
  myId: string;
  getMyTeam: () => TeamId;
  getPlayers: () => readonly PlayerInfo[];
  onTargetChange?: (name: string | null) => void;
}

/**
 * Who can be watched: living teammates first; when none is left, every living player. The roster
 * entries must be alive and their avatar visible (`visible` ids).
 */
export function spectateCandidates(
  players: readonly PlayerInfo[],
  visible: ReadonlySet<string>,
  myId: string,
  myTeam: TeamId,
): SpectateCandidate[] {
  const living = players
    .filter((p) => p.id !== myId && p.alive && visible.has(p.id))
    .map(({ id, name, team }) => ({ id, name, team }));
  const mates = living.filter((p) => p.team === myTeam);
  return mates.length > 0 ? mates : living;
}

/** Next target id after `current` in `candidates` (wraps; `dir` -1 goes backwards). */
export function nextSpectateTarget(
  candidates: readonly SpectateCandidate[],
  current: string | null,
  dir: 1 | -1 = 1,
): string | null {
  if (candidates.length === 0) return null;
  const at = current === null ? -1 : candidates.findIndex((c) => c.id === current);
  if (at < 0) return dir === 1 ? candidates[0]!.id : candidates[candidates.length - 1]!.id;
  const n = candidates.length;
  return candidates[(at + dir + n) % n]!.id;
}

let binding: SpectateBinding | null = null;
let targetId: string | null = null;
let shownName: string | null | undefined;
let overviewAngle = 0;
let snap = true;
const desired = new THREE.Vector3();
const lookAt = new THREE.Vector3();
const pivot = new THREE.Vector3();
const dir = new THREE.Vector3();
const ray = new THREE.Raycaster();
const lookMatrix = new THREE.Matrix4();
const targetQuat = new THREE.Quaternion();

function visibleIds(): Set<string> {
  const ids = new Set<string>();
  for (const a of getAvatarList()) if (a.alive) ids.add(a.id);
  return ids;
}

function candidates(): SpectateCandidate[] {
  const b = binding;
  if (!b) return [];
  return spectateCandidates(b.getPlayers(), visibleIds(), b.myId, b.getMyTeam());
}

function notify(): void {
  const b = binding;
  if (!b) return;
  const name = targetId ? (b.getPlayers().find((p) => p.id === targetId)?.name ?? null) : null;
  if (name === shownName) return;
  shownName = name;
  b.onTargetChange?.(name);
}

export function cycleSpectateTarget(direction: 1 | -1 = 1): void {
  if (!binding) return;
  const next = nextSpectateTarget(candidates(), targetId, direction);
  if (next !== targetId) snap = true;
  targetId = next;
  notify();
}

function onMouseDown(e: MouseEvent): void {
  if (!binding) return;
  if (e.button === 0) cycleSpectateTarget(1);
  else if (e.button === 2) cycleSpectateTarget(-1);
}

function onKeyDown(e: KeyboardEvent): void {
  if (!binding || e.repeat) return;
  if (e.code === 'Space' || e.key === ' ') {
    e.preventDefault();
    cycleSpectateTarget(1);
  }
}

export function isSpectating(): boolean {
  return binding !== null;
}

export function getSpectateTargetId(): string | null {
  return targetId;
}

/** Starts following teammates (no-op while already spectating). */
export function startSpectating(b: SpectateBinding): void {
  if (binding) return;
  binding = b;
  targetId = null;
  shownName = undefined;
  snap = true;
  overviewAngle = Math.atan2(camera.position.x, camera.position.z);
  document.addEventListener('mousedown', onMouseDown);
  document.addEventListener('keydown', onKeyDown);
  cycleSpectateTarget(1);
  notify();
}

export function stopSpectating(): void {
  const b = binding;
  if (!b) return;
  document.removeEventListener('mousedown', onMouseDown);
  document.removeEventListener('keydown', onKeyDown);
  binding = null;
  targetId = null;
  shownName = undefined;
  b.onTargetChange?.(null);
}

function wallFraction(from: THREE.Vector3, to: THREE.Vector3): number {
  dir.subVectors(to, from);
  const len = dir.length();
  if (len < 1e-4 || mapColliders.length === 0) return 1;
  dir.multiplyScalar(1 / len);
  ray.set(from, dir);
  ray.far = len;
  const hit = ray.intersectObjects(mapColliders, false)[0];
  if (!hit) return 1;
  return Math.max(0, (hit.distance - WALL_PADDING) / len);
}

/** Per frame while spectating: keeps a valid target and moves the camera behind it. */
export function updateSpectate(dt: number): void {
  if (!binding) return;
  const list = candidates();
  if (!targetId || !list.some((c) => c.id === targetId)) {
    const next = nextSpectateTarget(list, null);
    if (next !== targetId) snap = true;
    targetId = next;
  }
  notify();
  const avatar = targetId ? getAvatarList().find((a) => a.id === targetId) : undefined;
  if (!avatar) {
    // free overview: slow orbit high above the arena centre
    overviewAngle += OVERVIEW_RATE * dt;
    const r = Math.max(10, getMapHalf() * 0.9);
    desired.set(Math.sin(overviewAngle) * r, r * 0.75, Math.cos(overviewAngle) * r);
    lookAt.set(0, 0, 0);
  } else {
    const g = avatar.group;
    // avatars face rotation.y - PI (see remote-players teleportAvatar)
    const yaw = g.rotation.y - Math.PI;
    pivot.set(g.position.x, g.position.y + LOOK_HEIGHT, g.position.z);
    desired.set(
      g.position.x + Math.sin(yaw) * FOLLOW_DISTANCE,
      g.position.y + FOLLOW_HEIGHT,
      g.position.z + Math.cos(yaw) * FOLLOW_DISTANCE,
    );
    const k = wallFraction(pivot, desired);
    if (k < 1) desired.lerpVectors(pivot, desired, k);
    lookAt.copy(pivot);
  }
  const t = snap ? 1 : 1 - Math.exp(-FOLLOW_RATE * Math.max(0, dt));
  snap = false;
  camera.position.lerp(desired, t);
  lookMatrix.lookAt(camera.position, lookAt, camera.up);
  targetQuat.setFromRotationMatrix(lookMatrix);
  camera.quaternion.slerp(targetQuat, t);
}
