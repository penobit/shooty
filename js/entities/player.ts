import * as THREE from 'three';
import type { TraversalState } from '../systems/traversal.ts';
import { MAX_ARMOR_HP, MAX_HP } from '../net/protocol.ts';

export interface PlayerState {
  pos: THREE.Vector3;
  /** Horizontal world-space velocity in m/s. */
  velX: number;
  velZ: number;
  velY: number;
  onGround: boolean;
  groundY: number;
  yaw: number;
  pitch: number;
  walkSpeed: number;
  sprintSpeed: number;
  jumpForce: number;
  gravity: number;
  hp: number;
  maxHp: number;
  /** Armor points: soak damage before hp (refilled by plates, see systems/armor.ts). */
  armor: number;
  maxArmor: number;
  radius: number;
  stepTimer: number;
  stance: 'standing' | 'crouching' | 'prone';
  stanceHeight: number;
  sliding: boolean;
  slideTimer: number;
  slideCooldown: number;
  slideDirection: THREE.Vector3;
  /** Active vault/climb/window move, or null. */
  traversal: TraversalState | null;
}

export const player: PlayerState = {
  pos: new THREE.Vector3(0, 1.6, 0),
  velX: 0,
  velZ: 0,
  velY: 0,
  onGround: true,
  groundY: 1.6,
  yaw: 0,
  pitch: 0,
  walkSpeed: 5.0,
  sprintSpeed: 8.0,
  jumpForce: 6.5,
  gravity: 18,
  hp: MAX_HP,
  maxHp: MAX_HP,
  armor: MAX_ARMOR_HP,
  maxArmor: MAX_ARMOR_HP,
  radius: 0.4,
  stepTimer: 0,
  stance: 'standing',
  stanceHeight: 1.6,
  sliding: false,
  slideTimer: 0,
  slideCooldown: 0,
  slideDirection: new THREE.Vector3(0, 0, -1),
  traversal: null,
};
