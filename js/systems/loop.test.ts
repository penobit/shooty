// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

const f = vi.hoisted(() => ({
  update: vi.fn(),
  render: vi.fn(),
  setSize: vi.fn(),
  projection: vi.fn(),
  raf: vi.fn(),
  now: vi.fn(() => 0),
}));
vi.mock('../core/scene.ts', () => ({
  scene: {},
  camera: { aspect: 1, updateProjectionMatrix: f.projection },
  renderer: { render: f.render, setSize: f.setSize },
}));
vi.mock('./update.ts', () => ({ update: f.update }));
vi.mock('three', async (importOriginal) => {
  const actual = await importOriginal<typeof import('three')>();
  return {
    ...actual,
    Clock: class {
      getDelta(): number {
        return 0.1;
      }
    },
  };
});
import { camera } from '../core/scene.ts';
import { animate } from './loop.ts';
import { setMenuStageActive } from '../ui/lobby/menu-stage-state.ts';

describe('render loop', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('requestAnimationFrame', f.raf);
    vi.spyOn(performance, 'now').mockImplementation(f.now);
  });

  it('caps frame delta and renders', () => {
    animate();
    expect(f.raf).toHaveBeenCalledWith(animate);
    expect(f.update).toHaveBeenCalledWith(0.05);
    expect(f.render).toHaveBeenCalledOnce();
  });

  it('keeps updating but skips the world render while the menu stage is active', () => {
    setMenuStageActive(true);
    try {
      animate();
      expect(f.update).toHaveBeenCalledOnce();
      expect(f.render).not.toHaveBeenCalled();
    } finally {
      setMenuStageActive(false);
    }
  });

  it('updates projection and renderer size on resize', () => {
    vi.stubGlobal('innerWidth', 1200);
    vi.stubGlobal('innerHeight', 600);
    dispatchEvent(new Event('resize'));
    expect(camera.aspect).toBe(2);
    expect(f.projection).toHaveBeenCalledOnce();
    expect(f.setSize).toHaveBeenCalledWith(1200, 600);
  });
});
