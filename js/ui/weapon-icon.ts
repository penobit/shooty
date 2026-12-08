import * as THREE from 'three';
import { buildFirearmModel } from '../models/weapons/firearms.ts';
import { buildKnife } from '../models/weapons/knife.ts';
import { FIREARM_CATALOG } from '../weapons/catalog.ts';
import type { WeaponKey } from '../weapons/types.ts';

// The feed icons are small renders of the same procedural models used in-game, cached as data
// URLs so each weapon is only rendered once. WebGL may be unavailable (or destroyed later); in
// that case callers fall back to a text label.
const ICON_SIZE = 64;
const urls = new Map<WeaponKey, string>();
const scene = new THREE.Scene();
const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 100);
let renderer: THREE.WebGLRenderer | null = null;
let unavailable = false;

function getRenderer(): THREE.WebGLRenderer | null {
  if (renderer || unavailable) return renderer;
  if (
    typeof WebGLRenderingContext === 'undefined' &&
    typeof WebGL2RenderingContext === 'undefined'
  ) {
    unavailable = true;
    return null;
  }
  try {
    const r = new THREE.WebGLRenderer({
      alpha: true,
      antialias: true,
      preserveDrawingBuffer: true,
    });
    r.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    r.setSize(ICON_SIZE, ICON_SIZE, false);
    r.setClearColor(0x000000, 0);
    scene.add(new THREE.AmbientLight(0xffffff, 2.2));
    const light = new THREE.DirectionalLight(0xffffff, 3);
    light.position.set(2, 4, -3);
    scene.add(light);
    renderer = r;
  } catch {
    unavailable = true;
    renderer = null;
  }
  return renderer;
}

function weaponName(weapon: WeaponKey): string {
  return weapon === 'knife' ? 'Knife' : FIREARM_CATALOG[weapon].name;
}

export function weaponIconUrl(weapon: WeaponKey): string | null {
  const cached = urls.get(weapon);
  if (cached) return cached;
  const r = getRenderer();
  if (!r) return null;
  const model = weapon === 'knife' ? buildKnife() : buildFirearmModel(weapon, false);
  try {
    scene.add(model);
    const bounds = new THREE.Box3().setFromObject(model);
    const center = bounds.getCenter(new THREE.Vector3());
    const size = bounds.getSize(new THREE.Vector3());
    const radius = Math.max(size.length() * 0.6, 0.35);
    camera.position
      .copy(center)
      .add(new THREE.Vector3(1.7, 0.7, -1.1).normalize().multiplyScalar(radius * 3));
    camera.up.set(0, 1, 0);
    camera.lookAt(center);
    camera.left = -radius;
    camera.right = radius;
    camera.top = radius;
    camera.bottom = -radius;
    camera.near = 0.01;
    camera.far = radius * 8;
    camera.updateProjectionMatrix();
    r.render(scene, camera);
    const url = r.domElement.toDataURL('image/png');
    urls.set(weapon, url);
    return url;
  } catch {
    return null;
  } finally {
    scene.remove(model);
    model.traverse((part) => {
      if (part instanceof THREE.Mesh) part.geometry.dispose();
    });
  }
}

export function buildWeaponIcon(weapon: WeaponKey): HTMLElement {
  const url = weaponIconUrl(weapon);
  const img = document.createElement('img');
  img.className = 'mpFeedWeapon';
  img.alt = '';
  img.title = weaponName(weapon);
  if (url) {
    img.src = url;
    return img;
  }
  const fallback = document.createElement('span');
  fallback.className = 'mpFeedWeapon mpFeedWeaponFallback';
  fallback.title = weaponName(weapon);
  fallback.textContent = weaponFallbackLabel(weapon);
  return fallback;
}

function weaponFallbackLabel(weapon: WeaponKey): string {
  if (weapon === 'knife') return 'K';
  switch (FIREARM_CATALOG[weapon].category) {
    case 'Pistols':
      return 'P';
    case 'Shotguns':
      return 'SG';
    case 'SMGs':
      return 'SM';
    case 'Rifles':
      return 'AR';
    case 'Sniper rifles':
      return 'SR';
    case 'Machine guns':
      return 'MG';
  }
}

export function buildHeadshotIcon(): HTMLElement {
  const icon = document.createElement('span');
  icon.className = 'mpFeedHeadshot';
  icon.title = 'Headshot';
  icon.setAttribute('role', 'img');
  icon.setAttribute('aria-label', 'Headshot');
  icon.innerHTML =
    '<svg viewBox="0 0 16 16" aria-hidden="true">' +
    '<circle cx="8" cy="8" r="5.2" fill="none" stroke="currentColor" stroke-width="1.6"/>' +
    '<circle cx="8" cy="8" r="1.7" fill="currentColor"/>' +
    '<path d="M8 0.8v2.4M8 12.8v2.4M0.8 8h2.4M12.8 8h2.4" ' +
    'stroke="currentColor" stroke-width="1.6"/>' +
    '</svg>';
  return icon;
}
