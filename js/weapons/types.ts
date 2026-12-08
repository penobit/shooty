import { FIREARM_CATALOG, FIREARM_KEYS, type FirearmKey } from './catalog.ts';
import type { AudioPosition } from '../audio/audio.ts';

export type { FirearmKey } from './catalog.ts';
export type WeaponKey = FirearmKey | 'knife';
export type FiringHand = 'right' | 'left';
export const WEAPON_MAG_SIZE = { knife: 0 } as Record<WeaponKey, number>;
for (const key of FIREARM_KEYS) WEAPON_MAG_SIZE[key] = FIREARM_CATALOG[key].magazine;
export type HitZone = 'head' | 'torso' | 'arm' | 'leg';

export interface RecoilPattern {
  pitch: number;
  sway: number;
  growth: number;
  maxScale: number;
  maxPitch: number;
  spreadGrowth: number;
  maxSpreadScale: number;
}

export interface WeaponPresentation {
  restPosition: { x: number; y: number; z: number };
  adsDefault: { y: number; z: number };
  sprintPose: {
    posX: number;
    dip: number;
    posZ: number;
    rotX: number;
    rotY: number;
    rotZ: number;
  };
  reloadPose: { dip: number; rotation: number };
}

export interface WeaponDefinition {
  presentation: WeaponPresentation;
  name: string;
  magSize: number;
  fireRate: number;
  damage: number;
  recoilKick: number;
  recoilRecovery: number;
  hipSpread: number;
  /** Weapon mass in kilograms. */
  weight: number;
  adsFov: number;
  adsSpreadMul: number;
  adsRecoilMul: number;
  adsMoveMul: number;
  adsSpeed: number;
  adsSensMul: number;
  adsEyeDist?: number;
  scopeSensMul?: number;
  scoped?: boolean;
  boltAction?: boolean;
  pellets?: number;
  scopeFov?: number;
  zoneDamage?: Record<HitZone, number>;
  recoilPattern: RecoilPattern;
  /** Plays the firing cue; position spatializes it around the listener. */
  sound: (position?: AudioPosition) => void;
  boltSound: () => void;
  reloadTime: number;
}
