import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';

const deps = vi.hoisted(() => ({ ground: { h: 0 } }));
vi.mock('../core/scene.ts', async () => {
  const three = await import('three');
  return { scene: new three.Scene() };
});
vi.mock('../world/collision.ts', () => ({ getGroundHeight: () => deps.ground.h }));
import { clearImpacts, DECAL_LIFE, decals, impacts, spawnImpact } from '../entities/impacts.ts';
import { updateImpacts } from './projectiles.ts';

const up = new THREE.Vector3(0, 1, 0);

describe('impact updates', () => {
  beforeEach(() => {
    clearImpacts();
    deps.ground.h = 0;
  });

  it('expires every particle and recycles the pool', () => {
    spawnImpact(new THREE.Vector3(0, 1, 0), up);
    expect(impacts.length).toBeGreaterThan(0);
    updateImpacts(0.05);
    expect(impacts.some((i) => i.mesh.material.opacity < 1)).toBe(true);
    updateImpacts(2);
    expect(impacts).toHaveLength(0);
  });

  it('bounces sparks once off the ground and never sinks below it', () => {
    spawnImpact(new THREE.Vector3(0, 0.03, 0), up, {
      dir: new THREE.Vector3(1, -0.1, 0).normalize(),
    });
    const sparks = impacts.filter((i) => i.kind === 'spark');
    let bounced = false;
    for (let t = 0; t < 40; t++) {
      updateImpacts(0.016);
      for (const s of sparks) {
        expect(s.mesh.position.y).toBeGreaterThanOrEqual(0);
        if (s.bounced) bounced = true;
      }
    }
    expect(bounced).toBe(true);
  });

  it('fades decals after their lifetime', () => {
    spawnImpact(new THREE.Vector3(), up);
    updateImpacts(DECAL_LIFE - 1);
    expect(decals).toHaveLength(1);
    expect(decals[0]!.mesh.material.opacity).toBeLessThan(decals[0]!.baseOpacity);
    updateImpacts(2);
    expect(decals).toHaveLength(0);
  });
});
