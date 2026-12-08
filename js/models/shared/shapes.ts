import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

const UP = new THREE.Vector3(0, 1, 0);

// Box with softened edges. r is the edge radius (clamped to fit the box).
export function rbox(
  w: number,
  h: number,
  d: number,
  mat: THREE.Material,
  r = 0.02,
  seg = 4,
): THREE.Mesh {
  const rr = Math.min(r, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001);
  const mesh = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, seg, rr), mat);
  return mesh;
}

// Cylinder with a smooth silhouette
export function cyl(r: number, len: number, mat: THREE.Material, seg = 24): THREE.Mesh {
  return new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, seg), mat);
}

// Rounded tube between two points (used for limbs, fingers, cables)
export function segment(
  a: THREE.Vector3,
  b: THREE.Vector3,
  r: number,
  mat: THREE.Material,
  radial = 12,
): THREE.Mesh {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const geo = new THREE.CapsuleGeometry(r, Math.max(0.001, len - 2 * r), 4, radial);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.addVectors(a, b).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(UP, dir.normalize());
  return mesh;
}

export function ball<M extends THREE.Material>(
  r: number,
  mat: M,
  seg = 16,
): THREE.Mesh<THREE.SphereGeometry, M> {
  return new THREE.Mesh(new THREE.SphereGeometry(r, seg, seg), mat);
}

// Positions a mesh and returns it (Object3D.position itself is read-only)
export function at<T extends THREE.Object3D>(mesh: T, x: number, y: number, z: number): T {
  mesh.position.set(x, y, z);
  return mesh;
}
