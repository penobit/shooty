import * as THREE from 'three';
import { rbox, segment } from './shared/shapes.ts';

export interface AddHandsOptions {
  skinMat: THREE.Material;
  sleeveMat: THREE.Material;
  rightPos: THREE.Vector3;
  rightRot: number;
  leftPos: THREE.Vector3;
  leftRot: number;
}

export function buildWeaponPalm(material: THREE.Material): THREE.Mesh {
  return rbox(0.105, 0.112, 0.125, material, 0.045);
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
    hand.add(
      buildWeaponPalm(skinMat),
      segment(
        new THREE.Vector3(0, -0.018, 0.039),
        new THREE.Vector3(elbowX, -0.42, 0.36),
        0.048,
        sleeveMat,
        16,
      ),
    );
    return hand;
  }
}
