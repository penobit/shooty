import { sounds } from '../../audio/sounds.ts';
import { WEAPON_MAG_SIZE, type WeaponDefinition } from '../types.ts';

export const ar: WeaponDefinition = {
  presentation: {
    restPosition: { x: 0.25, y: -0.22, z: -0.18 },
    adsDefault: { y: -0.14, z: -0.28 },
    sprintPose: { posX: 0.08, dip: 0.2, posZ: 0.04, rotX: -0.4, rotY: 0.3, rotZ: 0.12 },
    reloadPose: { dip: 0.25, rotation: 0.6 },
  },
  name: 'M4A1',
  magSize: WEAPON_MAG_SIZE.ar,
  fireRate: 0.08,
  damage: 25,
  zoneDamage: { head: 50, torso: 20, arm: 10, leg: 10 },
  recoilKick: 0.03,
  recoilRecovery: 12,
  hipSpread: 0.08,
  weight: 3.4,
  // COD-style assault-rifle scope: the gun stays visible and you look through the scope's
  // eyepiece (adsEyeDist = distance from the eye to the eyepiece lens). ~2.4x zoom.
  adsFov: 35,
  adsEyeDist: 0.34,
  scopeSensMul: 0.8,
  // Sniper rifles: set `scoped: true` and `scopeFov` to show the full-screen
  // circular scope overlay (js/ui/scope.ts) and hide the viewmodel while aimed.
  scoped: false,
  adsSpreadMul: 0.25,
  adsRecoilMul: 0.6,
  adsMoveMul: 0.6,
  adsSpeed: 10,
  adsSensMul: 0.7,
  recoilPattern: {
    pitch: 0.01,
    sway: 0.005,
    growth: 0.04,
    maxScale: 2.5,
    maxPitch: 0.3,
    spreadGrowth: 0.05,
    maxSpreadScale: 2.0,
  },
  sound: sounds.arShot,
  boltSound: sounds.arBolt,
  reloadTime: 2.2,
};
