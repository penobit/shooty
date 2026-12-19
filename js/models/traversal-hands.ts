import * as THREE from 'three';
import { camera } from '../core/scene.ts';
import { addBatmanGauntlet, buildWeaponPalm } from './hands.ts';
import { segment } from './shared/shapes.ts';
import { getWeaponMaterials } from './weapons/weapon-materials.ts';
import type { TraversalKind } from '../systems/traversal.ts';

// First-person hands planted on the ledge during vault / window / climb moves.

export interface HandPose {
  x: number;
  y: number;
  z: number;
  rotX: number;
}

/** How far to the side (metres) the planted hand sits from the grip point. */
const GRIP_SIDE = 0.17;
/** Past this camera-space depth the planted hand is behind the eye and hidden. */
const HAND_MIN_DEPTH = -0.08;

export interface TraversalGrip {
  obstacleTopY: number;
  gripX: number;
  gripZ: number;
  dirX: number;
  dirZ: number;
}

const gripPoint = new THREE.Vector3();

/** Pose for a hand pinned to the obstacle's edge in the world, seen from the camera. */
function plantedHandPose(grip: TraversalGrip, side: 1 | -1): HandPose | null {
  gripPoint.set(
    grip.gripX - grip.dirZ * GRIP_SIDE * side,
    grip.obstacleTopY + 0.05,
    grip.gripZ + grip.dirX * GRIP_SIDE * side,
  );
  camera.worldToLocal(gripPoint);
  if (gripPoint.z > HAND_MIN_DEPTH) return null;
  // Keep the palm level on the ledge regardless of where the head is pitched.
  return { x: gripPoint.x, y: gripPoint.y, z: gripPoint.z, rotX: -camera.rotation.x };
}

const SHOULDER_Y = -0.32;
const SHOULDER_Z = 0.15;
const ARM_LENGTH = 1.6;

function buildHand(): THREE.Group {
  const { skin } = getWeaponMaterials();
  const hand = new THREE.Group();
  hand.add(buildWeaponPalm(skin));
  hand.visible = false;
  return hand;
}

/** Forearm lying along local +Z (hand towards the shoulder), long enough to leave the view. */
function buildArm(side: 1 | -1): THREE.Group {
  const { skin, sleeve } = getWeaponMaterials();
  const arm = new THREE.Group();
  // segment() bakes its own centre/orientation into the mesh, so keep it in a pivot group at the wrist.
  arm.add(
    segment(new THREE.Vector3(0, 0, 0.03), new THREE.Vector3(0, 0, ARM_LENGTH), 0.05, sleeve, 16),
  );
  const gauntlet = new THREE.Group();
  gauntlet.rotation.x = -Math.PI / 2;
  arm.add(gauntlet);
  addBatmanGauntlet(gauntlet, skin, side);
  arm.visible = false;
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

const toShoulder = new THREE.Vector3();
const forward = new THREE.Vector3(0, 0, 1);

function place(hand: THREE.Group, arm: THREE.Group, pose: HandPose, side: 1 | -1): void {
  hand.position.set(pose.x, pose.y, pose.z);
  hand.rotation.set(pose.rotX, 0, 0);
  // Aim the arm from the hand back to the shoulder so it stays attached to the body.
  toShoulder.set(side * 0.24 - pose.x, SHOULDER_Y - pose.y, SHOULDER_Z - pose.z).normalize();
  arm.position.copy(hand.position);
  arm.quaternion.setFromUnitVectors(forward, toShoulder);
}

/**
 * Show and pose the hands for the current move, or hide them when `kind` is null.
 * Hands stay planted on the obstacle (`grip`): vaults and window crossings are
 * one-handed, climbs use both hands.
 */
export function updateTraversalHands(
  kind: TraversalKind | null,
  t: number,
  grip: TraversalGrip | null = null,
): void {
  root.visible = kind !== null && t < 0.95;
  if (kind === null) return;
  camera.updateMatrixWorld();
  const left = grip ? plantedHandPose(grip, -1) : null;
  const right = grip && kind === 'climb' ? plantedHandPose(grip, 1) : null;
  show(leftHand, leftArm, left, -1);
  show(rightHand, rightArm, right, 1);
}

function show(hand: THREE.Group, arm: THREE.Group, pose: HandPose | null, side: 1 | -1): void {
  hand.visible = pose !== null;
  arm.visible = pose !== null;
  if (pose) place(hand, arm, pose, side);
}

export function areTraversalHandsVisible(): boolean {
  return root.visible;
}
