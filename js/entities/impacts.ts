import * as THREE from 'three';
import { scene } from '../core/scene.ts';

// Bullet impact effects. Particles come from a fixed pool of small meshes that share
// geometry, and decals from a capped ring, so shooting never allocates geometry.

export type ImpactKind = 'world' | 'flesh' | 'glass';
export type ParticleKind = 'flash' | 'spark' | 'dust' | 'blood' | 'glass';

export interface ImpactOptions {
  kind?: ImpactKind;
  dir?: THREE.Vector3;
}

export interface Impact {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  life: number;
  maxLife: number;
  normal: THREE.Vector3;
  velocity: THREE.Vector3;
  kind: ParticleKind;
  gravity: number;
  size: number;
  grow: number;
  baseOpacity: number;
  bounced: boolean;
  phase: number;
}

export interface Decal {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  age: number;
  baseOpacity: number;
}

export const PARTICLE_POOL_SIZE = 160;
export const DECAL_CAP = 64;
export const DECAL_LIFE = 20;
export const DECAL_FADE = 2;

/** Active particles (oldest first). */
export const impacts: Impact[] = [];
/** Active decals (oldest first). */
export const decals: Decal[] = [];

const freeParticles: Impact[] = [];
let allocatedParticles = 0;
const freeDecals: Decal[] = [];
let allocatedDecals = 0;

let particleGeometry: THREE.BufferGeometry | null = null;
let decalGeometry: THREE.BufferGeometry | null = null;

function getParticleGeometry(): THREE.BufferGeometry {
  return (particleGeometry ??= new THREE.IcosahedronGeometry(1, 0));
}

function getDecalGeometry(): THREE.BufferGeometry {
  return (decalGeometry ??= new THREE.CircleGeometry(1, 8));
}

function acquireParticle(): Impact {
  let imp = freeParticles.pop();
  if (!imp) {
    if (allocatedParticles < PARTICLE_POOL_SIZE) {
      allocatedParticles++;
      const mesh = new THREE.Mesh(
        getParticleGeometry(),
        new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }),
      );
      imp = {
        mesh,
        life: 0,
        maxLife: 1,
        normal: new THREE.Vector3(),
        velocity: new THREE.Vector3(),
        kind: 'spark',
        gravity: 0,
        size: 0.03,
        grow: 0,
        baseOpacity: 1,
        bounced: false,
        phase: 0,
      };
    } else {
      // pool exhausted: recycle the oldest live particle
      imp = impacts.shift()!;
    }
  }
  return imp;
}

let detail = 1;

/** Scale particle counts (e.g. 0.5 on the low quality tier). settings/quality.ts is not
 *  imported here because it touches the DOM on load. */
export function setImpactDetail(scale: number): void {
  detail = Math.max(0.25, Math.min(2, scale));
}

function particleScale(count: number): number {
  return Math.max(1, Math.round(count * detail));
}

interface ParticleSpec {
  kind: ParticleKind;
  color: number;
  life: number;
  size: number;
  gravity?: number;
  grow?: number;
  opacity?: number;
}

function emit(
  point: THREE.Vector3,
  normal: THREE.Vector3,
  velocity: THREE.Vector3,
  spec: ParticleSpec,
): void {
  const imp = acquireParticle();
  imp.kind = spec.kind;
  imp.life = imp.maxLife = spec.life;
  imp.normal.copy(normal);
  imp.velocity.copy(velocity);
  imp.gravity = spec.gravity ?? 0;
  imp.size = spec.size;
  imp.grow = spec.grow ?? 0;
  imp.baseOpacity = spec.opacity ?? 1;
  imp.bounced = false;
  imp.phase = Math.random() * 10;
  imp.mesh.material.color.setHex(spec.color);
  imp.mesh.material.opacity = imp.baseOpacity;
  imp.mesh.position.copy(point);
  imp.mesh.scale.setScalar(spec.size);
  imp.mesh.visible = true;
  if (!imp.mesh.parent) scene.add(imp.mesh);
  impacts.push(imp);
}

export function releaseParticle(imp: Impact): void {
  imp.mesh.visible = false;
  freeParticles.push(imp);
}

function randomUnit(out: THREE.Vector3): THREE.Vector3 {
  const z = Math.random() * 2 - 1;
  const a = Math.random() * Math.PI * 2;
  const r = Math.sqrt(1 - z * z);
  return out.set(r * Math.cos(a), z, r * Math.sin(a));
}

const tmpDir = new THREE.Vector3();
const tmpVel = new THREE.Vector3();
const tmpRand = new THREE.Vector3();

/** Reflect `dir` around `normal`, then add a random cone of the given spread. */
export function reflectedVelocity(
  dir: THREE.Vector3,
  normal: THREE.Vector3,
  speed: number,
  spread: number,
  out: THREE.Vector3,
): THREE.Vector3 {
  const d = dir.dot(normal);
  out.copy(dir).addScaledVector(normal, -2 * d);
  // always leave the surface
  if (out.dot(normal) < 0) out.addScaledVector(normal, -2 * out.dot(normal));
  out.addScaledVector(randomUnit(tmpRand), spread);
  if (out.dot(normal) < 0.05) out.addScaledVector(normal, 0.05 - out.dot(normal));
  return out.normalize().multiplyScalar(speed);
}

function spawnWorld(point: THREE.Vector3, normal: THREE.Vector3, dir: THREE.Vector3): void {
  emit(point, normal, tmpVel.set(0, 0, 0), {
    kind: 'flash',
    color: 0xffe9a0,
    life: 0.07,
    size: 0.12,
    grow: 0.5,
  });
  const sparks = particleScale(4 + Math.floor(Math.random() * 5));
  for (let i = 0; i < sparks; i++) {
    reflectedVelocity(dir, normal, 2.5 + Math.random() * 5, 0.6, tmpVel);
    emit(point, normal, tmpVel, {
      kind: 'spark',
      color: Math.random() < 0.5 ? 0xffcc44 : 0xff9a30,
      life: 0.35 + Math.random() * 0.35,
      size: 0.012 + Math.random() * 0.01,
      gravity: 12,
    });
  }
  const puffs = particleScale(2);
  for (let i = 0; i < puffs; i++) {
    tmpVel
      .copy(normal)
      .multiplyScalar(0.3 + Math.random() * 0.3)
      .addScaledVector(randomUnit(tmpRand), 0.25);
    tmpVel.y += 0.5;
    emit(point, normal, tmpVel, {
      kind: 'dust',
      color: 0x9a9488,
      life: 0.6 + Math.random() * 0.3,
      size: 0.05,
      grow: 2.2,
      opacity: 0.35,
    });
  }
  addDecal(point, normal, 0x0c0c0c, 0.03 + Math.random() * 0.01, 0.9);
}

function spawnFlesh(point: THREE.Vector3, normal: THREE.Vector3, dir: THREE.Vector3): void {
  const count = particleScale(8 + Math.floor(Math.random() * 5));
  for (let i = 0; i < count; i++) {
    if (Math.random() < 0.7) {
      tmpVel
        .copy(dir)
        .addScaledVector(randomUnit(tmpRand), 0.45)
        .normalize()
        .multiplyScalar(2 + Math.random() * 4);
    } else {
      tmpVel
        .copy(normal)
        .addScaledVector(randomUnit(tmpRand), 0.6)
        .normalize()
        .multiplyScalar(1 + Math.random() * 2);
    }
    emit(point, normal, tmpVel, {
      kind: 'blood',
      color: Math.random() < 0.5 ? 0x8a0303 : 0x5e0000,
      life: 0.6 + Math.random() * 0.5,
      size: 0.015 + Math.random() * 0.015,
      gravity: 14,
    });
  }
}

function spawnGlass(point: THREE.Vector3, normal: THREE.Vector3, dir: THREE.Vector3): void {
  const count = particleScale(8);
  for (let i = 0; i < count; i++) {
    tmpVel
      .copy(dir)
      .addScaledVector(randomUnit(tmpRand), 0.9)
      .normalize()
      .multiplyScalar(1 + Math.random() * 3.5);
    emit(point, normal, tmpVel, {
      kind: 'glass',
      color: Math.random() < 0.5 ? 0xe4f6ff : 0xbfe6f2,
      life: 0.8 + Math.random() * 0.6,
      size: 0.008 + Math.random() * 0.008,
      gravity: 14,
    });
  }
}

const decalQuat = new THREE.Quaternion();
const decalRoll = new THREE.Quaternion();
const zAxis = new THREE.Vector3(0, 0, 1);

/** Place a persistent flat decal on a surface; the oldest one is recycled past DECAL_CAP. */
export function addDecal(
  point: THREE.Vector3,
  normal: THREE.Vector3,
  color: number,
  radius: number,
  opacity: number,
): void {
  let decal = freeDecals.pop();
  if (!decal) {
    if (allocatedDecals < DECAL_CAP) {
      allocatedDecals++;
      const material = new THREE.MeshBasicMaterial({
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
        side: THREE.DoubleSide,
      });
      decal = { mesh: new THREE.Mesh(getDecalGeometry(), material), age: 0, baseOpacity: 1 };
    } else {
      decal = decals.shift()!;
    }
  }
  decal.age = 0;
  decal.baseOpacity = opacity;
  decal.mesh.material.color.setHex(color);
  decal.mesh.material.opacity = opacity;
  decalQuat.setFromUnitVectors(zAxis, tmpDir.copy(normal).normalize());
  decalRoll.setFromAxisAngle(zAxis, Math.random() * Math.PI * 2);
  decal.mesh.quaternion.copy(decalQuat).multiply(decalRoll);
  decal.mesh.position.copy(point).addScaledVector(tmpDir, 0.01);
  decal.mesh.scale.setScalar(radius);
  decal.mesh.visible = true;
  if (!decal.mesh.parent) scene.add(decal.mesh);
  decals.push(decal);
}

export function releaseDecal(decal: Decal): void {
  decal.mesh.visible = false;
  freeDecals.push(decal);
}

export function spawnImpact(
  point: THREE.Vector3,
  normal: THREE.Vector3,
  options: ImpactOptions = {},
): void {
  const n = normal.clone().normalize();
  const dir = options.dir ? options.dir.clone().normalize() : n.clone().negate();
  const kind = options.kind ?? 'world';
  if (kind === 'flesh') spawnFlesh(point, n, dir);
  else if (kind === 'glass') spawnGlass(point, n, dir);
  else spawnWorld(point, n, dir);
}

export function clearImpacts(): void {
  for (const imp of [...impacts, ...freeParticles]) {
    scene.remove(imp.mesh);
    imp.mesh.material.dispose();
  }
  for (const d of [...decals, ...freeDecals]) {
    scene.remove(d.mesh);
    d.mesh.material.dispose();
  }
  impacts.length = 0;
  freeParticles.length = 0;
  decals.length = 0;
  freeDecals.length = 0;
  allocatedParticles = 0;
  allocatedDecals = 0;
}
