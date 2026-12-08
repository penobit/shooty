import * as THREE from 'three';
import { rbox, cyl, at } from '../shared/shapes.ts';

// Shared weapon part builders (used by pistol.js and ar.js).

export interface MagOptions {
  w: number;
  h: number;
  d: number;
  r: number;
  mat: THREE.Material;
  baseMat: THREE.Material;
}

export function box(w: number, h: number, d: number, mat: THREE.Material): THREE.Mesh {
  return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
}

// Tube along z (front is -z) with radial slots cut into its front half.
// The slots are dark blocks sitting on the surface.
export function flashHider(
  r: number,
  len: number,
  mat: THREE.Material,
  slotMat: THREE.Material,
  slots = 6,
): THREE.Group {
  const g = new THREE.Group();
  const tube = cyl(r, len, mat, 32);
  tube.rotation.x = Math.PI / 2;
  g.add(tube);
  for (let i = 0; i < slots; i++) {
    const a = (i / slots) * Math.PI * 2;
    // x = radial thickness, y = tangential width, z = along the barrel
    const s = box(0.006, r * 0.55, len * 0.42, slotMat);
    s.position.set(Math.cos(a) * r, Math.sin(a) * r, -len * 0.25);
    s.rotation.z = a;
    g.add(s);
  }
  return g;
}

// Magazine: rounded body plus a base plate. Origin is the mag centre.
// Materials are cloned so each magazine can fade independently.
export function buildMag({ w, h, d, r, mat, baseMat }: MagOptions): THREE.Group {
  const g = new THREE.Group();
  const body = mat.clone();
  body.transparent = true;
  const base = baseMat.clone();
  base.transparent = true;
  g.add(rbox(w, h, d, body, r, 3));
  g.add(at(rbox(w + 0.006, 0.012, d + 0.008, base, 0.003, 2), 0, -h / 2 - 0.004, 0));
  return g;
}

// Trigger guard: a half torus under the frame. Arc bulges downward (-y).
export function triggerGuard(
  mat: THREE.Material,
  radius: number,
  tube: number,
  y: number,
  z: number,
): THREE.Mesh {
  const t = new THREE.Mesh(new THREE.TorusGeometry(radius, tube, 10, 24, Math.PI), mat);
  t.rotation.set(Math.PI, Math.PI / 2, 0);
  t.position.set(0, y, z);
  return t;
}
