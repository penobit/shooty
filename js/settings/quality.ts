import * as THREE from 'three';
import { getSetting, initStore, onStoreChange, setSetting } from '../storage/store.ts';

// Graphics quality presets: persisted choice (IndexedDB store) and live application.
// This module imports only the store (no game modules) so core/, world/ and utils/ can import it
// without cycles. The renderer, scene, sun, lamps and env texture are handed over
// via registerRenderTargets() by scene.js / lighting.js.

export type QualityName = 'low' | 'medium' | 'high' | 'ultra';

export interface QualityPreset {
  label: string;
  pixelRatio: (dpr: number) => number;
  texSize: number;
  antialias: boolean;
  shadows: boolean;
  shadowSize: number;
  shadowType: THREE.ShadowMapType;
  shadowExtent: number;
  shadowNormalBias: number;
  pointLights: number;
  anisotropy: number;
  environment: boolean;
  decor: boolean;
}

export interface RenderTargets {
  renderer: THREE.WebGLRenderer | null;
  scene: THREE.Scene | null;
  sun: THREE.DirectionalLight | null;
  pointLights: THREE.PointLight[];
  envTexture: THREE.Texture | null;
}

// Same key names as the legacy localStorage entries, which js/storage/store.ts migrates.
export const QUALITY_KEY = 'fps.quality';
export const FPS_KEY = 'fps.showFps';
const DEFAULT_QUALITY: QualityName = 'medium';

const SHADOW_NEAR = 10; // sun is ~50 m out; arena depth range is ~25..70 m
const SHADOW_FAR = 90;

// texSize: resolution of the procedural PBR maps. antialias: renderer creation option.
// Both are fixed when the page loads, so changing them in the menu needs a reload.
// Everything else (pixel ratio, shadows, lamps, anisotropy, decor, environment) applies live.
export const QUALITY_PRESETS: Record<QualityName, QualityPreset> = {
  low: {
    label: 'LOW',
    pixelRatio: () => 0.75,
    texSize: 256,
    antialias: false,
    shadows: false,
    shadowSize: 1024,
    shadowType: THREE.PCFShadowMap,
    shadowExtent: 36,
    shadowNormalBias: 0.05,
    pointLights: 0,
    anisotropy: 1,
    environment: false,
    decor: false,
  },
  medium: {
    label: 'MEDIUM',
    pixelRatio: () => 1,
    texSize: 256,
    antialias: true,
    shadows: true,
    shadowSize: 1024,
    shadowType: THREE.PCFShadowMap,
    shadowExtent: 36,
    shadowNormalBias: 0.05,
    pointLights: 2,
    anisotropy: 4,
    environment: true,
    decor: false,
  },
  high: {
    label: 'HIGH',
    pixelRatio: (dpr) => Math.min(dpr, 1.5),
    texSize: 512,
    antialias: true,
    shadows: true,
    shadowSize: 2048,
    shadowType: THREE.PCFSoftShadowMap,
    shadowExtent: 36,
    shadowNormalBias: 0.03,
    pointLights: 4,
    anisotropy: 8,
    environment: true,
    decor: true,
  },
  ultra: {
    label: 'ULTRA',
    pixelRatio: (dpr) => Math.min(dpr, 2),
    texSize: 512,
    antialias: true,
    shadows: true,
    shadowSize: 4096,
    shadowType: THREE.PCFSoftShadowMap,
    shadowExtent: 36,
    shadowNormalBias: 0.02,
    pointLights: 4,
    anisotropy: 16,
    environment: true,
    decor: true,
  },
};

export const QUALITY_NAMES = Object.keys(QUALITY_PRESETS) as QualityName[];

export function isQualityName(value: unknown): value is QualityName {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(QUALITY_PRESETS, value);
}

function isBoolean(value: unknown): value is boolean {
  return typeof value === 'boolean';
}

// The renderer (antialias) and the procedural textures (texSize) read the preset while the
// modules evaluate, before IndexedDB has answered. A synchronous localStorage mirror of the
// last chosen preset keeps them in line with the stored setting on the next page load.
// The store stays the source of truth; the mirror is only the boot-time fallback.
function readBootMirror(): QualityName | null {
  try {
    const v = localStorage.getItem(QUALITY_KEY);
    return isQualityName(v) ? v : null;
  } catch {
    return null;
  }
}
function writeBootMirror(name: QualityName): void {
  try {
    localStorage.setItem(QUALITY_KEY, name);
  } catch {
    /* storage unavailable: the store still keeps the choice */
  }
}

const bootName: QualityName = readBootMirror() ?? DEFAULT_QUALITY;
// The preset the renderer and textures were built with on this page load (first getQuality()).
let loadedName: QualityName | null = null;
// The preset last pushed into the render targets, so store notifications only re-apply on change.
let appliedName: QualityName | null = null;

const targets: RenderTargets = {
  renderer: null,
  scene: null,
  sun: null,
  pointLights: [],
  envTexture: null,
};

// Current arena half-width, used to widen the sun's shadow frustum on big maps.
let arenaHalf = 24;
export function setArenaHalf(half: number): void {
  arenaHalf = half;
}

export function getQualityName(): QualityName {
  return getSetting(QUALITY_KEY, isQualityName, bootName);
}

export function getQuality(): QualityPreset {
  const name = getQualityName();
  loadedName ??= name;
  return QUALITY_PRESETS[name];
}

// True when the antialiasing or texture resolution differs from what is running now.
export function needsReload(): boolean {
  const current = getQualityName();
  const a = QUALITY_PRESETS[current],
    b = QUALITY_PRESETS[loadedName ?? current];
  return a.antialias !== b.antialias || a.texSize !== b.texSize;
}

export function isFpsShown(): boolean {
  return getSetting(FPS_KEY, isBoolean, false);
}

export function setFpsShown(on: boolean): void {
  setSetting(FPS_KEY, !!on);
  syncFpsCounter();
}

function syncFpsCounter(): void {
  if (typeof document === 'undefined') return;
  const el = document.getElementById('fpsCounter');
  if (el) el.hidden = !isFpsShown();
}

// Scene objects that live outside this module. Anything passed here is optional.
export function registerRenderTargets(t: Partial<RenderTargets>): void {
  Object.assign(targets, t);
  applyQuality();
}

export function setQuality(name: string): void {
  if (!isQualityName(name)) return;
  writeBootMirror(name);
  setSetting(QUALITY_KEY, name);
  // The store listener below normally applies it already; this covers a cleared listener set.
  if (appliedName !== name) applyQuality();
}

/** Re-applies the stored preset and FPS counter if they changed (e.g. once the store has loaded). */
export function applyStoredQuality(): void {
  if (appliedName !== getQualityName()) applyQuality();
  else syncFpsCounter();
}

// Pushes the current preset into the renderer, lights, scene and textures.
export function applyQuality(): void {
  appliedName = getQualityName();
  const q = getQuality();
  const { renderer, scene, sun, pointLights, envTexture } = targets;

  if (renderer) {
    renderer.setPixelRatio(q.pixelRatio(devicePixelRatio));
    renderer.setSize(innerWidth, innerHeight);
    renderer.shadowMap.enabled = q.shadows;
    renderer.shadowMap.type = q.shadowType;
  }
  if (sun) applySun(sun, q);

  // Hidden lights are skipped by the renderer, so they also drop out of the shader light count.
  pointLights.forEach((light, i) => {
    light.visible = i < q.pointLights;
  });

  if (scene) {
    scene.environment = q.environment && envTexture ? envTexture : null;
    scene.traverse((o: THREE.Object3D) => {
      if (o.userData.decor) o.visible = q.decor;
    });
    setAnisotropy(scene, q.anisotropy);
  }
  syncFpsCounter();
}

function applySun(sun: THREE.DirectionalLight, q: QualityPreset): void {
  sun.castShadow = q.shadows;
  if (!q.shadows) {
    if (sun.shadow.map) {
      sun.shadow.map.dispose();
      sun.shadow.map = null;
    }
    return;
  }
  // The shadow map is allocated lazily at its current size, so drop it when the size changes.
  if (sun.shadow.mapSize.x !== q.shadowSize) {
    sun.shadow.mapSize.set(q.shadowSize, q.shadowSize);
    if (sun.shadow.map) {
      sun.shadow.map.dispose();
      sun.shadow.map = null;
    }
  }
  sun.shadow.normalBias = q.shadowNormalBias;
  const sc = sun.shadow.camera;
  const extent = Math.max(q.shadowExtent, arenaHalf + 8);
  sc.left = -extent;
  sc.right = extent;
  sc.top = extent;
  sc.bottom = -extent;
  sc.near = SHADOW_NEAR;
  sc.far = SHADOW_FAR + arenaHalf * 2;
  sc.updateProjectionMatrix();
}

// Updates every texture reachable from the scene. needsUpdate re-uploads the canvas data.
function setAnisotropy(root: THREE.Object3D, aniso: number): void {
  const seen = new Set<THREE.Texture>();
  root.traverse((o: THREE.Object3D) => {
    const m = o as THREE.Object3D & { material?: THREE.Material | THREE.Material[] };
    if (!m.material) return;
    for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
      for (const key in mat) {
        const t = mat[key as keyof THREE.Material] as unknown as THREE.Texture | null | undefined;
        if (!t || !t.isTexture || seen.has(t)) continue;
        seen.add(t);
        if (t.anisotropy !== aniso) {
          t.anisotropy = aniso;
          t.needsUpdate = true;
        }
      }
    }
  });
}

// ---------- store sync ----------

// Settings live in the IndexedDB store. Its values arrive asynchronously at boot (initStore()
// is idempotent, main.ts awaits the same promise) and may change from the settings panel.
onStoreChange((section) => {
  if (section === 'settings') applyStoredQuality();
});
void initStore().then(applyStoredQuality, () => undefined);

syncFpsCounter();
