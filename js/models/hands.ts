import * as THREE from 'three';
import { rbox, segment } from './shared/shapes.ts';
import { getProfile, onStoreChange } from '../storage/store.ts';
import { DEFAULT_SKIN, type SkinKey } from '../skins/definitions.ts';
import { getWeaponMaterials } from './weapons/weapon-materials.ts';

const handDetails = new Set<WeakRef<THREE.Object3D>>();
let currentSkin: SkinKey = DEFAULT_SKIN;

export function updateHandStyle(): void {
  currentSkin = getProfile().skin ?? DEFAULT_SKIN;
  const materials = getWeaponMaterials();
  const colors: Record<SkinKey, [number, number]> = {
    soldier: [0xd9a77c, 0x2d3a2c],
    'hello-kitty': [0xfff8f6, 0xf3a9c8],
    'hello-kitty-bangs': [0xfff8f6, 0xf3a9c8],
    'spider-man': [0xc92230, 0x2454a8],
    batman: [0x171a20, 0x171a20],
    rick: [0xe3b19c, 0xe9f0e9],
    morty: [0xe5b79e, 0xf3d34f],
    link: [0xe5b79e, 0x4c8f42],
    'pouria-vali': [0xe4b49e, 0x9b91bd],
  };
  materials.skin.color.setHex(colors[currentSkin][0]);
  materials.sleeve.color.setHex(colors[currentSkin][1]);
  for (const ref of handDetails) {
    const detail = ref.deref();
    if (detail) detail.visible = detail.userData.handSkin === currentSkin;
    else handDetails.delete(ref);
  }
}

onStoreChange((section) => {
  if (section === 'profile') updateHandStyle();
});

export function addHandDetails(palm: THREE.Mesh, material: THREE.Material): void {
  const add = (
    skin: SkinKey,
    geometry: THREE.BufferGeometry,
    x: number,
    y: number,
    z: number,
  ): void => {
    const detail = new THREE.Mesh(geometry, material);
    detail.position.set(x, y, z);
    detail.userData.handSkin = skin;
    detail.visible = currentSkin === skin;
    palm.add(detail);
    handDetails.add(new WeakRef(detail));
  };
  add('hello-kitty', new THREE.SphereGeometry(0.065, 12, 8), 0, 0, 0);
  add('hello-kitty-bangs', new THREE.SphereGeometry(0.065, 12, 8), 0, 0, 0);
  add('spider-man', new THREE.BoxGeometry(0.065, 0.02, 0.055), 0, -0.07, 0.03);
}

/** Attach cosmetic fins to a forearm, so they follow the arm rather than the palm. */
export function addBatmanGauntlet(
  arm: THREE.Object3D,
  material: THREE.Material,
  side: 1 | -1,
): void {
  for (let i = 0; i < 3; i++) {
    const fin = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.085, 4), material);
    fin.name = 'batmanGauntletFin';
    fin.userData.handSkin = 'batman';
    fin.visible = currentSkin === 'batman';
    fin.position.set(side * 0.06, -0.07 - i * 0.075, 0);
    fin.rotation.z = -side * 1.1;
    arm.add(fin);
    handDetails.add(new WeakRef(fin));
  }
}

export interface AddHandsOptions {
  skinMat: THREE.Material;
  sleeveMat: THREE.Material;
  rightPos: THREE.Vector3;
  rightRot: number;
  leftPos: THREE.Vector3;
  leftRot: number;
}

export function buildWeaponPalm(material: THREE.Material): THREE.Mesh {
  const palm = rbox(0.105, 0.112, 0.125, material, 0.045);
  addHandDetails(palm, material);
  return palm;
}

// Keep the palm and forearm together when the reload rig moves the hand.
export function addHands(
  model: THREE.Object3D,
  { skinMat, sleeveMat, rightPos, rightRot, leftPos, leftRot }: AddHandsOptions,
): { rightHand: THREE.Group; leftHand: THREE.Group } {
  const rightHand = buildHand(rightPos, rightRot, 0.14);
  const leftHand = buildHand(leftPos, leftRot, -0.1);
  model.add(rightHand, leftHand);
  return { rightHand, leftHand };

  function buildHand(position: THREE.Vector3, angle: number, elbowX: number): THREE.Group {
    const hand = new THREE.Group();
    hand.position.copy(position);
    hand.rotation.x = angle;
    const forearm = segment(
      new THREE.Vector3(0, -0.018, 0.039),
      new THREE.Vector3(elbowX, -0.42, 0.36),
      0.048,
      sleeveMat,
      16,
    );
    // Segment meshes contain baked geometry; place the fins in the wrist-local frame.
    addBatmanGauntlet(hand, skinMat, elbowX > 0 ? 1 : -1);
    hand.add(buildWeaponPalm(skinMat), forearm);
    return hand;
  }
}
