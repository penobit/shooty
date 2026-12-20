import * as THREE from 'three';
import { scene, SUN_DIR } from './scene.ts';
import { registerRenderTargets } from '../settings/quality.ts';

export interface LampFixture {
  mount: [number, number, number];
  dir: [number, number, number];
}

// Wall-mounted lamps. `mount` is the fixture position on the inner wall face,
// `dir` points away from the wall into the room. map.js builds the fixtures from this.
export const LAMPS: LampFixture[] = [
  { mount: [-22.95, 2.9, 0], dir: [1, 0, 0] },
  { mount: [22.95, 2.9, 0], dir: [-1, 0, 0] },
  { mount: [0, 2.9, -22.95], dir: [0, 0, 1] },
  { mount: [0, 2.9, 22.95], dir: [0, 0, -1] },
];

// Cool sky fill from above, warm bounce from the ground.
const ambient = new THREE.HemisphereLight(0xb4c4e0, 0x3b322c, 0.9);
scene.add(ambient);

// Warm low sun. Map size, shadow frustum and normal bias come from the quality preset
// (applied by registerRenderTargets below). The frustum covers the 48 m arena.
const sun = new THREE.DirectionalLight(0xffd8ae, 2.2);
sun.position.copy(SUN_DIR).multiplyScalar(50);
sun.shadow.bias = -0.0004;
scene.add(sun);

export function setNightLighting(night: boolean): void {
  sun.color.setHex(night ? 0x9bbbe8 : 0xffd8ae);
  sun.intensity = night ? 0.85 : 2.2;
  ambient.intensity = night ? 0.6 : 0.9;
}

// Warm practical lamps on the walls. No shadows (cheap), just atmosphere.
// Only the first N are visible; N comes from the quality preset (see settings/quality.js).
const pointLights: THREE.PointLight[] = LAMPS.map(({ mount, dir }: LampFixture) => {
  const light = new THREE.PointLight(0xffa860, 9, 16, 2);
  light.position.set(mount[0] + dir[0] * 0.5, mount[1] + dir[1] * 0.5, mount[2] + dir[2] * 0.5);
  scene.add(light);
  return light;
});

// Repositions the wall-lamp fixtures and their point lights for the active arena size.
export function setLampRing(half: number): void {
  const d = half - 1.05;
  const ring: [number, number, number, number, number, number][] = [
    [-d, 2.9, 0, 1, 0, 0],
    [d, 2.9, 0, -1, 0, 0],
    [0, 2.9, -d, 0, 0, 1],
    [0, 2.9, d, 0, 0, -1],
  ];
  for (let i = 0; i < LAMPS.length; i++) {
    const r = ring[i];
    const lamp = LAMPS[i];
    const light = pointLights[i];
    if (!r || !lamp || !light) continue;
    lamp.mount = [r[0], r[1], r[2]];
    lamp.dir = [r[3], r[4], r[5]];
    light.position.set(r[0] + r[3] * 0.5, r[1] + r[4] * 0.5, r[2] + r[5] * 0.5);
  }
}

registerRenderTargets({ sun, pointLights });
