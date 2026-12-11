import * as THREE from 'three';
import { collidesWithWall } from '../world/collision.ts';
import type { EnemyUserData } from './enemy-ai.ts';

// Non-lethal hit flinch. Each reaction channel is a damped spring driven by an
// impulse; its value is applied as an additive offset on top of the pose the enemy
// rig wrote this frame, so updateHitReactions(dt) must run AFTER updateEnemies(dt).
// The previous offset is undone only if the rig did not overwrite the bone since
// (compared against the stored result), so offsets never accumulate drift.

const STIFFNESS = 260;
const DAMPING = 23;
const SETTLE = 1e-3;
const STAGGER_DECAY = 12;
const UP = new THREE.Vector3(0, 1, 0);

interface Channel {
  x: THREE.Vector3; // rotation vector (enemy frame) or [0, y, 0] for the hip dip
  v: THREE.Vector3;
  limit: number;
}

interface Applied {
  bone: THREE.Object3D;
  q: THREE.Quaternion; // offset applied
  result: THREE.Quaternion; // bone quaternion after applying
  y: number; // hip dip applied
  resultY: number;
}

interface State {
  upper: Channel;
  head: Channel;
  hips: Channel;
  knee: Channel;
  stagger: THREE.Vector3; // velocity m/s
  applied: Map<THREE.Object3D, Applied>;
}

const states = new Map<THREE.Group, State>();

const channel = (limit: number): Channel => ({
  x: new THREE.Vector3(),
  v: new THREE.Vector3(),
  limit,
});

function getState(enemy: THREE.Group): State {
  let s = states.get(enemy);
  if (!s) {
    s = {
      upper: channel(0.5),
      head: channel(0.9),
      hips: channel(0.1),
      knee: channel(0.6),
      stagger: new THREE.Vector3(),
      applied: new Map(),
    };
    states.set(enemy, s);
  }
  return s;
}

type Part = 'head' | 'leg' | 'torso';

function classify(u: EnemyUserData, object: THREE.Object3D | undefined): Part {
  const legs = [u.legL, u.legR, u.kneeL, u.kneeR, u.footL, u.footR];
  for (let o = object; o; o = o.parent ?? undefined) {
    if (o === u.head) return 'head';
    if (legs.includes(o)) return 'leg';
    if (o === u.upper) return 'torso';
  }
  return 'torso';
}

export function applyHitReaction(
  enemy: THREE.Group,
  dir: THREE.Vector3,
  damage: number,
  object?: THREE.Object3D,
): void {
  const u = enemy.userData as EnemyUserData;
  if (u.dead) return;
  const s = getState(enemy);
  const k = THREE.MathUtils.clamp(damage / 50, 0.3, 2);

  // Horizontal shot direction in the enemy's frame (the offsets live in that frame).
  const flat = new THREE.Vector3(dir.x, 0, dir.z);
  if (flat.lengthSq() < 1e-8) flat.set(0, 0, 1);
  flat.normalize();
  const local = flat.clone().applyQuaternion(enemy.quaternion.clone().invert());
  const axis = new THREE.Vector3().crossVectors(UP, local); // tips the top along the shot

  const part = classify(u, object);
  if (part === 'head') {
    s.head.v.addScaledVector(axis, 30 * k);
    s.upper.v.addScaledVector(axis, 5 * k);
  } else if (part === 'leg') {
    s.hips.v.y -= 2 * k;
    s.knee.v.x += 10 * k;
    s.upper.v.addScaledVector(axis, 4 * k);
  } else {
    s.upper.v.addScaledVector(axis, 8 * k);
    s.head.v.addScaledVector(axis, 8 * k);
  }
  s.stagger.addScaledVector(flat, Math.min(1.8, 0.9 * k));
}

function integrate(c: Channel, dt: number): void {
  c.v.addScaledVector(c.x, -STIFFNESS * dt).addScaledVector(c.v, -DAMPING * dt);
  c.x.addScaledVector(c.v, dt);
  c.x.clampLength(0, c.limit);
}

function settled(c: Channel): boolean {
  return c.x.lengthSq() < SETTLE * SETTLE && c.v.lengthSq() < 0.01;
}

const _q = new THREE.Quaternion();
const _axis = new THREE.Vector3();

function applyRotation(s: State, bone: THREE.Object3D, rot: THREE.Vector3): void {
  let a = s.applied.get(bone);
  if (!a) {
    a = { bone, q: new THREE.Quaternion(), result: new THREE.Quaternion(), y: 0, resultY: 0 };
    s.applied.set(bone, a);
  }
  // Undo the previous offset if the bone still holds our result.
  if (bone.quaternion.equals(a.result)) bone.quaternion.premultiply(_q.copy(a.q).invert());
  const angle = rot.length();
  if (angle < 1e-6) a.q.identity();
  else a.q.setFromAxisAngle(_axis.copy(rot).divideScalar(angle), angle);
  bone.quaternion.premultiply(a.q);
  a.result.copy(bone.quaternion);
}

function applyDip(s: State, bone: THREE.Object3D, dy: number): void {
  let a = s.applied.get(bone);
  if (!a) {
    a = { bone, q: new THREE.Quaternion(), result: new THREE.Quaternion(), y: 0, resultY: 0 };
    s.applied.set(bone, a);
  }
  if (bone.position.y === a.resultY && a.resultY !== 0) bone.position.y -= a.y;
  bone.position.y += dy;
  a.y = dy;
  a.resultY = bone.position.y;
}

export function updateHitReactions(dt: number): void {
  const step = Math.min(dt, 1 / 30);
  for (const [enemy, s] of states) {
    const u = enemy.userData as EnemyUserData;
    if (u.dead) {
      states.delete(enemy);
      continue;
    }
    const sub = Math.max(1, Math.ceil(step / (1 / 120)));
    for (let i = 0; i < sub; i++) {
      const h = step / sub;
      integrate(s.upper, h);
      integrate(s.head, h);
      integrate(s.hips, h);
      integrate(s.knee, h);
    }
    const done =
      settled(s.upper) &&
      settled(s.head) &&
      settled(s.hips) &&
      settled(s.knee) &&
      s.stagger.lengthSq() < 1e-4;
    for (const c of [s.upper, s.head, s.hips, s.knee]) {
      if (done) {
        c.x.set(0, 0, 0);
        c.v.set(0, 0, 0);
      }
    }

    applyRotation(s, u.upper, s.upper.x);
    applyRotation(s, u.head, s.head.x);
    applyDip(s, u.hips, s.hips.x.y);
    _kneeVec.set(s.knee.x.x, 0, 0);
    applyRotation(s, u.kneeL, _kneeVec);
    applyRotation(s, u.kneeR, _kneeVec);

    // Small stagger of the root, blocked by walls per axis.
    if (s.stagger.lengthSq() > 1e-6) {
      const r = typeof u.radius === 'number' ? u.radius : 0.4;
      const mx = s.stagger.x * step;
      const mz = s.stagger.z * step;
      const p = enemy.position;
      if (!collidesWithWall(p.x + mx, p.z, r, p.y)) p.x += mx;
      else s.stagger.x = 0;
      if (!collidesWithWall(p.x, p.z + mz, r, p.y)) p.z += mz;
      else s.stagger.z = 0;
      s.stagger.multiplyScalar(Math.exp(-STAGGER_DECAY * step));
    } else {
      s.stagger.set(0, 0, 0);
    }

    if (done) states.delete(enemy);
  }
}

const _kneeVec = new THREE.Vector3();

export function clearHitReactions(): void {
  states.clear();
}

// Test access: current flinch magnitude of an enemy (0 when none).
export function getHitReactionMagnitude(enemy: THREE.Group): number {
  const s = states.get(enemy);
  if (!s) return 0;
  return s.upper.x.length() + s.head.x.length() + Math.abs(s.hips.x.y) + s.knee.x.length();
}
