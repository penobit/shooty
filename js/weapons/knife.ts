import { playNoise } from '../audio/audio.ts';
import { KNIFE_SLASH } from './melee.ts';
import type { WeaponDefinition } from './types.ts';

export const knife: WeaponDefinition = {
  presentation: {
    restPosition: { x: 0.225, y: -0.235, z: -0.51 },
    adsDefault: { y: -0.235, z: -0.51 },
    sprintPose: { posX: 0.03, dip: 0.06, posZ: 0.04, rotX: 0.28, rotY: 0.12, rotZ: -0.15 },
    reloadPose: { dip: 0, rotation: 0 },
  },
  name: 'Knife',
  magSize: 0,
  fireRate: KNIFE_SLASH.cooldown,
  damage: KNIFE_SLASH.damage,
  recoilKick: 0,
  recoilRecovery: 8,
  hipSpread: 0,
  weight: 0.3,
  adsFov: 75,
  adsSpreadMul: 1,
  adsRecoilMul: 1,
  adsMoveMul: 1,
  adsSpeed: 25,
  adsSensMul: 1,
  recoilPattern: {
    pitch: 0,
    sway: 0,
    growth: 0,
    maxScale: 1,
    maxPitch: 0,
    spreadGrowth: 0,
    maxSpreadScale: 1,
  },
  sound: (position) => playNoise(0.13, 0.11, 1700, position),
  boltSound: () => undefined,
  reloadTime: 0,
};
