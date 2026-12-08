import { sounds } from '../../audio/sounds.ts';
import { WEAPON_MAG_SIZE, type WeaponDefinition } from '../types.ts';

// Bolt-action sniper rifle: full-screen scope, 30% hp on arm/leg, 65% on body, 100% on head.
export const sniper: WeaponDefinition = {
  presentation: {
    restPosition: { x: 0.25, y: -0.23, z: -0.18 },
    adsDefault: { y: -0.16, z: -0.28 },
    sprintPose: { posX: 0.08, dip: 0.22, posZ: 0.04, rotX: -0.45, rotY: 0.3, rotZ: 0.12 },
    reloadPose: { dip: 0.25, rotation: 0.6 },
  },
  name: 'AWP',
  magSize: WEAPON_MAG_SIZE.sniper,
  fireRate: 1.3,
  damage: 65,
  zoneDamage: { head: 100, torso: 65, arm: 30, leg: 30 },
  recoilKick: 0.09,
  recoilRecovery: 6,
  hipSpread: 0.2,
  weight: 5,
  adsFov: 20,
  adsEyeDist: 0.3,
  scoped: true,
  boltAction: true,
  scopeFov: 12,
  scopeSensMul: 0.4,
  adsSpreadMul: 0.01,
  adsRecoilMul: 0.5,
  adsMoveMul: 0.45,
  adsSpeed: 3,
  adsSensMul: 0.6,
  recoilPattern: {
    pitch: 0.04,
    sway: 0.004,
    growth: 0,
    maxScale: 1,
    maxPitch: 0.1,
    spreadGrowth: 0,
    maxSpreadScale: 1,
  },
  sound: sounds.sniperShot,
  boltSound: sounds.sniperBolt,
  reloadTime: 2.8,
};
