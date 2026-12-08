import { describe, expect, it, vi } from 'vitest';

const setup = vi.hoisted(() => ({
  register: vi.fn(),
  append: vi.fn(),
  setSize: vi.fn(),
  dispose: vi.fn(),
}));
vi.mock('../settings/quality.ts', () => ({
  getQuality: () => ({ antialias: true }),
  registerRenderTargets: setup.register,
}));
vi.mock('three', async (importOriginal) => {
  const THREE = await importOriginal<typeof import('three')>();
  return {
    ...THREE,
    WebGLRenderer: class {
      domElement = {};
      outputColorSpace = '';
      toneMapping = 0;
      toneMappingExposure = 0;
      setSize = setup.setSize;
    },
    PMREMGenerator: class {
      fromScene() {
        return { texture: new THREE.Texture() };
      }
      dispose = setup.dispose;
    },
  };
});

describe('core scene setup', () => {
  it('creates sky, camera, renderer, and environment targets', async () => {
    vi.stubGlobal('innerWidth', 1200);
    vi.stubGlobal('innerHeight', 800);
    vi.stubGlobal('document', { body: { appendChild: setup.append } });
    const { camera, scene, renderer, SUN_DIR, FOG_COLOR } = await import('./scene.ts');
    expect(camera.aspect).toBe(1.5);
    expect(scene.fog).toBeDefined();
    expect(scene.background).toBeNull();
    expect(SUN_DIR.length()).toBeCloseTo(1);
    expect(FOG_COLOR).toBe(0x8f7a6c);
    expect(setup.setSize).toHaveBeenCalledWith(1200, 800);
    expect(setup.append).toHaveBeenCalledWith(renderer.domElement);
    expect(setup.register).toHaveBeenCalledOnce();
    expect(setup.dispose).toHaveBeenCalledOnce();
  });
});
