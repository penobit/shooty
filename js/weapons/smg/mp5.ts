import { sounds } from '../../audio/sounds.ts';
import { WEAPON_MAG_SIZE, type WeaponDefinition } from '../types.ts';

export const mp5: WeaponDefinition = {
  presentation: {
    restPosition: { x: 0.25, y: -0.22, z: -0.18 },
    adsDefault: { y: -0.13, z: -0.28 },
    sprintPose: { posX: 0.08, dip: 0.19, posZ: 0.04, rotX: -0.4, rotY: 0.3, rotZ: 0.12 },
    reloadPose: { dip: 0.25, rotation: 0.6 },
  },
  name: 'MP5',
  magSize: WEAPON_MAG_SIZE.mp5,
  fireRate: 0.035,
  damage: 22,
  zoneDamage: { head: 44, torso: 15, arm: 6, leg: 6 },
  recoilKick: 0.025,
  recoilRecovery: 14,
  hipSpread: 0.065,
  weight: 3.1,
  adsFov: 48,
  adsSpreadMul: 0.3,
  adsRecoilMul: 0.55,
  adsMoveMul: 0.8,
  adsSpeed: 14,
  adsSensMul: 0.8,
  recoilPattern: {
    pitch: 0.012,
    sway: 0.007,
    growth: 0.05,
    maxScale: 2,
    maxPitch: 0.2,
    spreadGrowth: 0.035,
    maxSpreadScale: 1.7,
  },
  sound: sounds.arShot,
  boltSound: sounds.mp5Bolt,
  reloadTime: 1.8,
};
