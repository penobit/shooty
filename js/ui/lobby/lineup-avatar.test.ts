import * as THREE from 'three';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { LineupAvatar as Avatar } from './lineup-avatar.ts';

vi.mock('../../audio/audio.ts', () => ({
  playTone: vi.fn(),
  playNoise: vi.fn(),
  playGunshot: vi.fn(),
}));

beforeAll(() => {
  // procedural textures draw into canvases, which the node environment doesn't have
  vi.stubGlobal('document', {
    createElement: () => ({
      width: 0,
      height: 0,
      getContext: () => ({
        createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
        putImageData: () => {},
        clearRect: () => {},
        beginPath: () => {},
        arc: () => {},
        moveTo: () => {},
        lineTo: () => {},
        fill: () => {},
        stroke: () => {},
        createRadialGradient: () => ({ addColorStop: () => {} }),
      }),
    }),
  });
});

function heldLength(avatar: Avatar): number {
  avatar.root.updateMatrixWorld(true);
  const held = avatar.root.getObjectByName('heldFirearm');
  if (!held) throw new Error('no held firearm');
  const box = new THREE.Box3().setFromObject(held);
  return box.max.z - box.min.z;
}

describe('LineupAvatar held weapon', () => {
  it('scales a long rifle down to a believable length', async () => {
    const { LineupAvatar } = await import('./lineup-avatar.ts');
    const avatar = new LineupAvatar('a', 0, { x: 0, z: 0, yaw: 0 });
    avatar.setWeapon('ar');
    expect(heldLength(avatar)).toBeLessThanOrEqual(1.16);
    expect(heldLength(avatar)).toBeGreaterThan(0.5);
    avatar.dispose();
  });
});
