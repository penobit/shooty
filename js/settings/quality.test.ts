// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';

async function freshQualityModule(): Promise<typeof import('./quality.ts')> {
  vi.resetModules();
  return import('./quality.ts');
}

// The store instance shared with the most recently imported quality module.
function currentStore(): Promise<typeof import('../storage/store.ts')> {
  return import('../storage/store.ts');
}

describe('graphics quality settings', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal('devicePixelRatio', 2);
    vi.stubGlobal('innerWidth', 1280);
    vi.stubGlobal('innerHeight', 720);
  });

  it('uses medium by default and restores a valid saved preset from the boot mirror', async () => {
    let quality = await freshQualityModule();
    expect(quality.getQualityName()).toBe('medium');
    expect(quality.needsReload()).toBe(false);

    localStorage.setItem('fps.quality', 'high');
    quality = await freshQualityModule();
    expect(quality.getQualityName()).toBe('high');
    expect(quality.getQuality().label).toBe('HIGH');
    expect(quality.needsReload()).toBe(false);
  });

  it('ignores unknown preset names without changing the saved or active choice', async () => {
    const quality = await freshQualityModule();
    const store = await currentStore();
    expect(quality.getQuality().label).toBe('MEDIUM');
    quality.setQuality('ultra');
    quality.setQuality('cinematic');
    expect(quality.getQualityName()).toBe('ultra');
    expect(store.getSetting('fps.quality', quality.isQualityName, 'low')).toBe('ultra');
    expect(localStorage.getItem('fps.quality')).toBe('ultra');
    expect(quality.needsReload()).toBe(true);
  });

  it('applies stored settings once the store has loaded and on later store changes', async () => {
    localStorage.setItem('fps.showFps', '1');
    const counter = document.createElement('div');
    counter.id = 'fpsCounter';
    counter.hidden = true;
    document.body.append(counter);
    const quality = await freshQualityModule();
    const store = await currentStore();
    const pixelRatios: number[] = [];
    const renderer = {
      shadowMap: { enabled: false, type: THREE.BasicShadowMap },
      setPixelRatio: (ratio: number) => pixelRatios.push(ratio),
      setSize: () => undefined,
    } as unknown as THREE.WebGLRenderer;
    quality.registerRenderTargets({ renderer });
    expect(pixelRatios).toEqual([1]);

    await store.initStore();
    await Promise.resolve();
    expect(quality.isFpsShown()).toBe(true);
    expect(counter.hidden).toBe(false);

    store.setSetting('fps.quality', 'low');
    expect(quality.getQualityName()).toBe('low');
    expect(pixelRatios).toEqual([1, 0.75]);
    store.setSetting('fps.showFps', false);
    expect(counter.hidden).toBe(true);
    expect(pixelRatios).toHaveLength(2);
    store.setSetting('fps.quality', 'bogus');
    expect(quality.getQualityName()).toBe('medium');
    counter.remove();
  });

  it('applies live quality settings to registered render targets', async () => {
    const quality = await freshQualityModule();
    const pixelRatios: number[] = [];
    const sizes: number[][] = [];
    const renderer = {
      shadowMap: { enabled: false, type: THREE.BasicShadowMap },
      setPixelRatio: (ratio: number) => pixelRatios.push(ratio),
      setSize: (width: number, height: number) => sizes.push([width, height]),
    } as unknown as THREE.WebGLRenderer;
    const scene = new THREE.Scene();
    const decor = new THREE.Object3D();
    decor.userData.decor = true;
    scene.add(decor);
    const pointLights = [new THREE.PointLight(), new THREE.PointLight(), new THREE.PointLight()];
    const envTexture = new THREE.Texture();

    quality.registerRenderTargets({ renderer, scene, pointLights, envTexture });
    quality.setQuality('low');
    expect(pixelRatios.at(-1)).toBe(0.75);
    expect(sizes.at(-1)).toEqual([1280, 720]);
    expect(renderer.shadowMap.enabled).toBe(false);
    expect(pointLights.every((item) => !item.visible)).toBe(true);
    expect(scene.environment).toBeNull();
    expect(decor.visible).toBe(false);

    quality.setQuality('high');
    expect(pointLights.slice(0, 2).every((item) => item.visible)).toBe(true);
    expect(pointLights[2]?.visible).toBe(true);
    expect(scene.environment).toBe(envTexture);
    expect(decor.visible).toBe(true);
    quality.setQuality('ultra');
    expect(pixelRatios.at(-1)).toBe(2);
  });

  it('persists and synchronizes the FPS counter visibility', async () => {
    const counter = document.createElement('div');
    counter.id = 'fpsCounter';
    document.body.append(counter);
    const quality = await freshQualityModule();
    const store = await currentStore();
    const isBool = (v: unknown): v is boolean => typeof v === 'boolean';
    quality.setFpsShown(true);
    expect(quality.isFpsShown()).toBe(true);
    expect(store.getSetting('fps.showFps', isBool, false)).toBe(true);
    expect(counter.hidden).toBe(false);
    quality.setFpsShown(false);
    expect(store.getSetting('fps.showFps', isBool, true)).toBe(false);
    expect(counter.hidden).toBe(true);
    counter.remove();
  });

  it('updates shadow bounds and drops stale shadow maps when quality changes', async () => {
    const quality = await freshQualityModule();
    const sun = new THREE.DirectionalLight();
    const dispose = vi.fn();
    sun.shadow.map = { dispose } as unknown as THREE.WebGLRenderTarget;
    quality.setArenaHalf(40);
    quality.registerRenderTargets({ sun });
    expect(sun.castShadow).toBe(true);
    expect(sun.shadow.camera.left).toBe(-48);
    expect(sun.shadow.camera.far).toBe(170);
    expect(sun.shadow.mapSize.x).toBe(1024);
    quality.setQuality('ultra');
    expect(dispose).toHaveBeenCalledOnce();
    expect(sun.shadow.map).toBeNull();
    expect(sun.shadow.mapSize.x).toBe(4096);
    expect(sun.shadow.normalBias).toBe(0.02);
    quality.applyQuality();
    expect(sun.shadow.mapSize.x).toBe(4096);
    sun.shadow.map = { dispose } as unknown as THREE.WebGLRenderTarget;
    quality.setQuality('low');
    expect(sun.castShadow).toBe(false);
    expect(dispose).toHaveBeenCalledTimes(2);
    quality.applyQuality();
    expect(dispose).toHaveBeenCalledTimes(2);
  });

  it('applies anisotropy once per shared texture and respects an unchanged value', async () => {
    const quality = await freshQualityModule();
    const scene = new THREE.Scene();
    const texture = new THREE.Texture();
    texture.anisotropy = 1;
    const material = new THREE.MeshStandardMaterial({ map: texture, roughnessMap: texture });
    scene.add(new THREE.Mesh(new THREE.BoxGeometry(), [material, material]));
    scene.add(new THREE.Mesh(new THREE.BoxGeometry(), material));
    quality.registerRenderTargets({ scene });
    expect(texture.anisotropy).toBe(4);
    const version = texture.version;
    quality.applyQuality();
    expect(texture.version).toBe(version);
    quality.setQuality('high');
    expect(texture.anisotropy).toBe(8);
    expect(texture.version).toBe(version + 1);
  });

  it('continues with in-memory choices when storage is unavailable', async () => {
    const get = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    try {
      const quality = await freshQualityModule();
      quality.setQuality('high');
      quality.setFpsShown(true);
      expect(quality.getQualityName()).toBe('high');
      expect(quality.isFpsShown()).toBe(true);
    } finally {
      get.mockRestore();
      set.mockRestore();
    }
  });
});
