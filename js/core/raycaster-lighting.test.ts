import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';

const fixtures = vi.hoisted(() => ({ register: vi.fn() }));
vi.mock('../world/map.ts', () => ({ mapColliders: [new THREE.Object3D()] }));
vi.mock('./scene.ts', () => ({
  scene: new THREE.Scene(),
  SUN_DIR: new THREE.Vector3(1, 1, 1).normalize(),
}));
vi.mock('../settings/quality.ts', () => ({ registerRenderTargets: fixtures.register }));

describe('core raycasting and lighting', () => {
  it('combines actors with map colliders and chooses the nearest in-range hit', async () => {
    const { getImpactTargets, castImpactRay, raycaster } = await import('./raycaster.ts');
    const near = new THREE.Mesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }),
    );
    const far = new THREE.Mesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }),
    );
    near.position.z = -2;
    far.position.z = -5;
    near.updateMatrixWorld();
    far.updateMatrixWorld();
    const targets = getImpactTargets([far, near]);
    expect(targets).toHaveLength(3);
    const hit = castImpactRay(new THREE.Vector3(), new THREE.Vector3(0, 0, -1), targets, 3);
    expect(hit?.object.uuid).toBe(near.uuid);
    expect(raycaster.far).toBe(3);
    expect(
      castImpactRay(new THREE.Vector3(), new THREE.Vector3(0, 0, -1), targets, 1),
    ).toBeUndefined();
  });

  it('positions practical lights around the configured arena', async () => {
    const { scene } = await import('./scene.ts');
    const { LAMPS, setLampRing } = await import('./lighting.ts');
    expect(fixtures.register).toHaveBeenCalledOnce();
    setLampRing(30);
    expect(LAMPS[0]!.mount).toEqual([-28.95, 2.9, 0]);
    const points = scene.children.filter((child) => child instanceof THREE.PointLight);
    expect(points).toHaveLength(4);
    expect(points[0]!.position.x).toBeCloseTo(-28.45);
    LAMPS.push({ mount: [0, 0, 0], dir: [0, 1, 0] });
    expect(() => setLampRing(30)).not.toThrow();
    LAMPS.pop();
  });
});
