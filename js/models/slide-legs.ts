import * as THREE from 'three';
import { camera } from '../core/scene.ts';
import { player } from '../entities/player.ts';
import { rbox, segment } from './shared/shapes.ts';

// First-person legs are separate from the remote character rig so they can be
// shown only during a slide, without obstructing the normal weapon view.
const trousers = new THREE.MeshStandardMaterial({ color: 0x424b37, roughness: 0.96 });
const kneePads = new THREE.MeshStandardMaterial({ color: 0x272b26, roughness: 0.9 });
const boots = new THREE.MeshStandardMaterial({ color: 0x181b1a, roughness: 0.86 });

const legs = new THREE.Group();
legs.visible = false;
camera.add(legs);

function makeLeg(side: number): THREE.Group {
  const leg = new THREE.Group();
  leg.position.x = side * 0.22;

  leg.add(
    segment(
      new THREE.Vector3(0, 0, -0.2),
      new THREE.Vector3(side * 0.02, -0.16, -0.77),
      0.125,
      trousers,
    ),
  );
  leg.add(
    segment(
      new THREE.Vector3(side * 0.02, -0.16, -0.77),
      new THREE.Vector3(side * 0.035, -0.27, -1.32),
      0.095,
      trousers,
    ),
  );

  const pad = rbox(0.19, 0.1, 0.17, kneePads, 0.025);
  pad.position.set(side * 0.02, -0.17, -0.78);
  leg.add(pad);

  const boot = rbox(0.23, 0.16, 0.4, boots, 0.035);
  boot.position.set(side * 0.035, -0.29, -1.47);
  boot.rotation.x = -0.08;
  leg.add(boot);

  const toe = rbox(0.21, 0.055, 0.15, kneePads, 0.018);
  toe.position.set(side * 0.035, -0.37, -1.62);
  leg.add(toe);

  legs.add(leg);
  return leg;
}

const left = makeLeg(-1);
const right = makeLeg(1);
let slideBlend = 0;

export function updateSlideLegs(dt: number): number {
  const target = player.sliding ? 1 : 0;
  slideBlend += (target - slideBlend) * (1 - Math.exp(-dt * (target ? 18 : 20)));
  legs.visible = slideBlend > 0.04;
  if (!legs.visible) return 0;

  const eased = slideBlend * slideBlend * (3 - 2 * slideBlend);
  legs.position.set(0, -1.1 + eased * 0.74, -0.3 + eased * 0.3);
  const sway = Math.sin(performance.now() * 0.018) * 0.018 * eased;
  left.rotation.y = -0.035 + sway;
  right.rotation.y = 0.035 - sway;
  left.rotation.x = 0.025 * eased;
  right.rotation.x = -0.025 * eased;
  return eased;
}

export function hideSlideLegs(): void {
  slideBlend = 0;
  legs.visible = false;
}
