import * as THREE from 'three';
import { buildFirearmModel } from '../../models/weapons/firearms.ts';
import { FIREARM_CATALOG, type FirearmKey } from '../../weapons/catalog.ts';
import { buildWeaponIcon } from '../weapon-icon.ts';

const TURN_SPEED = 0.45; // radians per second

export function webglAvailable(): boolean {
  return (
    typeof WebGLRenderingContext !== 'undefined' || typeof WebGL2RenderingContext !== 'undefined'
  );
}

/**
 * Big turntable preview of one firearm. Owns a small WebGLRenderer that is created on connect
 * and disposed on disconnect; falls back to the 2D weapon icon when WebGL is unavailable.
 */
export class LoadoutWeaponPreviewElement extends HTMLElement {
  private weaponKey: FirearmKey | null = null;
  private renderer: THREE.WebGLRenderer | null = null;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 100);
  private readonly pivot = new THREE.Group();
  private readonly models = new Map<FirearmKey, THREE.Group>();
  private extent = 1;
  private frame = 0;
  private lastTime = 0;
  private lastWidth = 0;
  private lastHeight = 0;
  private resizeObserver: ResizeObserver | null = null;
  private fallbackFailed = false;

  get weapon(): FirearmKey | null {
    return this.weaponKey;
  }

  set weapon(key: FirearmKey | null) {
    if (key === this.weaponKey) return;
    this.weaponKey = key;
    this.dataset.weapon = key ?? '';
    if (this.isConnected) this.show();
  }

  /** True while a WebGL renderer drives the preview (false in the 2D fallback). */
  get usesWebGL(): boolean {
    return this.renderer !== null;
  }

  connectedCallback(): void {
    this.classList.add('loadoutPreview');
    if (!this.renderer && !this.fallbackFailed) this.createRenderer();
    this.show();
  }

  disconnectedCallback(): void {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    if (this.renderer) {
      this.renderer.domElement.remove();
      this.renderer.dispose();
      this.renderer.forceContextLoss();
      this.renderer = null;
    }
    this.lastWidth = 0;
    this.lastHeight = 0;
    for (const model of this.models.values()) {
      model.traverse((part) => {
        if (part instanceof THREE.Mesh) part.geometry.dispose();
      });
    }
    this.models.clear();
    this.pivot.clear();
    this.scene.clear();
    this.fallbackFailed = false;
  }

  private createRenderer(): void {
    if (!webglAvailable()) {
      this.fallbackFailed = true;
      return;
    }
    try {
      const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      renderer.setClearColor(0x000000, 0);
      renderer.domElement.className = 'loadoutPreviewCanvas';
      this.scene.add(new THREE.AmbientLight(0xffffff, 2));
      const key = new THREE.DirectionalLight(0xffffff, 3);
      key.position.set(2, 4, 3);
      const rim = new THREE.DirectionalLight(0xffb070, 1.6);
      rim.position.set(-3, 1, -2);
      this.pivot.rotation.y = Math.PI / 2; // start on the side profile
      this.scene.add(key, rim, this.pivot);
      this.renderer = renderer;
      if (typeof ResizeObserver !== 'undefined') {
        this.resizeObserver = new ResizeObserver(() => this.draw());
        this.resizeObserver.observe(this);
      }
    } catch {
      this.fallbackFailed = true;
      this.renderer = null;
    }
  }

  private show(): void {
    const key = this.weaponKey;
    this.setAttribute('role', 'img');
    this.setAttribute('aria-label', key ? `${FIREARM_CATALOG[key].name} preview` : 'No weapon');
    if (!this.renderer) {
      this.replaceChildren();
      if (key) {
        const icon = buildWeaponIcon(key);
        icon.classList.add('loadoutPreviewIcon');
        this.append(icon);
      }
      this.classList.add('loadoutPreviewFallback');
      return;
    }
    this.classList.remove('loadoutPreviewFallback');
    if (this.renderer.domElement.parentElement !== this)
      this.replaceChildren(this.renderer.domElement);
    this.pivot.clear();
    if (!key) {
      this.renderer.clear();
      return;
    }
    let model = this.models.get(key);
    if (!model) {
      model = buildFirearmModel(key, false);
      // centre the model on the pivot so the turntable spins around its middle
      const center = new THREE.Box3().setFromObject(model).getCenter(new THREE.Vector3());
      model.position.sub(center);
      this.models.set(key, model);
    }
    this.pivot.add(model);
    const size = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3());
    this.extent = Math.max(size.length() * 0.55, 0.35);
    this.camera.position.set(0, this.extent * 0.6, this.extent * 4);
    this.camera.lookAt(0, 0, 0);
    this.camera.near = 0.01;
    this.camera.far = this.extent * 10;
    if (!this.frame) {
      this.lastTime = performance.now();
      this.frame = requestAnimationFrame((t) => this.tick(t));
    }
    this.draw();
  }

  private tick(time: number): void {
    if (!this.renderer || !this.isConnected) {
      this.frame = 0;
      return;
    }
    const dt = Math.min((time - this.lastTime) / 1000, 0.1);
    this.lastTime = time;
    this.pivot.rotation.y += dt * TURN_SPEED;
    this.draw();
    this.frame = requestAnimationFrame((t) => this.tick(t));
  }

  private draw(): void {
    if (!this.renderer || !this.weaponKey) return;
    const width = this.clientWidth;
    const height = this.clientHeight;
    if (!width || !height) return;
    const aspect = width / height;
    this.camera.left = -this.extent * aspect;
    this.camera.right = this.extent * aspect;
    this.camera.top = this.extent;
    this.camera.bottom = -this.extent;
    this.camera.updateProjectionMatrix();
    if (width !== this.lastWidth || height !== this.lastHeight) {
      this.lastWidth = width;
      this.lastHeight = height;
      this.renderer.setSize(width, height, false);
    }
    this.renderer.render(this.scene, this.camera);
  }
}

if (!customElements.get('loadout-weapon-preview')) {
  customElements.define('loadout-weapon-preview', LoadoutWeaponPreviewElement);
}
