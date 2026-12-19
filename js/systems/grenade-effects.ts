// Visual / audio side of grenades: smoke clouds, HE blasts and the flashbang white-out.
// Everything is procedural (one small canvas texture, shared geometry) and adds no lights,
// so detonations never trigger shader recompiles.
import * as THREE from 'three';
import { scene } from '../core/scene.ts';
import { playNoise, playTone } from '../audio/audio.ts';
import { toListenerSpace } from '../audio/spatial.ts';
import { SMOKE_DURATION, SMOKE_RADIUS, type GrenadeKind } from '../weapons/grenades.ts';

// ---------------------------------------------------------------- shared resources

function makePuffTexture(): THREE.Texture {
  const n = 64;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = n;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.45, 'rgba(255,255,255,0.75)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, n, n);
  }
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

let puffTexture: THREE.Texture | null = null;
function getPuffTexture(): THREE.Texture {
  puffTexture ??= makePuffTexture();
  return puffTexture;
}

const fireballGeo = new THREE.IcosahedronGeometry(1, 1);
const grenadeMats: Record<GrenadeKind, THREE.MeshStandardMaterial> = {
  explosive: new THREE.MeshStandardMaterial({ color: 0x4d5a2c, roughness: 0.7, metalness: 0.2 }),
  flash: new THREE.MeshStandardMaterial({ color: 0x8d949c, roughness: 0.4, metalness: 0.6 }),
  smoke: new THREE.MeshStandardMaterial({ color: 0x5f6f73, roughness: 0.6, metalness: 0.4 }),
};
const leverMat = new THREE.MeshStandardMaterial({
  color: 0x2a2c2f,
  roughness: 0.5,
  metalness: 0.7,
});
const heBodyGeo = new THREE.SphereGeometry(0.065, 10, 8);
const canBodyGeo = new THREE.CylinderGeometry(0.045, 0.045, 0.13, 10);
const leverGeo = new THREE.BoxGeometry(0.02, 0.09, 0.015);

/** Small procedural grenade model (world or viewmodel use). */
export function createGrenadeMesh(kind: GrenadeKind): THREE.Group {
  const group = new THREE.Group();
  const body = new THREE.Mesh(kind === 'explosive' ? heBodyGeo : canBodyGeo, grenadeMats[kind]);
  body.castShadow = true;
  const lever = new THREE.Mesh(leverGeo, leverMat);
  lever.position.set(0.045, 0.04, 0);
  group.add(body, lever);
  return group;
}

// ---------------------------------------------------------------- smoke clouds

const PUFFS = 16;
const SMOKE_FADE_IN = 0.35;
const SMOKE_FADE_OUT = 3;

interface SmokeCloud {
  origin: THREE.Vector3;
  center: THREE.Vector3;
  age: number;
  group: THREE.Group;
  material: THREE.SpriteMaterial;
  puffs: {
    sprite: THREE.Sprite;
    base: THREE.Vector3;
    drift: number;
    size: number;
    delay: number;
  }[];
}
const clouds: SmokeCloud[] = [];

export function spawnSmokeCloud(position: THREE.Vector3): void {
  const material = new THREE.SpriteMaterial({
    map: getPuffTexture(),
    color: 0xb9bcbf,
    transparent: true,
    depthWrite: false,
    opacity: 0,
    fog: true,
  });
  const group = new THREE.Group();
  const cloud: SmokeCloud = {
    origin: position.clone(),
    center: new THREE.Vector3(position.x, position.y + 1.4, position.z),
    age: 0,
    group,
    material,
    puffs: [],
  };
  for (let i = 0; i < PUFFS; i++) {
    const a = (i / PUFFS) * Math.PI * 2 + Math.random() * 0.4;
    const r = (i % 3 === 0 ? 0.3 : 0.75) * SMOKE_RADIUS * Math.random();
    const base = new THREE.Vector3(
      position.x + Math.cos(a) * r,
      position.y + 0.6 + Math.random() * 2.4,
      position.z + Math.sin(a) * r,
    );
    const sprite = new THREE.Sprite(material);
    const size = 3.2 + Math.random() * 1.6;
    sprite.position.copy(position);
    sprite.scale.setScalar(0.01);
    group.add(sprite);
    cloud.puffs.push({ sprite, base, drift: Math.random() * Math.PI * 2, size, delay: i * 0.012 });
  }
  scene.add(group);
  clouds.push(cloud);
}

/** 0..1 how opaque a cloud is right now. */
function cloudDensity(c: SmokeCloud): number {
  const fadeIn = Math.min(1, c.age / SMOKE_FADE_IN);
  const fadeOut = Math.min(1, (SMOKE_DURATION - c.age) / SMOKE_FADE_OUT);
  return Math.max(0, Math.min(fadeIn, fadeOut));
}

function updateClouds(dt: number): void {
  for (let i = clouds.length - 1; i >= 0; i--) {
    const c = clouds[i]!;
    c.age += dt;
    if (c.age >= SMOKE_DURATION) {
      removeCloud(c);
      clouds.splice(i, 1);
      continue;
    }
    c.material.opacity = cloudDensity(c) * 0.92;
    for (const p of c.puffs) {
      const progress = THREE.MathUtils.clamp((c.age - p.delay) / 0.55, 0, 1);
      const grow = 1 - (1 - progress) ** 2;
      p.drift += dt * 0.35;
      p.sprite.position.lerpVectors(c.origin, p.base, grow);
      p.sprite.position.x += Math.sin(p.drift) * 0.25 * grow;
      p.sprite.position.y += c.age * 0.03 * grow;
      p.sprite.position.z += Math.cos(p.drift) * 0.25 * grow;
      p.sprite.scale.setScalar(Math.max(0.01, p.size * grow));
    }
  }
}

function removeCloud(c: SmokeCloud): void {
  scene.remove(c.group);
  c.material.dispose();
}

/**
 * True when a dense smoke cloud covers the segment from `a` to `b` (line of sight).
 * Each cloud is treated as a sphere; the sight line is blocked once it is thick enough.
 */
export function isSmokeBetween(a: THREE.Vector3, b: THREE.Vector3): boolean {
  if (clouds.length === 0) return false;
  const dx = b.x - a.x,
    dy = b.y - a.y,
    dz = b.z - a.z;
  const len2 = dx * dx + dy * dy + dz * dz;
  for (const c of clouds) {
    const density = cloudDensity(c);
    if (density < 0.5) continue;
    const radius = SMOKE_RADIUS * 0.85;
    const t =
      len2 > 0
        ? Math.max(
            0,
            Math.min(
              1,
              ((c.center.x - a.x) * dx + (c.center.y - a.y) * dy + (c.center.z - a.z) * dz) / len2,
            ),
          )
        : 0;
    const px = a.x + dx * t - c.center.x,
      py = (a.y + dy * t - c.center.y) * 0.8, // clouds are a little flatter than tall
      pz = a.z + dz * t - c.center.z;
    if (px * px + py * py + pz * pz < radius * radius) return true;
  }
  return false;
}

// ---------------------------------------------------------------- HE blasts

const BLAST_TIME = 0.45;
const DEBRIS_TIME = 1.6;

interface Blast {
  age: number;
  fireball: THREE.Mesh<THREE.IcosahedronGeometry, THREE.MeshBasicMaterial>;
  smoke: THREE.Sprite;
}
const blasts: Blast[] = [];

export function spawnExplosion(position: THREE.Vector3): void {
  const fireball = new THREE.Mesh(
    fireballGeo,
    new THREE.MeshBasicMaterial({
      color: 0xffb347,
      transparent: true,
      depthWrite: false,
      opacity: 1,
    }),
  );
  fireball.position.set(position.x, position.y + 0.4, position.z);
  fireball.scale.setScalar(0.4);
  const smoke = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: getPuffTexture(),
      color: 0x3a3634,
      transparent: true,
      depthWrite: false,
      opacity: 0,
    }),
  );
  smoke.position.set(position.x, position.y + 1.2, position.z);
  scene.add(fireball, smoke);
  blasts.push({ age: 0, fireball, smoke });
  const at = toListenerSpace(position);
  playNoise(1.1, 0.9, 700, at, 140);
  playNoise(0.25, 0.7, 4000, at, 140);
  playTone(55, 0.7, 'sine', 0.55, true, at);
}

function updateBlasts(dt: number): void {
  for (let i = blasts.length - 1; i >= 0; i--) {
    const b = blasts[i]!;
    b.age += dt;
    const t = b.age / BLAST_TIME;
    b.fireball.visible = t < 1;
    if (t < 1) {
      b.fireball.scale.setScalar(0.4 + t * 3.4);
      b.fireball.material.opacity = 1 - t;
      b.fireball.material.color.setHex(t < 0.3 ? 0xfff0b0 : 0xff8a3a);
    }
    const s = b.age / DEBRIS_TIME;
    const smokeMat = b.smoke.material;
    smokeMat.opacity = Math.max(0, Math.min(0.85, s * 6) * (1 - s));
    b.smoke.scale.setScalar(1.5 + s * 4);
    b.smoke.position.y += dt * 0.8;
    if (b.age >= DEBRIS_TIME) {
      scene.remove(b.fireball, b.smoke);
      b.fireball.material.dispose();
      smokeMat.dispose();
      blasts.splice(i, 1);
    }
  }
}

// ---------------------------------------------------------------- flashbang white-out

const BLIND_FADE = 2.2; // seconds of fade after the full-white part
let blindFull = 0; // seconds of solid white left
let blindFade = 0; // seconds of fade left
let blindEl: HTMLElement | null = null;

function getBlindEl(): HTMLElement {
  if (blindEl) return blindEl;
  const el = document.createElement('div');
  el.id = 'flashBlind';
  document.body.appendChild(el);
  blindEl = el;
  return el;
}

export function popFlash(position: THREE.Vector3): void {
  const at = toListenerSpace(position);
  playNoise(0.35, 0.8, 7000, at, 120);
  playTone(2400, 0.12, 'square', 0.15, true, at);
}

/** Blinds the local view; `strength` 0..1, `maxSeconds` of full white at strength 1. */
export function blindLocalPlayer(strength: number, maxSeconds: number): void {
  if (strength <= 0.02) return;
  const full = maxSeconds * strength * strength;
  const fade = BLIND_FADE * (0.4 + 0.6 * strength);
  // A new flash only ever makes it worse, never cuts an existing white-out short.
  if (full + fade > blindFull + blindFade) {
    blindFull = full;
    blindFade = fade;
  }
  if (strength > 0.35) playTone(3200, Math.min(3.5, 0.8 + full), 'sine', 0.06 * strength, true);
}

/** 0..1 current white-out amount. */
export function getBlindAmount(): number {
  if (blindFull > 0) return 1;
  return blindFade > 0 ? Math.min(1, blindFade / BLIND_FADE) : 0;
}

function updateBlind(dt: number): void {
  if (blindFull > 0) blindFull = Math.max(0, blindFull - dt);
  else if (blindFade > 0) blindFade = Math.max(0, blindFade - dt);
  const amount = getBlindAmount();
  if (amount === 0 && !blindEl) return;
  const el = getBlindEl();
  const opacity = amount.toFixed(3);
  if (el.style.opacity !== opacity) el.style.opacity = opacity;
}

// ---------------------------------------------------------------- lifecycle

export function updateGrenadeEffects(dt: number): void {
  if (clouds.length > 0) updateClouds(dt);
  if (blasts.length > 0) updateBlasts(dt);
  updateBlind(dt);
}

export function clearGrenadeEffects(): void {
  for (const c of clouds) removeCloud(c);
  clouds.length = 0;
  for (const b of blasts) {
    scene.remove(b.fireball, b.smoke);
    b.fireball.material.dispose();
    b.smoke.material.dispose();
  }
  blasts.length = 0;
  blindFull = 0;
  blindFade = 0;
  if (blindEl) blindEl.style.opacity = '0';
}
