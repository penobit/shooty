import { sounds } from '../../audio/sounds.ts';
import { WEAPON_MAG_SIZE, type WeaponDefinition } from '../types.ts';

export const pistol: WeaponDefinition = {
  presentation: {
    restPosition: { x: 0.22, y: -0.2, z: -0.47 },
    adsDefault: { y: -0.09, z: -0.25 },
    sprintPose: { posX: 0.06, dip: 0.12, posZ: 0.05, rotX: 0.55, rotY: 0.35, rotZ: -0.2 },
    reloadPose: { dip: 0.06, rotation: 0.22 },
  },
  name: 'Desert Eagle',
  magSize: WEAPON_MAG_SIZE.pistol,
  fireRate: 0.25,
  damage: 20,
  zoneDamage: { head: 60, torso: 20, arm: 10, leg: 10 },
  recoilKick: 0.06,
  recoilRecovery: 8,
  hipSpread: 0.05,
  weight: 2.0,
  adsFov: 75,
  adsSpreadMul: 0.25,
  adsRecoilMul: 0.6,
  adsMoveMul: 0.6,
  adsSpeed: 25,
  adsSensMul: 0.9,
  recoilPattern: {
    pitch: 0.035,
    sway: 0.012,
    growth: 0.1,
    maxScale: 1.8,
    maxPitch: 0.25,
    spreadGrowth: 0.04,
    maxSpreadScale: 1.5,
  },
  sound: sounds.pistolShot,
  boltSound: sounds.pistolBolt,
  reloadTime: 1.4,
};
