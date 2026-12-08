import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Mesh, MeshBasicMaterial, SphereGeometry, Vector3 } from 'three';
import { impacts } from '../entities/impacts.ts';
import { updateImpacts } from './projectiles.ts';

const deps = vi.hoisted(() => ({ remove: vi.fn() }));
vi.mock('../core/scene.ts', () => ({ scene: { remove: deps.remove } }));

describe('impact updates', () => {
  beforeEach(() => {
    impacts.length = 0;
    deps.remove.mockClear();
  });

  it('fades, grows, and removes expired impact sparks', () => {
    const mesh = new Mesh(new SphereGeometry(), new MeshBasicMaterial({ opacity: 1 }));
    impacts.push({ mesh, life: 0.3, normal: new Vector3() });
    updateImpacts(0.1);
    expect(impacts).toHaveLength(1);
    expect((mesh.material as MeshBasicMaterial).opacity).toBeCloseTo(2 / 3);
    expect(mesh.scale.x).toBeCloseTo(1.3);
    updateImpacts(0.3);
    expect(impacts).toHaveLength(0);
    expect((mesh.material as MeshBasicMaterial).opacity).toBe(0);
    expect(deps.remove).toHaveBeenCalledWith(mesh);
  });
});
