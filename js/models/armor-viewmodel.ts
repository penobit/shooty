import * as THREE from 'three';
import { camera } from '../core/scene.ts';
import { rbox, at } from './shared/shapes.ts';
import { makePlateGeometry } from './armor-plate.ts';
import { getWeaponMaterials } from './weapons/weapon-materials.ts';
import { addBatmanGauntlet, addHandDetails } from './hands.ts';

// First-person armor-plate viewmodel, in the style of Call of Duty / Battlefield.
// Both forearms rise from the bottom of the screen, the right hand carrying a
// ballistic plate. The plate is presented, turned to show its face, brought down
// to the chest and pushed into the vest while the left hand pulls the vest open.
// Then the hands tap the chest to seat the plate and drop out of view.
//
// updateArmorViewmodel(q): q is 0..1 over the animation (it starts after the gun has
// been lowered out of view, see systems/armor.js).

export interface HandRig {
  group: THREE.Group;
  fingers: THREE.Group[][];
  thumb: THREE.Group[];
  skinArm: THREE.Mesh;
  sleeveArm: THREE.Mesh;
  side: number; // +1 right, -1 left
}

export interface GripSpec {
  off: THREE.Vector3;
  f: THREE.Vector3;
  p: THREE.Vector3;
}

// Each track is a list of keys: [q, ...values], sampled by sample().
type Track = number[][];

const W = getWeaponMaterials();
const skinMat = W.skin;
const sleeveMat = W.sleeve;
const plateMat = new THREE.MeshStandardMaterial({
  color: 0x8a7650,
  roughness: 0.85,
  metalness: 0.05,
});
const panelMat = new THREE.MeshStandardMaterial({
  color: 0x23282c,
  roughness: 0.4,
  metalness: 0.55,
});
const stripeMat = new THREE.MeshStandardMaterial({ color: 0x6d5d3f, roughness: 0.9, metalness: 0 });

const UP = new THREE.Vector3(0, 1, 0);
const PLATE_W = 0.17;
const PLATE_H = 0.22;

const root = new THREE.Group();
root.visible = false;
camera.add(root);

// ---------------------------------------------------------------- plate (faces +z, toward the camera)
const plate = new THREE.Group();
plate.add(new THREE.Mesh(makePlateGeometry(PLATE_W, PLATE_H, 0.03, 0.008), plateMat));
plate.add(
  at(
    new THREE.Mesh(makePlateGeometry(PLATE_W * 0.76, PLATE_H * 0.78, 0.012, 0.004), panelMat),
    0,
    0.005,
    0.017,
  ),
);
for (let i = -1; i <= 1; i++)
  plate.add(at(rbox(PLATE_W * 0.5, 0.006, 0.006, stripeMat, 0.002, 2), 0, i * 0.04, 0.024));
root.add(plate);

// ---------------------------------------------------------------- hands
// Hand local frame: origin at the wrist, fingers point to -z, the palm faces -y.
// thumbSide is the local x of the thumb (+1 left hand, -1 right hand).
const FINGER_LEN: number[][] = [
  [0.04, 0.03, 0.024],
  [0.044, 0.033, 0.026],
  [0.042, 0.031, 0.025],
  [0.034, 0.025, 0.02],
];

function bone(parent: THREE.Object3D, len: number, radius: number, mat: THREE.Material): void {
  const b = new THREE.Mesh(
    new THREE.CapsuleGeometry(radius, Math.max(0.001, len - 2 * radius), 3, 8),
    mat,
  );
  b.rotation.x = Math.PI / 2;
  b.position.z = -len / 2;
  parent.add(b);
}

function buildHand(thumbSide: number): HandRig {
  const group = new THREE.Group();
  const palm = at(rbox(0.082, 0.03, 0.09, skinMat, 0.012, 3), 0, 0, -0.045);
  addHandDetails(palm, skinMat);
  group.add(palm);
  group.add(at(rbox(0.06, 0.034, 0.03, skinMat, 0.012, 3), 0, 0, 0.0)); // wrist

  const fingers: THREE.Group[][] = [];
  for (let i = 0; i < 4; i++) {
    const joints: THREE.Group[] = [];
    let parent: THREE.Object3D = group;
    let px = (i - 1.5) * 0.02 * -thumbSide,
      pz = -0.088;
    for (const len of FINGER_LEN[i]!) {
      const j = new THREE.Group();
      j.position.set(px, 0, pz);
      parent.add(j);
      bone(j, len, 0.0105, skinMat);
      joints.push(j);
      parent = j;
      px = 0;
      pz = -len;
    }
    fingers.push(joints);
  }

  // thumb: two bones leaving the side of the palm
  const thumb: THREE.Group[] = [];
  let parent: THREE.Object3D = group;
  let tp = new THREE.Vector3(thumbSide * 0.04, -0.004, -0.025);
  for (const len of [0.04, 0.03]) {
    const j = new THREE.Group();
    j.position.copy(tp);
    if (parent === group) j.rotation.y = -thumbSide * 0.55;
    parent.add(j);
    bone(j, len, 0.0125, skinMat);
    thumb.push(j);
    parent = j;
    tp = new THREE.Vector3(0, 0, -len);
  }
  root.add(group);

  // forearm is oriented every frame (placeArm): skin near the wrist, sleeve above it
  const skinArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.03, 0.1, 4, 10), skinMat);
  const sleeveArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.044, 0.5, 4, 12), sleeveMat);
  addBatmanGauntlet(sleeveArm, skinMat, thumbSide < 0 ? 1 : -1);
  root.add(skinArm, sleeveArm);

  return { group, fingers, thumb, skinArm, sleeveArm, side: -thumbSide }; // side: +1 right, -1 left
}

const rightHand = buildHand(-1);
const leftHand = buildHand(1);

function setCurl(hand: HandRig, c: number, thumbWrap = 0): void {
  for (const joints of hand.fingers) {
    joints[0]!.rotation.x = -c * 1.15;
    joints[1]!.rotation.x = -c * 1.35;
    joints[2]!.rotation.x = -c * 0.9;
  }
  hand.thumb[0]!.rotation.x = -(c * 0.35 + thumbWrap * 0.9);
  hand.thumb[1]!.rotation.x = -(c * 0.6 + thumbWrap * 0.25);
}

const _x = new THREE.Vector3(),
  _y = new THREE.Vector3(),
  _z = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _dir = new THREE.Vector3();

// Orients the hand so the fingers point along f and the palm faces p (view space)
function orient(group: THREE.Group, f: THREE.Vector3, p: THREE.Vector3): void {
  _z.copy(f).normalize().negate();
  _y.copy(p).negate();
  _y.addScaledVector(_z, -_y.dot(_z));
  if (_y.lengthSq() < 1e-6) _y.set(0, 1, 0);
  _y.normalize();
  _x.crossVectors(_y, _z);
  _m.makeBasis(_x, _y, _z);
  group.quaternion.setFromRotationMatrix(_m);
}

// The elbow is well below and behind the screen, so the forearm always enters from the bottom edge
function placeArm(hand: HandRig): void {
  const wrist = hand.group.position;
  _dir.set(hand.side * 0.34 - wrist.x, -0.85 - wrist.y, 0.12 - wrist.z).normalize();
  hand.skinArm.quaternion.setFromUnitVectors(UP, _dir);
  hand.skinArm.position.copy(wrist).addScaledVector(_dir, 0.02);
  hand.sleeveArm.quaternion.copy(hand.skinArm.quaternion);
  hand.sleeveArm.position.copy(wrist).addScaledVector(_dir, 0.36);
}

// ---------------------------------------------------------------- animation tracks
// Keys are [q, ...values]; sampled with a Catmull-Rom spline so the motion flows through the keys.
const TR: Record<'plate' | 'rGrab' | 'lGrab' | 'rFree' | 'lFree', Track> = {
  plate: [
    // x y z  rotX rotY rotZ
    [0.0, 0.06, -0.58, -0.34, 0.3, 0.0, 0.1], // below the screen
    [0.12, 0.02, -0.1, -0.36, -0.12, 0.0, 0.0], // raised and presented
    [0.22, 0.0, -0.07, -0.36, -0.1, 0.55, 0.0], // turned to show the face
    [0.32, 0.0, -0.08, -0.36, -0.1, -0.12, 0.03],
    [0.42, 0.0, -0.2, -0.31, 0.15, 0.0, 0.0], // lowering to the chest
    [0.5, 0.0, -0.31, -0.26, 0.45, 0.0, 0.0], // slid into the vest opening
    [0.54, 0.0, -0.37, -0.25, 0.5, 0.0, 0.0], // pushed in
    [0.57, 0.0, -0.33, -0.25, 0.5, 0.0, 0.0],
    [0.62, 0.0, -0.52, -0.22, 0.6, 0.0, 0.0], // fully inserted, off screen
  ],
  rGrab: [
    [0, 1],
    [0.62, 1],
    [0.66, 0],
    [1, 0],
  ],
  lGrab: [
    [0, 0],
    [0.08, 0],
    [0.14, 1],
    [0.4, 1],
    [0.45, 0],
    [1, 0],
  ],
  // free hand poses: x y z  finger dir (3)  palm dir (3)  curl
  rFree: [
    [0.0, 0.2, -0.6, -0.3, 0, 0.2, -1, 0, -1, 0, 0.3],
    [0.62, 0.12, -0.48, -0.2, 0, -0.4, -1, 0, -1, 0.3, 0.3],
    [0.7, 0.1, -0.3, -0.28, -0.2, 0.1, -1, 0, -1, 0, 0.15], // flat hand taps the chest
    [0.74, 0.1, -0.36, -0.25, -0.2, -0.1, -1, 0, -1, 0, 0.15],
    [0.78, 0.1, -0.3, -0.28, -0.2, 0.1, -1, 0, -1, 0, 0.15],
    [0.82, 0.1, -0.37, -0.25, -0.2, -0.1, -1, 0, -1, 0, 0.15],
    [0.9, 0.12, -0.45, -0.25, 0, -0.2, -1, 0, -1, 0, 0.3],
    [1.0, 0.18, -0.7, -0.2, 0, -0.3, -1, 0, -1, 0, 0.3],
  ],
  lFree: [
    [0.0, -0.28, -0.6, -0.3, 0.3, 0.6, -1, 0, -1, 0, 0.2],
    [0.14, -0.22, -0.2, -0.34, 0.2, 0.7, -1, 0.3, -1, 0, 0.2],
    [0.4, -0.14, -0.2, -0.3, 0.1, 0.3, -1, 0.3, -1, 0, 0.2],
    [0.46, -0.12, -0.3, -0.24, 0.1, -0.5, -1, 0.3, -1, 0, 0.8], // grabs the vest front
    [0.5, -0.14, -0.36, -0.2, 0.1, -0.6, -1, 0.3, -1, 0, 0.85], // pulls it open
    [0.58, -0.14, -0.36, -0.2, 0.1, -0.6, -1, 0.3, -1, 0, 0.85],
    [0.64, -0.14, -0.34, -0.22, 0.1, -0.5, -1, 0.3, -1, 0, 0.3], // lets go
    [0.72, -0.2, -0.22, -0.3, 0.1, 0.6, -1, 0.3, -1, 0, 0.25], // adjusts the shoulder strap
    [0.78, -0.18, -0.32, -0.28, 0.1, 0.1, -1, 0.3, -1, 0, 0.25],
    [0.86, -0.2, -0.42, -0.26, 0.1, -0.2, -1, 0.3, -1, 0, 0.25],
    [1.0, -0.3, -0.7, -0.25, 0.2, -0.3, -1, 0, -1, 0, 0.25],
  ],
};

// Catmull-Rom (tangents from the neighbouring keys) through the keys; writes the value columns to out
function sample(keys: Track, q: number, out: number[]): number[] {
  const n = keys.length,
    cols = keys[0]!.length - 1;
  let i = 0;
  while (i < n - 2 && q > keys[i + 1]![0]!) i++;
  const a = keys[i]!,
    b = keys[i + 1]!;
  const p = keys[i - 1],
    nx = keys[i + 2];
  const h = b[0]! - a[0]!;
  const u = Math.min(1, Math.max(0, (q - a[0]!) / h));
  const u2 = u * u,
    u3 = u2 * u;
  for (let c = 1; c <= cols; c++) {
    const m0 = p ? ((b[c]! - p[c]!) / (b[0]! - p[0]!)) * h : 0;
    const m1 = nx ? ((nx[c]! - a[c]!) / (nx[0]! - a[0]!)) * h : 0;
    out[c - 1] =
      (2 * u3 - 3 * u2 + 1) * a[c]! +
      (u3 - 2 * u2 + u) * m0 +
      (-2 * u3 + 3 * u2) * b[c]! +
      (u3 - u2) * m1;
  }
  return out;
}

const _p: number[] = [],
  _r: number[] = [],
  _l: number[] = [],
  _g: number[] = [];
const _pq = new THREE.Quaternion();
const _pe = new THREE.Euler();
const _f = new THREE.Vector3(),
  _pal = new THREE.Vector3();
const _gf = new THREE.Vector3(),
  _gp = new THREE.Vector3(),
  _off = new THREE.Vector3();

// Gripping the plate by its side edges the way a real plate is carried: the palm sits flat
// against the back, the fingers lie along the back face, and the thumb wraps around the edge
// to the front. Wrist offset, finger dir and palm dir are in plate-local space (+z = face).
const GRIP: Record<'right' | 'left', GripSpec> = {
  right: {
    off: new THREE.Vector3(0.15, -0.035, -0.036),
    f: new THREE.Vector3(-1, 0.2, 0),
    p: new THREE.Vector3(0, 0, 1),
  },
  left: {
    off: new THREE.Vector3(-0.15, -0.035, -0.036),
    f: new THREE.Vector3(1, 0.2, 0),
    p: new THREE.Vector3(0, 0, 1),
  },
};

function poseHand(hand: HandRig, free: number[], grab: number, grip: GripSpec): void {
  hand.group.position.set(free[0]!, free[1]!, free[2]!);
  _f.set(free[3]!, free[4]!, free[5]!);
  _pal.set(free[6]!, free[7]!, free[8]!);
  let curl = free[9]!;
  let wrap = 0;
  if (grab > 0.001) {
    // gripping: follow the plate, orientation included
    _off.copy(grip.off).applyQuaternion(_pq).add(plate.position);
    hand.group.position.lerp(_off, grab);
    _gf.copy(grip.f).applyQuaternion(_pq);
    _gp.copy(grip.p).applyQuaternion(_pq);
    _f.lerp(_gf, grab);
    _pal.lerp(_gp, grab);
    curl += (0.08 - curl) * grab; // fingers stay nearly flat against the back of the plate
    wrap = grab; // thumb wraps over the edge
  }
  orient(hand.group, _f, _pal);
  setCurl(hand, curl, wrap);
  placeArm(hand);
}

// q: 0..1 progress of the armor animation. active=false hides everything.
export function updateArmorViewmodel(q: number, active = true): void {
  root.visible = active;
  if (!active) return;

  sample(TR.plate, q, _p);
  plate.position.set(_p[0]!, _p[1]!, _p[2]!);
  _pe.set(_p[3]!, _p[4]!, _p[5]!, 'XYZ');
  plate.rotation.copy(_pe);
  _pq.setFromEuler(_pe);
  plate.visible = q < 0.615;

  const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
  const rg = clamp01(sample(TR.rGrab, q, _g)[0]!);
  const lg = clamp01(sample(TR.lGrab, q, _g)[0]!);
  poseHand(rightHand, sample(TR.rFree, q, _r), rg, GRIP.right);
  poseHand(leftHand, sample(TR.lFree, q, _l), lg, GRIP.left);
}

export function hideArmorViewmodel(): void {
  root.visible = false;
}
