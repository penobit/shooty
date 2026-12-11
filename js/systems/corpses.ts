import * as THREE from 'three';
import { scene, camera } from '../core/scene.ts';
import { collidesWithWall, getGroundHeight } from '../world/collision.ts';
import type { EnemyUserData } from './enemy-ai.ts';
import { dropSoloDeathWeapon } from './weapon-drops.ts';
import { clearHitReactions } from './hit-reactions.ts';
import {
  disposeEnemyModel,
  getEnemyRenderResources,
  setEnemyHitFlash,
} from '../models/characters/enemy.ts';

// Dead enemies turn into a small ragdoll: the body is split into rigid parts
// (pelvis, torso, head, upper/lower arms, thighs and shins) joined by
// ball joints with cone limits. The killing shot's direction and damage push the
// whole body and kick the part that was hit. Parts collide with the ground / ramp /
// platform with friction + bounce, so they slide, roll and settle realistically.
// After a while the corpse fades, sinks and is disposed.

const STEP = 1 / 120; // fixed physics step
const GRAVITY = 18;
const BETA = 0.2; // joint position-error correction rate
const ITERATIONS = 8;
const FRICTION = 0.7;
const RESTITUTION = 0.25;
const MAX_SIM_TIME = 8;
const SLEEP_SPEED = 0.2;
const SLEEP_SPIN = 0.8;
const SLEEP_TIME = 0.6;
const DISSOLVE_DELAY = 2.5; // lies still this long after settling
const DISSOLVE_TIME = 1.4;
const MAX_CORPSES = 12;
const SELF_SCALE = 0.85; // self-collision spheres are slightly shrunk so rest poses don't fight

export interface KillInfo {
  dir: THREE.Vector3; // bullet direction (world, unit)
  damage: number; // damage of the killing hit
  point?: THREE.Vector3; // world hit point
  object?: THREE.Object3D; // mesh that was hit
  headshot?: boolean;
}

interface ContactPoint {
  p: THREE.Vector3; // body-local
  r: number;
  jn: number; // accumulated ground normal impulse this step
  jtx: number; // accumulated ground friction impulse this step
  jtz: number;
}

interface Body {
  obj: THREE.Object3D;
  com: THREE.Vector3; // centre of mass, body-local
  x: THREE.Vector3; // world position of the centre of mass
  q: THREE.Quaternion;
  v: THREE.Vector3;
  w: THREE.Vector3;
  im: number;
  iI: number; // inverse (isotropic) inertia
  m: number;
  pts: ContactPoint[];
}

interface Joint {
  a: Body;
  b: Body;
  la: THREE.Vector3; // anchor relative to a's COM (body frame)
  lb: THREE.Vector3;
  axisA: THREE.Vector3; // cone limit axes (body frames)
  axisB: THREE.Vector3;
  max: number; // max angle between the axes
}

interface Corpse {
  model: THREE.Group;
  bodies: Body[];
  joints: Joint[];
  pairs: [Body, Body][];
  t: number;
  acc: number;
  rest: number;
  sleptAt: number; // -1 while moving
  sinkApplied: number;
  fading: boolean;
}

const corpses: Corpse[] = [];

// ---- scratch ----
const t1 = new THREE.Vector3();
const t2 = new THREE.Vector3();
const t3 = new THREE.Vector3();
const t4 = new THREE.Vector3();
const t5 = new THREE.Vector3();
const tq = new THREE.Quaternion();
const AXES = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)];
const UP = new THREE.Vector3(0, 1, 0);
const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);

function makeBody(
  obj: THREE.Object3D,
  mass: number,
  com: THREE.Vector3,
  pts: [number, number, number, number][],
  size: number,
): Body {
  scene.attach(obj); // keeps the world transform
  const q = obj.quaternion.clone();
  const radius = size / 2;
  const I = mass * (radius * radius * 0.35 + 0.004) * 1.5;
  return {
    obj,
    com,
    x: obj.position.clone().add(com.clone().applyQuaternion(q)),
    q,
    v: new THREE.Vector3(),
    w: new THREE.Vector3(),
    m: mass,
    im: 1 / mass,
    iI: 1 / I,
    pts: pts.map(([x, y, z, r]) => ({ p: V(x, y, z), r, jn: 0, jtx: 0, jtz: 0 })),
  };
}

function makeJoint(
  a: Body,
  b: Body,
  anchorInA: THREE.Vector3,
  axisA: THREE.Vector3,
  axisB: THREE.Vector3,
  max: number,
): Joint {
  const world = a.obj.localToWorld(anchorInA.clone());
  return {
    a,
    b,
    la: anchorInA.clone().sub(a.com),
    lb: b.obj.worldToLocal(world).sub(b.com),
    axisA: axisA.clone().normalize(),
    axisB: axisB.clone().normalize(),
    max,
  };
}

function ownerBody(bodies: Body[], obj: THREE.Object3D | undefined): Body | undefined {
  for (let o = obj; o; o = o.parent ?? undefined) {
    const b = bodies.find((x) => x.obj === o);
    if (b) return b;
  }
  return undefined;
}

function applyImpulse(b: Body, J: THREE.Vector3, r: THREE.Vector3): void {
  b.v.addScaledVector(J, b.im);
  b.w.addScaledVector(t5.crossVectors(r, J), b.iI);
}

export function killEnemy(enemy: THREE.Group, info?: KillInfo): void {
  const u = enemy.userData as EnemyUserData;
  if (u.dead) return;
  u.muzzleFlash.visible = false;
  u.gun.visible = false;
  u.dead = true;
  u.hitFlash = 0;
  setEnemyHitFlash(enemy, 0);
  const { x, y, z } = enemy.position;
  for (const eye of u.eyes) eye.material.color.setHex(0x1a0000);

  // Shot direction: fall back to "away from the player" for non-bullet deaths.
  const dir = info ? info.dir.clone() : new THREE.Vector3();
  if (!info) {
    dir.set(enemy.position.x - camera.position.x, 0, enemy.position.z - camera.position.z);
  }
  if (dir.lengthSq() < 1e-6) dir.set(0, 0, 1);
  dir.normalize();
  const damage = info?.damage ?? 40;
  const headshot = info?.headshot === true;
  // Impulse strength in m/s for the body that was hit (pistol ~1.7, AWP ~6.5).
  const power = THREE.MathUtils.clamp(0.8 + damage * 0.04, 0.8, 6.5);
  const dmgT = THREE.MathUtils.clamp(damage / 150, 0, 1);

  // Death drop: thrown along the shot, scaled by damage, plus a little hop.
  const flat = t1.set(dir.x, 0, dir.z);
  if (flat.lengthSq() > 1e-6) flat.normalize();
  const throwSpeed = 1.5 + dmgT * 2.5;
  dropSoloDeathWeapon(u.weapon, u.ammo, x, y, z, enemy.rotation.y, {
    x: flat.x * throwSpeed + (Math.random() - 0.5) * 0.6,
    y: 1.5 + Math.random() * 0.3,
    z: flat.z * throwSpeed + (Math.random() - 0.5) * 0.6,
  });

  // Inherit the walking velocity of the enemy (facing direction * speed).
  const inherit = new THREE.Vector3();
  if (typeof u.speed === 'number' && typeof u.walkW === 'number') {
    const s = u.speed * u.walkW;
    inherit.set(Math.sin(enemy.rotation.y) * s, 0, Math.cos(enemy.rotation.y) * s);
  }

  while (corpses.length >= MAX_CORPSES) {
    const old = corpses.shift();
    if (old) removeCorpse(old);
  }

  enemy.updateMatrixWorld(true);
  const ankleL = u.footL as THREE.Object3D;
  const ankleR = u.footR as THREE.Object3D;
  const boot = (ankle: THREE.Object3D): [number, number, number, number][] => {
    ankle.updateMatrix();
    const toe = V(0, -0.02, 0.2).applyMatrix4(ankle.matrix);
    const heel = V(0, -0.02, -0.05).applyMatrix4(ankle.matrix);
    return [
      [toe.x, toe.y, toe.z, 0.04],
      [heel.x, heel.y, heel.z, 0.04],
    ];
  };

  const hips = makeBody(
    u.hips,
    7,
    V(0, 0.9, 0),
    [
      [-0.15, 0.9, 0, 0.12],
      [0.15, 0.9, 0, 0.12],
    ],
    0.4,
  );
  const torso = makeBody(
    u.upper,
    14,
    V(0, 1.2, 0),
    [
      [0, 0.98, 0, 0.16],
      [0, 1.42, 0, 0.16],
    ],
    0.6,
  );
  const head = makeBody(u.head, 4.5, V(0, 0.16, 0), [[0, 0.17, 0, 0.13]], 0.28);
  const armPts: [number, number, number, number][] = [
    [0, -0.02, 0, 0.06],
    [0, -0.3, 0, 0.055],
  ];
  const armL = makeBody(u.armL, 2, V(0, -0.15, 0), armPts, 0.4);
  const armR = makeBody(u.armR, 2, V(0, -0.15, 0), armPts, 0.4);
  const foreL = makeBody(u.elbowL, 1.8, V(0, -0.17, 0), armPts, 0.4);
  const foreR = makeBody(u.elbowR, 1.8, V(0, -0.17, 0), armPts, 0.4);
  const legPts: [number, number, number, number][] = [
    [0, -0.02, 0, 0.09],
    [0, -0.44, 0, 0.08],
  ];
  const legL = makeBody(u.legL, 6, V(0, -0.23, 0), legPts, 0.6);
  const legR = makeBody(u.legR, 6, V(0, -0.23, 0), legPts, 0.6);
  const shinPts = (ankle: THREE.Object3D): [number, number, number, number][] => [
    [0, 0, 0, 0.07],
    [0, -0.4, 0, 0.07],
    ...boot(ankle),
  ];
  const shinL = makeBody(u.kneeL, 3.5, V(0, -0.21, 0), shinPts(ankleL), 0.55);
  const shinR = makeBody(u.kneeR, 3.5, V(0, -0.21, 0), shinPts(ankleR), 0.55);
  const bodies = [hips, torso, head, armL, armR, foreL, foreR, legL, legR, shinL, shinR];

  // Cone axes: limbs hang along -Y. Knees bend backwards, elbows forwards.
  const DOWN = V(0, -1, 0);
  const KNEE_AXIS = V(0, -0.5, -0.866);
  const ELBOW_AXIS = V(0, -0.5, 0.866);
  const joints: Joint[] = [
    makeJoint(torso, hips, V(0, 0.92, 0), UP, UP, 0.8),
    makeJoint(torso, head, u.head.position, UP, UP, 1.0),
    makeJoint(torso, armL, u.armL.position, DOWN, DOWN, 2.6),
    makeJoint(torso, armR, u.armR.position, DOWN, DOWN, 2.6),
    makeJoint(armL, foreL, u.elbowL.position, ELBOW_AXIS, DOWN, 1.25),
    makeJoint(armR, foreR, u.elbowR.position, ELBOW_AXIS, DOWN, 1.25),
    makeJoint(hips, legL, u.legL.position, DOWN, DOWN, 1.9),
    makeJoint(hips, legR, u.legR.position, DOWN, DOWN, 1.9),
    makeJoint(legL, shinL, u.kneeL.position, KNEE_AXIS, DOWN, 1.25),
    makeJoint(legR, shinR, u.kneeR.position, KNEE_AXIS, DOWN, 1.25),
  ];

  // ---- initial velocities from the shot ----
  // Most of the momentum goes into the body that was hit; the joints carry it to
  // the rest so the corpse folds instead of flying as one piece.
  const push = dir.clone();
  push.y = Math.max(0, push.y) * 0.5;
  push.normalize();
  const tip = new THREE.Vector3().crossVectors(UP, push); // axis that tips things along the shot
  const bodyPush = headshot ? 0.06 : 0.14;
  for (const b of bodies) {
    b.v
      .copy(push)
      .multiplyScalar(power * bodyPush)
      .add(inherit);
    b.w.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(0.8);
  }

  // Knees buckle: thighs swing forward, shins fold back (knees only bend one way).
  const buckle = (headshot ? 3.6 : 2.2) + power * 0.15;
  const localX = (b: Body): THREE.Vector3 => V(1, 0, 0).applyQuaternion(b.q);
  for (const leg of [legL, legR]) leg.w.addScaledVector(localX(leg), -buckle * 0.6);
  for (const shin of [shinL, shinR]) shin.w.addScaledVector(localX(shin), buckle * 1.2);
  hips.v.y -= headshot ? 0.9 : 0.4;

  const hitBody = ownerBody(bodies, info?.object) ?? (headshot ? head : torso);
  const hitPoint = info?.point ?? hitBody.x;
  if (headshot || hitBody === head) {
    // Neck snap: the head whips back along the shot, the torso only follows weakly.
    head.w.addScaledVector(tip, 5 + power * 1.4);
    torso.w.addScaledVector(tip, 0.4 + power * 0.1);
  } else {
    torso.w.addScaledVector(tip, 0.8 + power * 0.35);
    head.w.addScaledVector(tip, -0.5 - power * 0.2); // head lags behind and whips
  }
  const J = push.clone().multiplyScalar(hitBody.m * power * (headshot ? 1.0 : 1.5));
  // Headshots get their rotation from the explicit neck snap above, so push at the COM.
  applyImpulse(hitBody, J, headshot ? t4.set(0, 0, 0) : t4.copy(hitPoint).sub(hitBody.x));

  const pairs: [Body, Body][] = [
    [head, hips],
    [head, legL],
    [head, legR],
    [foreL, torso],
    [foreR, torso],
    [foreL, foreR],
    [legL, legR],
    [shinL, shinR],
    [legL, shinR],
    [legR, shinL],
    [armL, hips],
    [armR, hips],
  ];

  for (const b of bodies) {
    b.w.clampLength(0, 25);
    b.v.clampLength(0, 14);
  }

  scene.remove(enemy); // everything of interest now lives directly in the scene
  corpses.push({
    model: enemy,
    bodies,
    joints,
    pairs,
    t: 0,
    acc: 0,
    rest: 0,
    sleptAt: -1,
    sinkApplied: 0,
    fading: false,
  });
  syncCorpse(corpses[corpses.length - 1]!);
}

export function clearCorpses(): void {
  clearHitReactions();
  for (const c of corpses) removeCorpse(c);
  corpses.length = 0;
}

function removeCorpse(c: Corpse): void {
  for (const b of c.bodies) scene.remove(b.obj);
  disposeEnemyModel(c.model);
}

// ---- physics ----

function solveJoint(j: Joint, h: number): void {
  const { a, b } = j;
  const ra = t1.copy(j.la).applyQuaternion(a.q);
  const rb = t2.copy(j.lb).applyQuaternion(b.q);
  const ex = b.x.x + rb.x - a.x.x - ra.x;
  const ey = b.x.y + rb.y - a.x.y - ra.y;
  const ez = b.x.z + rb.z - a.x.z - ra.z;
  const err = [ex, ey, ez];
  for (let i = 0; i < 3; i++) {
    const n = AXES[i]!;
    const vA = t3.crossVectors(a.w, ra).add(a.v);
    t4.crossVectors(b.w, rb).add(b.v);
    const rel = t4.sub(vA).getComponent(i);
    const ran = t3.crossVectors(ra, n).lengthSq();
    const rbn = t5.crossVectors(rb, n).lengthSq();
    const k = a.im + b.im + ran * a.iI + rbn * b.iI;
    const lambda = -(rel + (BETA * err[i]!) / h) / k;
    // impulse on b = +lambda * n, on a = -lambda * n
    b.v.addScaledVector(n, lambda * b.im);
    a.v.addScaledVector(n, -lambda * a.im);
    b.w.addScaledVector(t3.crossVectors(rb, n), lambda * b.iI);
    a.w.addScaledVector(t3.crossVectors(ra, n), -lambda * a.iI);
  }
}

const jwa = new THREE.Vector3();
const jwb = new THREE.Vector3();
const ju = new THREE.Vector3();

function limitJoint(j: Joint, positional: boolean): void {
  const { a, b } = j;
  jwa.copy(j.axisA).applyQuaternion(a.q);
  jwb.copy(j.axisB).applyQuaternion(b.q);
  const theta = Math.acos(THREE.MathUtils.clamp(jwa.dot(jwb), -1, 1));
  if (theta <= j.max) return;
  ju.crossVectors(jwa, jwb);
  const len = ju.length();
  if (len < 1e-6) return;
  ju.divideScalar(len);

  const sum = a.iI + b.iI;
  const rel = t1.copy(b.w).sub(a.w).dot(ju); // > 0 means the angle is still opening
  if (rel > 0) {
    const lambda = rel / sum;
    a.w.addScaledVector(ju, lambda * a.iI);
    b.w.addScaledVector(ju, -lambda * b.iI);
  }
  if (positional) {
    const corr = (theta - j.max) * 0.5;
    tq.setFromAxisAngle(ju, corr * (a.iI / sum));
    a.q.premultiply(tq).normalize();
    tq.setFromAxisAngle(ju, -corr * (b.iI / sum));
    b.q.premultiply(tq).normalize();
  }
}

// Returns true when the body touched the ground.
function collideGround(b: Body, h: number): boolean {
  let touched = false;
  for (const pt of b.pts) {
    const rr = t1.copy(pt.p).sub(b.com).applyQuaternion(b.q); // sphere centre relative to COM
    const wx = b.x.x + rr.x;
    const wy = b.x.y + rr.y;
    const wz = b.x.z + rr.z;
    const depth = getGroundHeight(wx, wz, wy) + pt.r - wy;
    if (depth <= 0) continue;
    touched = true;

    const rc = t2.set(rr.x, rr.y - pt.r, rr.z); // contact point relative to COM
    const vp = t3.crossVectors(b.w, rc).add(b.v);
    const bias = Math.min(3, (depth * 0.25) / h);
    const target = vp.y < -1.2 ? Math.max(bias, -vp.y * RESTITUTION) : bias;
    const kn = b.im + (rc.x * rc.x + rc.z * rc.z) * b.iI;
    // Accumulated impulse clamped at >= 0 (sequential impulses).
    const next = Math.max(0, pt.jn + (target - vp.y) / kn);
    const dn = next - pt.jn;
    pt.jn = next;
    if (dn !== 0) {
      t4.set(0, dn, 0);
      applyImpulse(b, t4, rc);
    }

    // Coulomb friction: accumulated tangential impulse limited by mu * normal impulse.
    const vt = t3.crossVectors(b.w, rc).add(b.v);
    const sp = Math.hypot(vt.x, vt.z);
    if (sp > 1e-5) {
      t4.set(vt.x / sp, 0, vt.z / sp);
      const kt = b.im + t5.crossVectors(rc, t4).lengthSq() * b.iI;
      let jx = pt.jtx - vt.x / kt;
      let jz = pt.jtz - vt.z / kt;
      const maxJ = FRICTION * pt.jn;
      const len = Math.hypot(jx, jz);
      if (len > maxJ) {
        jx *= maxJ / len;
        jz *= maxJ / len;
      }
      t4.set(jx - pt.jtx, 0, jz - pt.jtz);
      pt.jtx = jx;
      pt.jtz = jz;
      applyImpulse(b, t4, rc);
    }
  }
  return touched;
}

const sA = new THREE.Vector3();
const sB = new THREE.Vector3();
const sN = new THREE.Vector3();
const sRa = new THREE.Vector3();
const sRb = new THREE.Vector3();
const sV = new THREE.Vector3();
const sW = new THREE.Vector3();

// Cheap sphere-vs-sphere separation between body parts that are not joint neighbours.
function collidePair(a: Body, b: Body, h: number): void {
  for (const pa of a.pts) {
    sRa.copy(pa.p).sub(a.com).applyQuaternion(a.q);
    sA.copy(a.x).add(sRa);
    for (const pb of b.pts) {
      sRb.copy(pb.p).sub(b.com).applyQuaternion(b.q);
      sB.copy(b.x).add(sRb);
      sN.subVectors(sB, sA);
      const dist = sN.length();
      const minD = (pa.r + pb.r) * SELF_SCALE;
      if (dist >= minD || dist < 1e-5) continue;
      sN.divideScalar(dist);
      const depth = minD - dist;
      sV.crossVectors(b.w, sRb).add(b.v);
      sV.sub(sW.crossVectors(a.w, sRa).add(a.v));
      const vn = sV.dot(sN);
      const bias = Math.min(1, (depth * 0.2) / h);
      if (vn >= bias) continue;
      const ka = sW.crossVectors(sRa, sN).lengthSq() * a.iI;
      const kb = t5.crossVectors(sRb, sN).lengthSq() * b.iI;
      const j = (bias - vn) / (a.im + b.im + ka + kb);
      sW.copy(sN).multiplyScalar(j);
      applyImpulse(b, sW, sRb);
      sW.negate();
      applyImpulse(a, sW, sRa);
    }
  }
}

// Per-sphere wall contact: back the body out along the blocked axis and bounce /
// rub with an impulse applied at the sphere so it picks up spin.
function collideWalls(b: Body, h: number): void {
  const dxv = b.v.x * h;
  const dzv = b.v.z * h;
  for (const pt of b.pts) {
    const rr = t1.copy(pt.p).sub(b.com).applyQuaternion(b.q);
    const px = b.x.x + rr.x;
    const py = b.x.y + rr.y;
    const pz = b.x.z + rr.z;
    if (!collidesWithWall(px, pz, pt.r, py)) continue;
    let blockX = !collidesWithWall(px - dxv, pz, pt.r, py);
    let blockZ = !collidesWithWall(px, pz - dzv, pt.r, py);
    if (!blockX && !blockZ) {
      blockX = true;
      blockZ = true;
    }
    for (let axis = 0; axis < 2; axis++) {
      if (!(axis === 0 ? blockX : blockZ)) continue;
      const d = axis === 0 ? dxv : dzv;
      if (d === 0) continue;
      const sign = d > 0 ? -1 : 1;
      if (axis === 0) b.x.x -= d;
      else b.x.z -= d;
      const n = t2.set(axis === 0 ? sign : 0, 0, axis === 1 ? sign : 0);
      const rc = t3.copy(rr).addScaledVector(n, -pt.r);
      const vp = t4.crossVectors(b.w, rc).add(b.v);
      const vn = vp.dot(n);
      if (vn >= 0) continue;
      const k = b.im + t5.crossVectors(rc, n).lengthSq() * b.iI;
      const e = vn < -2 ? 0.2 : 0;
      const j = (-(1 + e) * vn) / k;
      sW.copy(n).multiplyScalar(j);
      applyImpulse(b, sW, rc);
      // wall friction on the remaining tangential velocity
      const vt = sV.crossVectors(b.w, rc).add(b.v);
      vt.addScaledVector(n, -vt.dot(n));
      const sp = vt.length();
      if (sp > 1e-5) {
        vt.divideScalar(sp);
        const kt = b.im + t5.crossVectors(rc, vt).lengthSq() * b.iI;
        const jt = Math.min(sp / kt, 0.5 * j);
        sW.copy(vt).multiplyScalar(-jt);
        applyImpulse(b, sW, rc);
      }
    }
  }
}

function step(c: Corpse, h: number): void {
  const damp = Math.exp(-0.15 * h);
  const angDamp = Math.exp(-0.6 * h);
  for (const b of c.bodies) {
    b.v.y -= GRAVITY * h;
    b.v.multiplyScalar(damp);
    b.w.multiplyScalar(angDamp);
    for (const pt of b.pts) {
      pt.jn = 0;
      pt.jtx = 0;
      pt.jtz = 0;
    }
  }

  const touching = new Set<Body>();
  for (let it = 0; it < ITERATIONS; it++) {
    for (const j of c.joints) solveJoint(j, h);
    for (const j of c.joints) limitJoint(j, false);
    for (const b of c.bodies) if (collideGround(b, h)) touching.add(b);
    for (const [a, b] of c.pairs) collidePair(a, b, h);
  }

  for (const b of c.bodies) {
    // Rolling resistance / skin friction while lying on something.
    if (touching.has(b)) {
      b.v.x *= Math.exp(-1.5 * h);
      b.v.z *= Math.exp(-1.5 * h);
      b.w.multiplyScalar(Math.exp(-4 * h));
    }

    b.x.addScaledVector(b.v, h);
    const ang = b.w.length() * h;
    if (ang > 1e-6) {
      tq.setFromAxisAngle(t1.copy(b.w).normalize(), ang);
      b.q.premultiply(tq).normalize();
    }
    collideWalls(b, h);
  }
  for (const j of c.joints) limitJoint(j, true);
}

export interface CorpseDebugBody {
  x: THREE.Vector3;
  v: THREE.Vector3;
  w: THREE.Vector3;
  obj: THREE.Object3D;
  pts: { p: THREE.Vector3; r: number }[];
}

// Test / debug access to live corpse bodies.
export function getCorpseDebug(): { asleep: boolean; bodies: CorpseDebugBody[] }[] {
  return corpses.map((c) => ({ asleep: c.sleptAt >= 0, bodies: c.bodies }));
}

function syncCorpse(c: Corpse): void {
  for (const b of c.bodies) {
    b.obj.quaternion.copy(b.q);
    b.obj.position.copy(b.x).sub(t1.copy(b.com).applyQuaternion(b.q));
  }
}

export function updateCorpses(dt: number): void {
  for (let i = corpses.length - 1; i >= 0; i--) {
    const c = corpses[i]!;
    c.t += dt;

    const dissolveStart = c.sleptAt >= 0 ? c.sleptAt + DISSOLVE_DELAY : MAX_SIM_TIME;
    const d = (c.t - dissolveStart) / DISSOLVE_TIME;
    if (d >= 1) {
      removeCorpse(c);
      corpses.splice(i, 1);
      continue;
    }

    if (d <= 0 && c.sleptAt < 0) {
      c.acc = Math.min(c.acc + dt, 0.05);
      while (c.acc >= STEP) {
        step(c, STEP);
        c.acc -= STEP;
      }
      syncCorpse(c);

      let calm = true;
      for (const b of c.bodies) {
        if (b.v.length() > SLEEP_SPEED || b.w.length() > SLEEP_SPIN) calm = false;
      }
      c.rest = calm ? c.rest + dt : 0;
      if (c.rest > SLEEP_TIME) c.sleptAt = c.t;
    }

    if (d > 0) {
      for (const material of getEnemyRenderResources(c.model).materials) {
        if (!c.fading && !material.transparent) {
          material.transparent = true;
          material.needsUpdate = true;
        }
        material.opacity = 1 - d;
      }
      c.fading = true;
      const sink = d * 0.25;
      for (const b of c.bodies) b.obj.position.y -= sink - c.sinkApplied;
      c.sinkApplied = sink;
    }
  }
}
