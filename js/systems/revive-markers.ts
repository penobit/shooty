// "+" markers over downed teammates (bomb mode): drawn through walls like pings, with the
// bleed-out ring, seconds left and distance. Pulses while someone is reviving them.
// systems/downed.ts decides WHO gets a marker (teammates only) and calls syncReviveMarkers.
import * as THREE from 'three';
import { camera, scene } from '../core/scene.ts';

export interface ReviveMarkerEntry {
  id: string;
  /** World position of the downed body (the marker floats above it). */
  x: number;
  y: number;
  z: number;
  /** 0..1 of the bleed-out time left. */
  bleedFraction: number;
  bleedSeconds: number;
  /** 0..1 revive progress while a teammate revives them, else null. */
  reviveProgress: number | null;
}

const LIFT = 1.0; // metres above the body
const SIZE = 128;
const SCALE_PER_METRE = 0.045; // roughly constant on-screen size
const MIN_SCALE = 0.35;
const MAX_SCALE = 3.2;

interface Marker {
  sprite: THREE.Sprite;
  canvas: HTMLCanvasElement;
  texture: THREE.CanvasTexture;
  drawnKey: string;
}

const markers = new Map<string, Marker>();
const tmp = new THREE.Vector3();

function createMarker(): Marker {
  const canvas = document.createElement('canvas');
  canvas.width = SIZE;
  canvas.height = SIZE;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    fog: false,
  });
  const sprite = new THREE.Sprite(material);
  sprite.renderOrder = 1002;
  scene.add(sprite);
  return { sprite, canvas, texture, drawnKey: '' };
}

function disposeMarker(m: Marker): void {
  scene.remove(m.sprite);
  m.texture.dispose();
  m.sprite.material.dispose();
}

function draw(m: Marker, e: ReviveMarkerEntry, distance: number): void {
  const reviving = e.reviveProgress !== null;
  const ring = reviving ? (e.reviveProgress ?? 0) : e.bleedFraction;
  const key = `${Math.round(ring * 60)}|${Math.ceil(e.bleedSeconds)}|${Math.round(distance)}|${reviving}`;
  if (key === m.drawnKey) return;
  m.drawnKey = key;
  const ctx = m.canvas.getContext('2d');
  if (!ctx) return;
  const c = SIZE / 2;
  const cy = 46;
  ctx.clearRect(0, 0, SIZE, SIZE);
  // backing disc
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.beginPath();
  ctx.arc(c, cy, 34, 0, Math.PI * 2);
  ctx.fill();
  // ring: bleed-out time left (white -> red), or revive progress (green)
  const low = !reviving && e.bleedFraction < 0.3;
  ctx.lineWidth = 6;
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.beginPath();
  ctx.arc(c, cy, 38, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = reviving ? '#4be08a' : low ? '#ff5050' : '#ffffff';
  ctx.beginPath();
  ctx.arc(c, cy, 38, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, Math.max(0, ring)));
  ctx.stroke();
  // plus
  ctx.fillStyle = reviving ? '#ffffff' : '#4be08a';
  ctx.fillRect(c - 7, cy - 22, 14, 44);
  ctx.fillRect(c - 22, cy - 7, 44, 14);
  // seconds + distance
  ctx.font = 'bold 20px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 4;
  ctx.strokeStyle = 'rgba(0,0,0,0.8)';
  const label = `${Math.max(0, Math.ceil(e.bleedSeconds))}s · ${Math.round(distance)}m`;
  ctx.strokeText(label, c, 108);
  ctx.fillStyle = low ? '#ff8080' : '#ffffff';
  ctx.fillText(label, c, 108);
  m.texture.needsUpdate = true;
}

/** Scale for a sprite `distance` metres away so it keeps a roughly constant screen size. */
export function markerScale(distance: number): number {
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, distance * SCALE_PER_METRE));
}

/** Per frame: creates/updates/removes markers so exactly `entries` are shown. */
export function syncReviveMarkers(
  entries: readonly ReviveMarkerEntry[],
  now: number = performance.now(),
): void {
  const keep = new Set<string>();
  for (const e of entries) {
    keep.add(e.id);
    let m = markers.get(e.id);
    if (!m) {
      m = createMarker();
      markers.set(e.id, m);
    }
    m.sprite.position.set(e.x, e.y + LIFT, e.z);
    const distance = tmp.copy(m.sprite.position).distanceTo(camera.position);
    const pulse = e.reviveProgress !== null ? 1 + 0.12 * Math.sin(now / 90) : 1;
    m.sprite.scale.setScalar(markerScale(distance) * pulse);
    m.sprite.visible = true;
    draw(m, e, distance);
  }
  for (const [id, m] of markers) {
    if (keep.has(id)) continue;
    disposeMarker(m);
    markers.delete(id);
  }
}

export function clearReviveMarkers(): void {
  for (const m of markers.values()) disposeMarker(m);
  markers.clear();
}

/** Ids that currently have a marker (tests / debugging). */
export function getReviveMarkerIds(): string[] {
  return [...markers.keys()];
}
