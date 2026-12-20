import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { positionExecutionCamera, sampleExecutionPose } from './execution-presentation.ts';

describe('execution presentation', () => {
  it('samples distinct actions and roles, clamping invalid progress', () => {
    expect(sampleExecutionPose('kick-pistol', 'attacker', 0.27).legR).toBeLessThan(-1);
    expect(sampleExecutionPose('knife', 'attacker', 0.48).armL).toBeLessThan(-1.3);
    expect(sampleExecutionPose('neck-snap', 'victim', 1).headY).toBeLessThan(-0.5);
    expect(sampleExecutionPose('knife', 'attacker', NaN)).toEqual(
      sampleExecutionPose('knife', 'attacker', 0),
    );
    expect(sampleExecutionPose('knife', 'victim', 2)).toEqual(
      sampleExecutionPose('knife', 'victim', 1),
    );
  });

  it('frames the slit throat from in front of both characters', () => {
    const camera = new THREE.PerspectiveCamera();
    const victim = new THREE.Vector3();
    const attacker = new THREE.Vector3(0, 0, 0.35);
    positionExecutionCamera(camera, 'knife', 0.55, attacker, victim, 0);
    expect(camera.position.z).toBeLessThan(-2);
    expect(Math.abs(camera.position.x)).toBeLessThan(1);
  });

  it('frames the pistol shot from the opposite side of the victim', () => {
    const camera = new THREE.PerspectiveCamera();
    const attacker = new THREE.Vector3(-0.55, 0, -2.05);
    const victim = new THREE.Vector3(0, 0, -0.87);
    positionExecutionCamera(camera, 'kick-pistol', 0.81, attacker, victim, 0);
    expect(camera.position.x).toBeGreaterThan(victim.x);
  });

  it('provides different cinematic views and respects obstructions', () => {
    const camera = new THREE.PerspectiveCamera();
    const attacker = new THREE.Vector3();
    const victim = new THREE.Vector3(0, 0, -1);
    positionExecutionCamera(camera, 'neck-snap', 0.5, attacker, victim, 0);
    const first = camera.position.clone();
    positionExecutionCamera(camera, 'kick-pistol', 0.5, attacker, victim, 0);
    expect(camera.position.distanceTo(first)).toBeGreaterThan(0.8);
    const wall = new THREE.Mesh(new THREE.BoxGeometry(0.1, 10, 10), new THREE.MeshBasicMaterial());
    wall.position.x = 1;
    wall.updateMatrixWorld();
    positionExecutionCamera(camera, 'neck-snap', 0.5, attacker, victim, 0, [wall]);
    expect(camera.position.x).toBeLessThan(1);
  });
});
