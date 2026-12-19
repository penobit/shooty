import * as THREE from 'three';
import { camera } from '../core/scene.ts';
import { addBatmanGauntlet, buildWeaponPalm } from './hands.ts';
import { segment } from './shared/shapes.ts';
import { getWeaponMaterials } from './weapons/weapon-materials.ts';

// First-person hands for hold actions (revive / plant / defuse): the gun is put away and both
// palms press down on the ground in front of the player in a steady chest-compression rhythm.

const PUMP_HZ = 1.8;
const BASE_Y = -0.36;
const BASE_Z = -0.42;
const PUMP_DEPTH = 0.06;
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
root.visible = false;
camera.add(root);

let blend = 0;
let clock = 0;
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
export function updateReviveHands(active: boolean, dt: number): void {
  blend += ((active ? 1 : 0) - blend) * (1 - Math.exp(-dt * 10));
  if (!active && blend < 0.02) blend = 0;
  root.visible = blend > 0;
  if (!root.visible) {
    clock = 0;
    return;
  }
  clock += dt;
  const pump = Math.max(0, Math.sin(clock * Math.PI * 2 * PUMP_HZ));
  const drop = (1 - blend) * 0.35; // slide up into view
  const y = BASE_Y - drop - pump * PUMP_DEPTH;
  const z = BASE_Z + pump * 0.02;
  // One hand stacked on the other, fingers interlocked.
  place(rightHand, rightArm, 0.035, y + 0.035, z + 0.01);
  place(leftHand, leftArm, -0.035, y, z);
}

export function areReviveHandsVisible(): boolean {
  return root.visible;
}
