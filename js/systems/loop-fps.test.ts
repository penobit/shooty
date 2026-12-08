// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

const f = vi.hoisted(() => {
  document.body.innerHTML = '<div id="fpsCounter"></div>';
  const now = vi.fn(() => 0);
  Object.defineProperty(performance, 'now', { configurable: true, value: now });
  return {
    update: vi.fn(),
    render: vi.fn(),
    raf: vi.fn(),
    now,
  };
});
vi.mock('../core/scene.ts', () => ({
  scene: {},
  camera: { aspect: 1, updateProjectionMatrix: vi.fn() },
  renderer: { render: f.render, setSize: vi.fn() },
}));
vi.mock('./update.ts', () => ({ update: f.update }));
vi.mock('three', async (importOriginal) => {
  const actual = await importOriginal<typeof import('three')>();
  return {
    ...actual,
    Clock: class {
      getDelta(): number {
        return 0.01;
      }
    },
  };
});
import { animate } from './loop.ts';

describe('render loop FPS counter', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('requestAnimationFrame', f.raf);
    const el = document.getElementById('fpsCounter') as HTMLElement;
    el.textContent = '';
    el.hidden = false;
  });

  it('updates the visible counter twice per second', () => {
    f.now.mockReturnValue(600);
    animate();
    expect(document.getElementById('fpsCounter')?.textContent).toBe('2 FPS');
  });

  it('skips the counter text while it is hidden and still resets the window', () => {
    const el = document.getElementById('fpsCounter') as HTMLElement;
    el.textContent = 'unchanged';
    el.hidden = true;
    f.now.mockReturnValue(1200);
    animate();
    expect(el.textContent).toBe('unchanged');
    expect(el.hidden).toBe(true);
  });
});
