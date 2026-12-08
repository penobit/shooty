// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';

async function freshQualityModule(): Promise<typeof import('./quality.ts')> {
  vi.resetModules();
  return import('./quality.ts');
}

describe('graphics quality settings', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal('devicePixelRatio', 2);
    vi.stubGlobal('innerWidth', 1280);
    vi.stubGlobal('innerHeight', 720);
  });

  it('uses medium by default and restores a valid saved preset', async () => {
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
    quality.setQuality('ultra');
    quality.setQuality('cinematic');
    expect(quality.getQualityName()).toBe('ultra');
    expect(localStorage.getItem('fps.quality')).toBe('ultra');
    expect(quality.needsReload()).toBe(true);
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
    expect(quality.graphicsMenuHtml()).toContain('data-quality="ultra"');
  });

  it('persists and synchronizes the FPS counter visibility', async () => {
    const counter = document.createElement('div');
    counter.id = 'fpsCounter';
    document.body.append(counter);
    const quality = await freshQualityModule();
    quality.setFpsShown(true);
    expect(quality.isFpsShown()).toBe(true);
    expect(localStorage.getItem('fps.showFps')).toBe('1');
    expect(counter.hidden).toBe(false);
    quality.setFpsShown(false);
    expect(localStorage.getItem('fps.showFps')).toBe('0');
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

  it('renders and updates graphics controls through the persistent menu listener', async () => {
    const msg = document.createElement('div');
    msg.id = 'msg';
    const counter = document.createElement('div');
    counter.id = 'fpsCounter';
    document.body.append(msg, counter);
    const quality = await freshQualityModule();
    msg.innerHTML = quality.graphicsMenuHtml();
    expect(msg.querySelector('.qBtn.active')?.getAttribute('data-quality')).toBe('medium');
    (msg.querySelector('[data-quality="high"]') as HTMLButtonElement).click();
    expect(quality.getQualityName()).toBe('high');
    expect(msg.querySelector('.qBtn.active')?.getAttribute('data-quality')).toBe('high');
    expect(msg.querySelector<HTMLElement>('.qNote')?.hidden).toBe(false);
    (msg.querySelector('.qToggle') as HTMLButtonElement).click();
    expect(quality.isFpsShown()).toBe(true);
    expect(counter.hidden).toBe(false);
    expect(msg.querySelector('.qToggle')?.textContent).toBe('SHOW FPS: ON');
    expect(quality.graphicsMenuHtml()).toContain('SHOW FPS: ON');
    msg.querySelector('.qToggle')?.remove();
    msg.querySelector('.qNote')?.remove();
    (msg.querySelector('[data-quality="low"]') as HTMLButtonElement).click();
    msg.click();
    msg.remove();
    counter.remove();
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
