// Search & destroy, client side: bomb site markers (ground ring + floating letter visible through
// walls), the planted bomb (blinking light, accelerating beeps), the detonation effect, and the
// hold-F plant / defuse offer for systems/hold-action.ts. The host is authoritative for every
// rule; this module only mirrors its RoundState (fed by systems/mp-game.ts).
import * as THREE from 'three';
import { scene, camera } from '../core/scene.ts';
import { player } from '../entities/player.ts';
import { getGroundHeight } from '../world/collision.ts';
import { playNoise, playTone } from '../audio/audio.ts';
import { toListenerSpace } from '../audio/spatial.ts';
import {
  BOMB_FUSE_MS,
  DEFUSE_RANGE,
  type BombSite,
  type RoundState,
  type TeamId,
} from '../net/protocol.ts';
import {
  clearHoldAction,
  endHoldAction,
  getActiveHoldAction,
  registerHoldActionProvider,
  setHoldActionProgress,
  type HoldActionCandidate,
} from './hold-action.ts';

const SITE_COLOR = 0xffb02e;
const LETTER_HEIGHT = 3.2; // metres above the site ground
const LETTER_SCALE = 0.05; // screen-space size (sizeAttenuation off)
/** Start a little inside the zone so the host (exact radius) never rejects a request. */
const RANGE_MARGIN = 0.15;
/** The host allows some slack while the action runs: keep offering it a bit past the range. */
const ACTIVE_SLACK = 0.4;
/** Round messages right after F was pressed may predate the host accepting the start. */
const START_GRACE_MS = 400;
const BLINK_MS = 90;
const EXPLOSION_MS = 1400;
const SHAKE_MS = 900;
const SHAKE_RANGE = 45;

// ---------------------------------------------------------------- hold-F offer (pure)

export interface BombHoldState {
  round: RoundState | null;
  myId: string;
  myTeam: TeamId;
  /** Alive, not downed, match running. */
  canAct: boolean;
  /** Local feet position. */
  x: number;
  y: number;
  z: number;
  /** The plant/defuse already running (keeps being offered with extra slack). */
  active: 'plant' | 'defuse' | null;
}

export function siteAt(
  sites: readonly BombSite[],
  x: number,
  z: number,
  slack = 0,
): BombSite | null {
  for (const s of sites) if (Math.hypot(x - s.x, z - s.z) <= s.radius + slack) return s;
  return null;
}

/** The plant / defuse the local player may start (or keep holding) right now. */
export function bombHoldCandidate(s: BombHoldState): HoldActionCandidate | null {
  const r = s.round;
  if (!r || !s.canAct) return null;
  // the host allows a single plant/defuse at a time
  if (r.action && r.action.player !== s.myId) return null;
  if (r.phase === 'live' && r.attackers === s.myTeam) {
    const slack = s.active === 'plant' ? ACTIVE_SLACK : -RANGE_MARGIN;
    return siteAt(r.sites, s.x, s.z, slack) ? { kind: 'plant', label: 'PLANT' } : null;
  }
  if (r.phase === 'planted' && r.attackers !== s.myTeam && r.bomb) {
    const range = DEFUSE_RANGE + (s.active === 'defuse' ? ACTIVE_SLACK : -RANGE_MARGIN);
    const d = Math.hypot(s.x - r.bomb.x, s.y - r.bomb.y, s.z - r.bomb.z);
    return d <= range ? { kind: 'defuse', label: 'DEFUSE' } : null;
  }
  return null;
}

/** Seconds between two bomb beeps: 1 s on a fresh fuse down to 0.12 s at the end. */
export function beepInterval(remainingMs: number, fuseMs: number = BOMB_FUSE_MS): number {
  const k = Math.min(1, Math.max(0, remainingMs / fuseMs));
  return 0.12 + 0.88 * k * k;
}

// ---------------------------------------------------------------- hold-F binding

export interface BombBinding {
  myId: string;
  getRound: () => RoundState | null;
  getMyTeam: () => TeamId;
  canAct: () => boolean;
}

let binding: BombBinding | null = null;
let unregisterProvider: (() => void) | null = null;

/** Hold-F provider registered with systems/hold-action.ts while a bomb match runs. */
export function getBombHoldCandidate(): HoldActionCandidate | null {
  const b = binding;
  if (!b) return null;
  const active = getActiveHoldAction();
  return bombHoldCandidate({
    round: b.getRound(),
    myId: b.myId,
    myTeam: b.getMyTeam(),
    canAct: b.canAct(),
    x: player.pos.x,
    y: player.pos.y - player.stanceHeight,
    z: player.pos.z,
    active: active?.kind === 'plant' || active?.kind === 'defuse' ? active.kind : null,
  });
}

/** Starts offering plant/defuse. Returns the unbind function (also called by clearBomb). */
export function bindBombHold(b: BombBinding): () => void {
  unbindBombHold();
  binding = b;
  unregisterProvider = registerHoldActionProvider(getBombHoldCandidate, 10);
  return unbindBombHold;
}

export function unbindBombHold(): void {
  unregisterProvider?.();
  unregisterProvider = null;
  binding = null;
}

/**
 * Mirrors the host's view of the local plant/defuse after a 'round' message: progress while it is
 * ours, dropped once the host completed or cancelled it (or someone else is acting).
 */
export function syncBombHoldAction(
  round: RoundState,
  myId: string,
  now: number = performance.now(),
): void {
  const active = getActiveHoldAction();
  if (!active || (active.kind !== 'plant' && active.kind !== 'defuse')) return;
  const a = round.action;
  if (a && a.player === myId && a.kind === active.kind) {
    setHoldActionProgress(a.remainingMs, now);
    return;
  }
  const finished =
    round.phase === 'post' ||
    round.phase === 'pre' ||
    (active.kind === 'plant' && round.phase === 'planted');
  if (finished || a || now - active.startedAt > START_GRACE_MS) clearHoldAction();
}

/** Per frame: a start the host silently rejected would never finish — give up on it. */
export function expireStaleBombAction(now: number = performance.now()): void {
  const active = getActiveHoldAction();
  if (!active || (active.kind !== 'plant' && active.kind !== 'defuse')) return;
  if (now > active.endsAt + 1500) endHoldAction();
}

// ---------------------------------------------------------------- visuals

interface SiteVisual {
  group: THREE.Group;
  disposables: { dispose(): void }[];
}

let siteVisuals: SiteVisual[] = [];
let bombGroup: THREE.Group | null = null;
let bombLight: THREE.MeshBasicMaterial | null = null;
let bombDisposables: { dispose(): void }[] = [];
let plantedKey = '';
let nextBeepAt = 0;
let blinkUntil = 0;
let explosion: { mesh: THREE.Mesh; startedAt: number } | null = null;
let shake: { startedAt: number; amp: number } | null = null;
let flashEl: HTMLElement | null = null;
const shakeOffset = new THREE.Vector3();

function letterTexture(letter: string): THREE.Texture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.arc(64, 64, 54, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = '#ffb02e';
  ctx.stroke();
  ctx.font = 'bold 76px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(letter, 64, 68);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildSite(site: BombSite): SiteVisual {
  const group = new THREE.Group();
  group.name = `bombSite${site.id}`;
  const y = getGroundHeight(site.x, site.z, 0);
  group.position.set(site.x, y + 0.03, site.z);
  const ringGeo = new THREE.RingGeometry(Math.max(0.1, site.radius - 0.18), site.radius, 48);
  const ringMat = new THREE.MeshBasicMaterial({
    color: SITE_COLOR,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.rotation.x = -Math.PI / 2;
  const fillGeo = new THREE.CircleGeometry(site.radius, 48);
  const fillMat = new THREE.MeshBasicMaterial({
    color: SITE_COLOR,
    transparent: true,
    opacity: 0.08,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const fill = new THREE.Mesh(fillGeo, fillMat);
  fill.rotation.x = -Math.PI / 2;
  fill.position.y = -0.005;
  group.add(ring, fill);
  const disposables: { dispose(): void }[] = [ringGeo, ringMat, fillGeo, fillMat];
  const tex = letterTexture(site.id);
  const spriteMat = new THREE.SpriteMaterial({
    ...(tex ? { map: tex } : { color: SITE_COLOR }),
    transparent: true,
    opacity: 0.6,
    depthTest: false,
    depthWrite: false,
    sizeAttenuation: false,
  });
  const sprite = new THREE.Sprite(spriteMat);
  sprite.scale.set(LETTER_SCALE, LETTER_SCALE, 1);
  sprite.position.y = LETTER_HEIGHT;
  sprite.renderOrder = 999;
  group.add(sprite);
  disposables.push(spriteMat);
  if (tex) disposables.push(tex);
  scene.add(group);
  return { group, disposables };
}

/** Builds the site markers for a bomb match (replaces previous ones). */
export function showBombSites(sites: readonly BombSite[]): void {
  clearSiteVisuals();
  siteVisuals = sites.map(buildSite);
}

function clearSiteVisuals(): void {
  for (const v of siteVisuals) {
    scene.remove(v.group);
    for (const d of v.disposables) d.dispose();
  }
  siteVisuals = [];
}

function buildBomb(x: number, y: number, z: number): void {
  removeBombMesh();
  const group = new THREE.Group();
  group.name = 'plantedBomb';
  group.position.set(x, y, z);
  const bodyGeo = new THREE.BoxGeometry(0.34, 0.12, 0.24);
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x2b2f26, roughness: 0.8 });
  const body = new THREE.Mesh(bodyGeo, bodyMat);
  body.position.y = 0.06;
  const padGeo = new THREE.BoxGeometry(0.16, 0.02, 0.1);
  const padMat = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.5 });
  const pad = new THREE.Mesh(padGeo, padMat);
  pad.position.set(-0.05, 0.13, 0);
  const lightGeo = new THREE.SphereGeometry(0.025, 10, 8);
  const lightMat = new THREE.MeshBasicMaterial({ color: 0x400000 });
  const light = new THREE.Mesh(lightGeo, lightMat);
  light.position.set(0.11, 0.14, 0);
  group.add(body, pad, light);
  scene.add(group);
  bombGroup = group;
  bombLight = lightMat;
  bombDisposables = [bodyGeo, bodyMat, padGeo, padMat, lightGeo, lightMat];
}

function removeBombMesh(): void {
  if (bombGroup) scene.remove(bombGroup);
  for (const d of bombDisposables) d.dispose();
  bombGroup = null;
  bombLight = null;
  bombDisposables = [];
  plantedKey = '';
}

function flashScreen(strength: number): void {
  if (typeof document === 'undefined') return;
  if (!flashEl) {
    flashEl = document.createElement('div');
    flashEl.id = 'bombFlash';
    flashEl.style.cssText =
      'position:fixed;inset:0;background:#fff7e0;opacity:0;pointer-events:none;z-index:19;' +
      'transition:opacity 1.2s ease-out;';
    document.body.appendChild(flashEl);
  }
  const el = flashEl;
  el.style.transition = 'none';
  el.style.opacity = String(Math.min(1, strength));
  // next frame: fade out
  requestAnimationFrame(() => {
    el.style.transition = 'opacity 1.2s ease-out';
    el.style.opacity = '0';
  });
}

/** Big boom at the bomb: fireball, flash, sound, camera shake when close. */
export function detonateBomb(
  x: number,
  y: number,
  z: number,
  now: number = performance.now(),
): void {
  removeBombMesh();
  endExplosion();
  const geo = new THREE.SphereGeometry(1, 20, 14);
  const mat = new THREE.MeshBasicMaterial({
    color: 0xffa040,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y + 0.5, z);
  mesh.scale.setScalar(0.5);
  scene.add(mesh);
  explosion = { mesh, startedAt: now };
  const dist = camera.position.distanceTo(mesh.position);
  const near = Math.max(0, 1 - dist / SHAKE_RANGE);
  if (near > 0) shake = { startedAt: now, amp: 0.45 * near };
  flashScreen(0.25 + near * 0.75);
  const pos = toListenerSpace({ x, y: y + 0.5, z });
  playNoise(2.2, 0.9, 520, pos, 220);
  playNoise(0.6, 0.6, 2400, pos, 220);
  playTone(48, 1.6, 'sine', 0.55);
  playTone(70, 1.1, 'triangle', 0.35);
}

function endExplosion(): void {
  if (!explosion) return;
  scene.remove(explosion.mesh);
  explosion.mesh.geometry.dispose();
  (explosion.mesh.material as THREE.Material).dispose();
  explosion = null;
}

/**
 * Applies a round snapshot to the world: plants / removes the bomb mesh and triggers the
 * detonation when the round ended with 'detonated'.
 */
export function syncBombRound(
  round: RoundState,
  prev: RoundState | null,
  now: number = performance.now(),
): void {
  if (siteVisuals.length === 0 && round.sites.length > 0) showBombSites(round.sites);
  const b = round.bomb;
  if (round.phase === 'post' && round.reason === 'detonated') {
    const wasLive = prev?.phase === 'planted' || plantedKey !== '';
    const at = b ?? prev?.bomb ?? null;
    if (wasLive && at) detonateBomb(at.x, at.y, at.z, now);
    else removeBombMesh();
    return;
  }
  if (!b || round.phase === 'pre') {
    removeBombMesh();
    return;
  }
  const key = `${round.round}:${b.x},${b.y},${b.z}`;
  if (key !== plantedKey) {
    buildBomb(b.x, b.y, b.z);
    plantedKey = key;
    nextBeepAt = now;
  }
}

/**
 * Per frame: bomb light + beeps (while planted, `remainingMs` = fuse left), fireball growth and
 * camera shake. Call after the camera has been positioned for the frame.
 */
export function updateBombVisuals(
  round: RoundState | null,
  remainingMs: number,
  now: number = performance.now(),
): void {
  if (bombGroup && round?.phase === 'planted') {
    if (now >= nextBeepAt) {
      const p = bombGroup.position;
      playTone(remainingMs < 10_000 ? 2100 : 1800, 0.07, 'square', 0.07, true, toListenerSpace(p));
      nextBeepAt = now + beepInterval(remainingMs) * 1000;
      blinkUntil = now + BLINK_MS;
    }
    bombLight?.color.setHex(now < blinkUntil ? 0xff2020 : 0x400000);
  }
  if (explosion) {
    const k = (now - explosion.startedAt) / EXPLOSION_MS;
    if (k >= 1) endExplosion();
    else {
      explosion.mesh.scale.setScalar(0.5 + 9 * Math.sqrt(k));
      (explosion.mesh.material as THREE.MeshBasicMaterial).opacity = 0.9 * (1 - k);
    }
  }
  if (shake) {
    const k = (now - shake.startedAt) / SHAKE_MS;
    if (k >= 1 || k < 0) shake = null;
    else {
      const a = shake.amp * (1 - k);
      shakeOffset.set((Math.random() - 0.5) * a, (Math.random() - 0.5) * a, 0);
      camera.position.add(shakeOffset);
    }
  }
}

export function getPlantedBombPosition(): THREE.Vector3 | null {
  return bombGroup ? bombGroup.position : null;
}

/** Removes every bomb visual and the hold-F offer (match left / mode changed). */
export function clearBomb(): void {
  unbindBombHold();
  clearSiteVisuals();
  removeBombMesh();
  endExplosion();
  shake = null;
  flashEl?.remove();
  flashEl = null;
}
