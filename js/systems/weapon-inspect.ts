import { getEquippedWeapon, game } from '../state.ts';
import { getAds } from './ads.ts';
import { isUsingArmor } from './armor.ts';
import { input } from './input.ts';
import type { Euler, Vector3 } from 'three';

const INSPECT_DURATION = 2.45;
let elapsed: number | null = null;

function canInspect(): boolean {
  const { weapon } = game;
  const equipped = getEquippedWeapon();
  return (
    game.started &&
    !game.gameOver &&
    equipped !== null &&
    input.pointerLocked &&
    !input.mouseDown &&
    !(equipped === 'knife' && input.secondaryDown) &&
    !input.adsHeld &&
    getAds() < 0.02 &&
    !weapon.reloading &&
    !weapon.reloadOnRelease &&
    !weapon.switching &&
    !weapon.knifeAttack &&
    weapon.boltCycleTimer <= 0 &&
    !isUsingArmor()
  );
}

export function startWeaponInspect(): void {
  if (elapsed === null && canInspect()) elapsed = 0;
}

export function cancelWeaponInspect(): void {
  elapsed = null;
}

function smooth(from: number, to: number, time: number): number {
  const t = Math.max(0, Math.min(1, (time - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

export function applyWeaponInspect(dt: number, position: Vector3, rotation: Euler): void {
  if (elapsed === null) return;
  if (!canInspect() || elapsed + dt >= INSPECT_DURATION) {
    cancelWeaponInspect();
    return;
  }

  elapsed += dt;
  const lift = smooth(0, 0.46, elapsed) * (1 - smooth(1.86, INSPECT_DURATION, elapsed));
  const turn = smooth(0.1, 0.65, elapsed) * (1 - smooth(1.78, 2.32, elapsed));
  const rock = smooth(0.69, 1.53, elapsed) * (1 - smooth(1.56, 2.12, elapsed));

  // Lift the whole viewmodel, then turn the body of the gun across the player's view.
  position.x -= lift * 0.08;
  position.y += lift * 0.16;
  position.z -= lift * 0.24;
  rotation.x += lift * 0.19 - rock * 0.11;
  rotation.y += turn * 0.85 - rock * 0.12;
  rotation.z -= turn * 0.12 + rock * 0.26;
}
