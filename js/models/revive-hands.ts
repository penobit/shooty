import * as THREE from 'three';
import { camera } from '../core/scene.ts';
import { addBatmanGauntlet, buildWeaponPalm } from './hands.ts';
import { segment } from './shared/shapes.ts';
import { getWeaponMaterials } from './weapons/weapon-materials.ts';
import type { HoldActionKind } from '../net/protocol.ts';

// First-person hands for hold actions (revive / plant / defuse): the gun is put away and both
// palms press down on the ground in front of the player in a steady chest-compression rhythm.

const SHOULDER_Y = -0.32;
const SHOULDER_Z = 0.15;
const ARM_LENGTH = 1.4;

function buildHand(): THREE.Group {
  const { skin } = getWeaponMaterials();
  const hand = new THREE.Group();
  hand.add(buildWeaponPalm(skin));
  return hand;
}

function buildArm(side: 1 | -1): THREE.Group {
  const { skin, sleeve } = getWeaponMaterials();
  const arm = new THREE.Group();
  arm.add(
    segment(new THREE.Vector3(0, 0, 0.03), new THREE.Vector3(0, 0, ARM_LENGTH), 0.05, sleeve, 16),
  );
  const gauntlet = new THREE.Group();
  gauntlet.rotation.x = -Math.PI / 2;
  arm.add(gauntlet);
  addBatmanGauntlet(gauntlet, skin, side);
  return arm;
}

const leftHand = buildHand();
const rightHand = buildHand();
const leftArm = buildArm(-1);
const rightArm = buildArm(1);
const root = new THREE.Group();
root.add(leftHand, rightHand, leftArm, rightArm);
root.name = 'hold-action-hands';

const dark = new THREE.MeshStandardMaterial({ color: 0x303636, roughness: 0.8 });
const metal = new THREE.MeshStandardMaterial({ color: 0xaab8b5, metalness: 0.6, roughness: 0.35 });
const screen = new THREE.MeshBasicMaterial({ color: 0x74c994 });
function box(
  parent: THREE.Object3D,
  size: [number, number, number],
  pos: [number, number, number],
  material: THREE.Material,
): void {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material);
  mesh.position.set(...pos);
  parent.add(mesh);
}
const bomb = new THREE.Group();
bomb.name = 'plant-bomb';
box(bomb, [0.26, 0.17, 0.06], [0, 0, 0], dark);
box(bomb, [0.12, 0.035, 0.005], [0, 0.045, 0.033], screen);
for (let row = 0; row < 3; row++) {
  for (let col = 0; col < 3; col++) {
    box(bomb, [0.025, 0.018, 0.008], [(col - 1) * 0.036, -0.005 - row * 0.025, 0.034], metal);
  }
}
root.add(bomb);
const syringe = new THREE.Group();
syringe.name = 'revive-injector';
box(syringe, [0.035, 0.14, 0.035], [0, 0, 0], metal);
box(syringe, [0.008, 0.07, 0.008], [0, -0.105, 0], dark);
box(syringe, [0.055, 0.015, 0.045], [0, 0.08, 0], screen);
root.add(syringe);
const tool = new THREE.Group();
tool.name = 'defuse-tool';
box(tool, [0.035, 0.12, 0.035], [0, 0, 0], dark);
box(tool, [0.012, 0.09, 0.012], [0, -0.1, 0], metal);
root.add(tool);
root.visible = false;
camera.add(root);

let blend = 0;
let clock = 0;
let lastKind: HoldActionKind | null = null;
const toShoulder = new THREE.Vector3();
const forward = new THREE.Vector3(0, 0, 1);

function place(hand: THREE.Group, arm: THREE.Group, x: number, y: number, z: number): void {
  hand.position.set(x, y, z);
  // Palms stay level with the ground whatever the head pitch.
  hand.rotation.set(-camera.rotation.x + 0.15, 0, 0);
  const side = Math.sign(x) || 1;
  toShoulder.set(side * 0.24 - x, SHOULDER_Y - y, SHOULDER_Z - z).normalize();
  arm.position.copy(hand.position);
  arm.quaternion.setFromUnitVectors(forward, toShoulder);
}

/** Per frame: shows the pumping hands while `active`, easing them in from below the view. */
export function updateReviveHands(kind: HoldActionKind | null, dt: number, progress = 0): void {
  const active = kind !== null;
  if (kind && kind !== lastKind) clock = 0;
  if (kind) lastKind = kind;
  blend += ((active ? 1 : 0) - blend) * (1 - Math.exp(-dt * 10));
  if (!active && blend < 0.02) blend = 0;
  root.visible = blend > 0;
  if (!root.visible) {
    clock = 0;
    return;
  }
  clock += dt;
  const drop = (1 - blend) * 0.35; // slide up into view
  const action = kind ?? lastKind;
  bomb.visible = action === 'plant';
  syringe.visible = action === 'revive';
  tool.visible = action === 'defuse';
  if (action === 'plant') {
    const lower = THREE.MathUtils.smoothstep(progress, 0.75, 1) * 0.34;
    bomb.position.set(0, -0.26 - drop - lower, -0.53);
    bomb.rotation.x = -0.3;
    place(leftHand, leftArm, -0.14, -0.31 - drop - lower, -0.5);
    const tap = Math.max(0, Math.sin(clock * 10)) * 0.025 * (1 - lower / 0.34);
    place(rightHand, rightArm, 0.055, -0.29 - drop - lower, -0.44 - tap);
  } else if (action === 'revive') {
    const inject = THREE.MathUtils.smoothstep(progress, 0.25, 0.6);
    place(leftHand, leftArm, -0.17, -0.42 - drop, -0.57);
    place(rightHand, rightArm, 0.12, -0.24 - drop - inject * 0.18, -0.5);
    syringe.position.copy(rightHand.position).add(new THREE.Vector3(0, -0.08, -0.03));
    syringe.rotation.x = 0.35;
  } else {
    const turn = Math.sin(clock * 5) * 0.035;
    place(leftHand, leftArm, -0.15, -0.39 - drop, -0.58);
    place(rightHand, rightArm, 0.12 + turn, -0.34 - drop, -0.55);
    tool.position.copy(rightHand.position).add(new THREE.Vector3(0, -0.08, -0.02));
    tool.rotation.z = turn * 6;
  }
}

export function areReviveHandsVisible(): boolean {
  return root.visible;
}
