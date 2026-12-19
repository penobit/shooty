import { getWeaponDefinition } from '../weapons/equipped.ts';
// Camera (view) recoil for sustained fire.
// The kick is kept as a separate offset from player.pitch / player.yaw so that
// mouse aim is never permanently modified. The offset decays back to zero after
// firing stops, and mouse movement made during recovery adds on top naturally.

import { game } from '../state.ts';
import type { WeaponDefinition, WeaponKey } from '../weapons/definitions.ts';
import { getScopeSway } from '../ui/scope.ts';

export interface ViewAngles {
  pitch: number;
  yaw: number;
}

const IDLE_BURST_RESET = 1.0; // seconds without a shot before the burst counter resets
const RECOVER_TAU = 0.13; // exponential recovery time constant (~0.5 s to settle)
const PITCH_LIMIT = Math.PI / 2 - 0.05;

// offsets in radians; offsetPitch > 0 means the view is kicked UP
let offsetPitch = 0;
let offsetYaw = 0;
let burstIndex = 0; // shots fired in the current burst
let timeSinceShot = Infinity;
let fireGap = 0.12; // firing counts as "stopped" after this many seconds idle
let lastWeaponKey: WeaponKey | null = null;

function patternFor(key: WeaponKey): WeaponDefinition['recoilPattern'] {
  return getWeaponDefinition(key).recoilPattern;
}

// Scale applied to kick/sway: grows with burst length, capped per weapon
function kickScale(pattern: WeaponDefinition['recoilPattern']): number {
  return Math.min(1 + burstIndex * pattern.growth, pattern.maxScale);
}

// Multiplier applied to weapon spread (grows during sustained fire; half as fast when aimed)
export function getSpreadScale(
  weaponKey: WeaponKey = game.currentWeaponKey,
  adsT: number = 0,
): number {
  const p = patternFor(weaponKey);
  const growth = p.spreadGrowth * (1 - 0.5 * adsT);
  return Math.min(1 + burstIndex * growth, p.maxSpreadScale);
}

// Called once per shot, after the shot's ray has been computed from the current view.
// adsT (0..1) scales the kick down towards the weapon's adsRecoilMul while aimed.
export function recordShot(weaponKey: WeaponKey, adsT: number = 0): void {
  const p = patternFor(weaponKey);
  const aimMul = 1 + (getWeaponDefinition(weaponKey).adsRecoilMul - 1) * adsT;
  if (weaponKey !== lastWeaponKey) {
    burstIndex = 0;
    lastWeaponKey = weaponKey;
  }
  if (timeSinceShot > IDLE_BURST_RESET) burstIndex = 0;

  const scale = kickScale(p) * aimMul;
  offsetPitch = Math.min(offsetPitch + p.pitch * scale, p.maxPitch);
  offsetYaw += (Math.random() - 0.5) * 2 * p.sway * scale;

  burstIndex++;
  fireGap = Math.max(0.12, getWeaponDefinition(weaponKey).fireRate * 1.6);
  timeSinceShot = 0;
}

// Per-frame update: recovers the offset once firing has stopped.
export function updateRecoil(dt: number): void {
  timeSinceShot += dt;

  if (game.gameOver) {
    resetRecoil();
    return;
  }

  if (timeSinceShot > IDLE_BURST_RESET) burstIndex = 0;

  if (timeSinceShot > fireGap) {
    const k = Math.exp(-dt / RECOVER_TAU);
    offsetPitch *= k;
    offsetYaw *= k;
    if (Math.abs(offsetPitch) < 1e-4) offsetPitch = 0;
    if (Math.abs(offsetYaw) < 1e-4) offsetYaw = 0;
  }
}

// Combined view angles used for both the camera and the shot ray.
export function getViewAngles(pitch: number, yaw: number): ViewAngles {
  const sway = getScopeSway(); // scope breathing (0 unless a scoped weapon is aimed)
  return {
    pitch: Math.max(-PITCH_LIMIT, Math.min(PITCH_LIMIT, pitch + offsetPitch + sway.pitch)),
    yaw: yaw + offsetYaw + sway.yaw,
  };
}

// Current upward view kick in radians (0 when settled); drives the crosshair gap.
export function getRecoilKick(): number {
  return offsetPitch;
}

export function resetRecoil(): void {
  offsetPitch = 0;
  offsetYaw = 0;
  burstIndex = 0;
  timeSinceShot = Infinity;
}
