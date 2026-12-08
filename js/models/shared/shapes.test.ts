import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { at, ball, cyl, rbox, segment } from './shapes.ts';

describe('shared model shapes', () => {
  const material = new THREE.MeshBasicMaterial();

  it('creates expected mesh geometry and preserves material', () => {
    expect(rbox(1, 2, 3, material).material).toBe(material);
    expect(cyl(0.5, 2, material).geometry).toBeInstanceOf(THREE.CylinderGeometry);
    expect(ball(0.5, material).geometry).toBeInstanceOf(THREE.SphereGeometry);
  });

  it('places and connects meshes at the requested coordinates', () => {
    const mesh = new THREE.Mesh();
    expect(at(mesh, 1, 2, 3)).toBe(mesh);
    expect(mesh.position.toArray()).toEqual([1, 2, 3]);
    const limb = segment(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 2, 0), 0.1, material);
    expect(limb.position.y).toBe(1);
    expect(limb.geometry).toBeInstanceOf(THREE.CapsuleGeometry);
  });
});
