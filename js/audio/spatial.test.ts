import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../core/scene.ts', async () => {
  const THREE = await import('three');
  return { camera: new THREE.PerspectiveCamera() };
});

import { camera } from '../core/scene.ts';
import { toListenerSpace } from './spatial.ts';

describe('toListenerSpace', () => {
  beforeEach(() => {
    camera.position.set(0, 1.6, 0);
    camera.rotation.set(0, 0, 0);
  });

  it('keeps ahead, behind and the sides distinct', () => {
    const ahead = toListenerSpace({ x: 0, y: 1.6, z: -5 });
    const behind = toListenerSpace({ x: 0, y: 1.6, z: 5 });
    const right = toListenerSpace({ x: 5, y: 1.6, z: 0 });
    const left = toListenerSpace({ x: -5, y: 1.6, z: 0 });

    expect(ahead.z).toBeCloseTo(-5);
    expect(behind.z).toBeCloseTo(5);
    expect(right.x).toBeCloseTo(5);
    expect(left.x).toBeCloseTo(-5);
    expect(Math.abs(ahead.z - behind.z)).toBeGreaterThan(0);
  });

  it('rotates with the listener so every angle maps continuously', () => {
    camera.rotation.y = Math.PI / 2; // now looking down -X
    expect(toListenerSpace({ x: 0, y: 1.6, z: -1 }).x).toBeCloseTo(1);
    expect(toListenerSpace({ x: 0, y: 1.6, z: 1 }).x).toBeCloseTo(-1);
    expect(toListenerSpace({ x: -3, y: 1.6, z: 0 }).z).toBeCloseTo(-3);

    // Eight points around the listener should all be distinct directions.
    const headings = Array.from({ length: 8 }, (_, i) => {
      const angle = (i / 8) * Math.PI * 2;
      const p = toListenerSpace({ x: Math.sin(angle) * 4, y: 1.6, z: -Math.cos(angle) * 4 });
      return Math.atan2(p.x, -p.z).toFixed(3);
    });
    expect(new Set(headings).size).toBe(8);
  });

  it('includes pitch in the vertical axis', () => {
    camera.rotation.x = Math.PI / 2; // looking straight up
    expect(toListenerSpace({ x: 0, y: 6, z: 0 }).z).toBeCloseTo(-4.4);
  });
});
