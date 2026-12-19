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

export interface RoundSightOptions {
  /** Optical axis height above the bore. */
  y: number;
  /** Z of the sight's rear face (the lens the eye looks through). */
  rearZ: number;
  blackSteel: THREE.Material;
  /** Add the crosshair reticle plane (viewmodel only). */
  reticle: boolean;
}

function buildReticleTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const x = c.getContext('2d') as CanvasRenderingContext2D;
  x.clearRect(0, 0, 256, 256);
  x.strokeStyle = 'rgba(8,8,8,0.95)';
  x.lineWidth = 4;
  x.beginPath();
  x.moveTo(128, 6);
  x.lineTo(128, 112);
  x.moveTo(128, 144);
  x.lineTo(128, 250);
  x.moveTo(6, 128);
  x.lineTo(112, 128);
  x.moveTo(144, 128);
  x.lineTo(250, 128);
  x.stroke();
  x.lineWidth = 8; // heavy outer posts
  x.beginPath();
  x.moveTo(128, 6);
  x.lineTo(128, 44);
  x.moveTo(128, 212);
  x.lineTo(128, 250);
  x.moveTo(6, 128);
  x.lineTo(44, 128);
  x.moveTo(212, 128);
  x.lineTo(250, 128);
  x.stroke();
  x.fillStyle = 'rgba(8,8,8,0.95)';
  for (let i = 1; i <= 3; i++) {
    // mil-dots
    for (const d of [-1, 1]) {
      x.beginPath();
      x.arc(128 + d * i * 22, 128, 2.6, 0, 7);
      x.fill();
      x.beginPath();
      x.arc(128, 128 + d * i * 22, 2.6, 0, 7);
      x.fill();
    }
  }
  const glow = x.createRadialGradient(128, 128, 0, 128, 128, 16);
  glow.addColorStop(0, 'rgba(255,60,40,1)');
  glow.addColorStop(0.4, 'rgba(255,40,30,0.85)');
  glow.addColorStop(1, 'rgba(255,40,30,0)');
  x.fillStyle = glow;
  x.beginPath();
  x.arc(128, 128, 16, 0, 7);
  x.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Round open-tube sight with a glass lens, rail mount and optional reticle.
// The player looks straight through the circular opening.
export function buildRoundSight({ y, rearZ, blackSteel, reticle }: RoundSightOptions): THREE.Group {
  const g = new THREE.Group();
  const glass = new THREE.MeshPhysicalMaterial({
    color: 0x9fd8d0,
    transparent: true,
    opacity: 0.07,
    roughness: 0.05,
    metalness: 0,
    clearcoat: 1,
    clearcoatRoughness: 0.03,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const sightMat = blackSteel.clone();
  sightMat.side = THREE.DoubleSide;
  const radius = 0.034;
  const length = 0.05;
  const tube = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, length, 32, 1, true),
    sightMat,
  );
  tube.rotation.x = Math.PI / 2;
  tube.position.set(0, y, rearZ - length / 2);
  g.add(tube);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.003, 8, 32), blackSteel);
  rim.position.set(0, y, rearZ);
  g.add(rim);
  const lens = new THREE.Mesh(new THREE.CircleGeometry(0.033, 32), glass);
  lens.position.set(0, y, rearZ - 0.01);
  g.add(lens);
  g.add(at(rbox(0.05, 0.03, 0.07, blackSteel, 0.008, 2), 0, y - 0.03, rearZ - 0.03));
  if (reticle) {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.036, 0.036),
      new THREE.MeshBasicMaterial({
        map: buildReticleTexture(),
        transparent: true,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    mesh.name = 'optic-reticle';
    mesh.position.set(0, y, rearZ - 0.02);
    mesh.renderOrder = 5;
    g.add(mesh);
  }
  return g;
}
