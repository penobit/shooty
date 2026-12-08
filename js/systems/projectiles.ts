import type * as THREE from 'three';
import { scene } from '../core/scene.ts';
import { impacts } from '../entities/impacts.ts';

// Enemy and player shots are hitscan, so the only per-frame effect left is the impact spark fade.
export function updateImpacts(dt: number): void {
  for (let i = impacts.length - 1; i >= 0; i--) {
    const imp = impacts[i]!;
    imp.life -= dt;
    (imp.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, imp.life / 0.3);
    imp.mesh.scale.setScalar(1 + (0.3 - imp.life) * 3);
    if (imp.life <= 0) {
      scene.remove(imp.mesh);
      impacts.splice(i, 1);
    }
  }
}
