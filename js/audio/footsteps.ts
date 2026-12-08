/** Enemies walking anywhere inside this radius (metres) can be heard. */
export const ENEMY_STEP_RANGE = 50;

/** Loudness of a footstep at the enemy's feet before distance falloff. */
const ENEMY_STEP_BASE_VOLUME = 0.08;

/**
 * Loudness of an enemy footstep heard from `distance` metres away. Falls off
 * smoothly to silence at ENEMY_STEP_RANGE, so nearby steps are clearly louder
 * than distant ones while still carrying across the map.
 */
export function enemyStepVolume(distance: number): number {
  const d = Math.max(0, distance);
  if (!Number.isFinite(d) || d >= ENEMY_STEP_RANGE) return 0;
  const falloff = 1 - d / ENEMY_STEP_RANGE;
  return ENEMY_STEP_BASE_VOLUME * Math.sqrt(falloff);
}

/**
 * Footstep volume is computed explicitly from distance, so give the panner a
 * far wider range; otherwise its own attenuation would be applied on top.
 */
export const ENEMY_STEP_PANNER_RANGE = ENEMY_STEP_RANGE * 20;
