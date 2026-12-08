import * as THREE from 'three';
import { scene } from '../core/scene.ts';

export interface Impact {
  mesh: THREE.Mesh;
  life: number;
  normal: THREE.Vector3;
}

export const impacts: Impact[] = [];

export function spawnImpact(point: THREE.Vector3, normal: THREE.Vector3): void {
  const mat = new THREE.MeshBasicMaterial({ color: 0xffcc44, transparent: true, opacity: 1 });
  const spark = new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 6), mat);
  spark.position.copy(point);
  scene.add(spark);
  impacts.push({ mesh: spark, life: 0.3, normal });
}

export function clearImpacts(): void {
  for (const imp of impacts) scene.remove(imp.mesh);
  impacts.length = 0;
}
