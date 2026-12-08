import * as THREE from 'three';
import { mapColliders } from '../world/map.ts';
import { glassTargets } from '../entities/glass.ts';

export const raycaster: THREE.Raycaster = new THREE.Raycaster();

// Shots and pings use the same surfaces and nearest-hit rule.
export function getImpactTargets(actors: readonly THREE.Object3D[]): THREE.Object3D[] {
  return [...actors, ...mapColliders, ...glassTargets];
}

export function castImpactRay(
  origin: THREE.Vector3,
  direction: THREE.Vector3,
  targets: THREE.Object3D[],
  far: number,
): THREE.Intersection | undefined {
  raycaster.set(origin, direction);
  raycaster.far = far;
  return raycaster.intersectObjects(targets, false)[0];
}
