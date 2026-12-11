import * as THREE from 'three';
import { scene } from '../core/scene.ts';
import {
  addDecal,
  DECAL_FADE,
  DECAL_LIFE,
  decals,
  impacts,
  releaseDecal,
  releaseParticle,
} from '../entities/impacts.ts';
import { getGroundHeight } from '../world/collision.ts';

const BOUNCE_DAMPING = 0.4;
const UP = new THREE.Vector3(0, 1, 0);
const tmp = new THREE.Vector3();

// Enemy and player shots are hitscan, so the per-frame effects are impact particles and decals.
export function updateImpacts(dt: number): void {
  for (let i = impacts.length - 1; i >= 0; i--) {
    const imp = impacts[i]!;
    imp.life -= dt;
    if (imp.life <= 0) {
      scene.remove(imp.mesh);
      impacts.splice(i, 1);
      releaseParticle(imp);
      continue;
    }
    const t = imp.life / imp.maxLife;
    const mesh = imp.mesh;
    if (imp.gravity !== 0) {
      imp.velocity.y -= imp.gravity * dt;
      mesh.position.addScaledVector(imp.velocity, dt);
      const ground = getGroundHeight(mesh.position.x, mesh.position.z, mesh.position.y + 0.3);
      if (mesh.position.y < ground + 0.005 && imp.velocity.y < 0) {
        mesh.position.y = ground + 0.005;
        if (imp.kind === 'blood') {
          // blood that lands leaves a small stain
          if (Math.random() < 0.3) {
            addDecal(tmp.copy(mesh.position).setY(ground), UP, 0x4a0000, 0.04, 0.8);
          }
          imp.life = 0;
          continue;
        }
        if (!imp.bounced) {
          imp.bounced = true;
          imp.velocity.y *= -BOUNCE_DAMPING;
          imp.velocity.x *= 0.6;
          imp.velocity.z *= 0.6;
        } else {
          imp.velocity.set(0, 0, 0);
        }
      }
    } else {
      mesh.position.addScaledVector(imp.velocity, dt);
      imp.velocity.multiplyScalar(Math.max(0, 1 - 2 * dt));
    }
    let opacity = imp.baseOpacity * t;
    if (imp.kind === 'glass') opacity *= 0.65 + 0.35 * Math.sin(imp.life * 45 + imp.phase);
    mesh.material.opacity = opacity;
    const age = imp.maxLife - imp.life;
    if (imp.grow) mesh.scale.setScalar(imp.size * (1 + age * imp.grow));
    else if (imp.kind === 'spark') mesh.scale.setScalar(imp.size * (0.4 + 0.6 * t));
  }

  for (let i = decals.length - 1; i >= 0; i--) {
    const decal = decals[i]!;
    decal.age += dt;
    if (decal.age >= DECAL_LIFE) {
      scene.remove(decal.mesh);
      decals.splice(i, 1);
      releaseDecal(decal);
    } else if (decal.age > DECAL_LIFE - DECAL_FADE) {
      decal.mesh.material.opacity = (decal.baseOpacity * (DECAL_LIFE - decal.age)) / DECAL_FADE;
    }
  }
}
