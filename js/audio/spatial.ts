import * as THREE from 'three';
import { camera } from '../core/scene.ts';
import type { AudioPosition } from './audio.ts';

/** Anything with a world position that can be heard. */
export interface SpatialSource {
  x: number;
  y: number;
  z: number;
}

const _offset = new THREE.Vector3();
const _inverse = new THREE.Quaternion();

/**
 * Converts a world position into listener space (x right, y up, z backwards)
 * using the camera's current position and orientation. The HRTF panner then
 * places the sound anywhere on the full 360° circle around the listener.
 */
export function toListenerSpace(source: SpatialSource): AudioPosition {
  _offset.set(source.x, source.y, source.z).sub(camera.position);
  _inverse.copy(camera.quaternion).invert();
  _offset.applyQuaternion(_inverse);
  return { x: _offset.x, y: _offset.y, z: _offset.z };
}
