import * as THREE from 'three';
import type { WindowDef } from '../maps/types.ts';
import { WALL_H } from '../config/constants.ts';
import { collidesWithWall } from '../world/collision.ts';
import { getActiveMap, getGroundHeight, getRailTopAt, walls } from '../world/map.ts';

// Vaulting, climbing and window traversal for the local player.
// Detection and path math live here; player-update.ts drives the state and the
// animation modules (traversal-pose.ts, traversal-view.ts) read its progress.

export { ledgeRelativeToFeet, sampleTraversalFeet, type LedgeTarget } from './traversal-path.ts';

export type TraversalKind = 'vault' | 'climb' | 'window';

/** Standing character height used by the traversal thresholds (metres). */
export const PLAYER_HEIGHT = 1.8;
/** Obstacles up to this height above the feet are vaulted (low walls, parapets, sills). */
export const VAULT_MAX_HEIGHT = 1.3;
/** Obstacles up to this height (1.5x player height) can be climbed onto. */
export const CLIMB_MAX_HEIGHT = PLAYER_HEIGHT * 1.5;
/** Climbs play this many times faster (durations are divided by it). */
const CLIMB_SPEED_MULT = 1.2;
/** How far ahead of the body surface an obstacle is detected. */
export const TRAVERSAL_REACH = 0.75;

export interface TraversalPlan {
  kind: TraversalKind;
  /** Total duration in seconds. */
  duration: number;
  /** Feet position when the move starts. */
  start: THREE.Vector3;
  /** Feet position when the move ends. */
  end: THREE.Vector3;
  /** Top of the obstacle being crossed (world Y). */
  obstacleTopY: number;
  /** World XZ of the point on the obstacle's near edge where a hand is planted. */
  gripX: number;
  gripZ: number;
  /** Unit horizontal direction of travel. */
  dirX: number;
  dirZ: number;
  /** The window passed through for `window` moves (its glass gets shattered), else null. */
  window: WindowDef | null;
}

export interface TraversalState extends TraversalPlan {
  /** Seconds since the move started. */
  elapsed: number;
  /** True once the window glass has been shattered by this move. */
  glassBroken: boolean;
}

export interface FeetPosition {
  x: number;
  y: number;
  z: number;
}

const MIN_OBSTACLE_HEIGHT = 0.45;
const THIN_MAX = 0.9;
/** Sideways offsets (metres) sampled across the body when measuring an obstacle. */
const BODY_SAMPLES = [-0.25, 0.25];
/** Shallowest top a player can mantle onto and stand on. */
const MANTLE_MIN_DEPTH = 0.6;
const PROBE_STEP = 0.02;
const MARCH_STEP = 0.05;
const MARCH_MAX = 3;

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
const smooth = (v: number): number => {
  const c = clamp01(v);
  return c * c * (3 - 2 * c);
};
const smoothRange = (a: number, b: number, v: number): number => smooth((v - a) / (b - a));

/** Highest blocking solid top at (x, z) for a body whose feet are at `feetY`. */
function solidTopAt(x: number, z: number, feetY: number): number {
  let top = Math.max(
    getGroundHeight(x, z, feetY + CLIMB_MAX_HEIGHT - 0.6),
    getRailTopAt(x, z, feetY),
  );
  const head = feetY + PLAYER_HEIGHT;
  for (const [wx, wz, w, d, y0 = 0, y1 = WALL_H + 4] of walls) {
    if (feetY >= y1 - 0.05 || head <= y0) continue;
    if (Math.abs(x - wx) < w / 2 && Math.abs(z - wz) < d / 2 && y1 > top) top = y1;
  }
  return top;
}

/** Window whose opening is in front of (x, z) and whose sill sits at `sillY` (any floor). */
/** Highest solid top across the body width at (x, z), so glancing contacts count. */
function bodyTopAt(x: number, z: number, feetY: number, dx: number, dz: number): number {
  let top = solidTopAt(x, z, feetY);
  for (const o of BODY_SAMPLES) top = Math.max(top, solidTopAt(x - dz * o, z + dx * o, feetY));
  return top;
}

function findWindow(
  x: number,
  z: number,
  dirX: number,
  dirZ: number,
  sillY: number,
): WindowDef | null {
  for (const def of getActiveMap().windows) {
    // Upper-floor windows share x/z with the ones below; match the sill height.
    if (Math.abs(def.y - def.height / 2 - sillY) >= 0.15) continue;
    const across = def.axis === 'x' ? dirZ : dirX;
    if (Math.abs(across) < 0.5) continue;
    const along = def.axis === 'x' ? x - def.x : z - def.z;
    const depth = def.axis === 'x' ? z - def.z : x - def.x;
    if (Math.abs(along) <= def.length / 2 + 0.05 && Math.abs(depth) <= 0.6) return def;
  }
  return null;
}

/**
 * Probe the world ahead of the player for a vaultable/climbable obstacle.
 * `feet` is the current feet position, `dirX/dirZ` the unit horizontal wish
 * direction and `radius` the player body radius. Returns null when nothing
 * traversable is ahead (open floor, or a wall taller than CLIMB_MAX_HEIGHT).
 */
export function detectTraversal(
  feet: FeetPosition,
  dirX: number,
  dirZ: number,
  radius: number,
): TraversalPlan | null {
  const len = Math.hypot(dirX, dirZ);
  if (len < 1e-6) return null;
  const dx = dirX / len;
  const dz = dirZ / len;

  // First distance at which the body touches something.
  let hit = -1;
  for (let s = PROBE_STEP; s <= radius + TRAVERSAL_REACH + 1e-9; s += PROBE_STEP) {
    if (collidesWithWall(feet.x + dx * s, feet.z + dz * s, radius, feet.y)) {
      hit = s;
      break;
    }
  }
  if (hit < 0) return null;

  // Point just inside the obstacle's near face.
  // Walls are radius-expanded by the collision test, slabs/props are not, so
  // scan from the contact point until the solid itself is found.
  let inside0 = hit + 0.03;
  let top = bodyTopAt(feet.x + dx * inside0, feet.z + dz * inside0, feet.y, dx, dz);
  while (top - feet.y < MIN_OBSTACLE_HEIGHT && inside0 < hit + radius + 0.12) {
    inside0 += 0.03;
    top = bodyTopAt(feet.x + dx * inside0, feet.z + dz * inside0, feet.y, dx, dz);
  }
  const qx = feet.x + dx * inside0;
  const qz = feet.z + dz * inside0;
  const h = top - feet.y;
  if (h < MIN_OBSTACLE_HEIGHT || h > CLIMB_MAX_HEIGHT) return null;

  // Obstacle depth along the travel direction.
  let thickness = MARCH_MAX;
  for (let m = MARCH_STEP; m <= MARCH_MAX; m += MARCH_STEP) {
    if (bodyTopAt(qx + dx * m, qz + dz * m, feet.y, dx, dz) < top - 0.25) {
      thickness = m;
      break;
    }
  }
  const free = (x: number, z: number, y: number): boolean => !collidesWithWall(x, z, radius, y);
  const farBeyond = thickness + radius + 0.15;
  const makePlan = (
    kind: TraversalKind,
    end: THREE.Vector3,
    duration: number,
    window: WindowDef | null,
  ): TraversalPlan => ({
    kind,
    duration,
    start: new THREE.Vector3(feet.x, feet.y, feet.z),
    end,
    obstacleTopY: top,
    gripX: qx,
    gripZ: qz,
    dirX: dx,
    dirZ: dz,
    window,
  });
  const farEnd = (): THREE.Vector3 | null => {
    const ex = qx + dx * farBeyond;
    const ez = qz + dz * farBeyond;
    const ground = getGroundHeight(ex, ez, feet.y);
    if (ground > top - 0.2) return null;
    // A big drop (upper-floor window, roof parapet) ends the move in the air at
    // the start height; gravity takes over from there.
    const ey = ground < feet.y - 0.5 ? feet.y : ground;
    if (!free(ex, ez, ey)) return null;
    return new THREE.Vector3(ex, ey, ez);
  };

  // Window opening: sill is the obstacle, lintel prevents walking through.
  const win = h <= VAULT_MAX_HEIGHT ? findWindow(qx, qz, dx, dz, top) : null;
  if (win) {
    const end = farEnd();
    return end ? makePlan('window', end, 0.8, win) : null;
  }

  // Thin obstacle: vault over it when there is head room and free ground beyond.
  if (h <= VAULT_MAX_HEIGHT && thickness <= THIN_MAX) {
    const end = farEnd();
    if (end) {
      let clear = true;
      for (let m = 0; m <= thickness && clear; m += 0.1) {
        clear = free(qx + dx * m, qz + dz * m, top + 0.05);
      }
      if (clear) return makePlan('vault', end, 0.55, null);
    }
  }

  const climbDuration =
    (0.9 + 0.4 * clamp01((h - MIN_OBSTACLE_HEIGHT) / (CLIMB_MAX_HEIGHT - MIN_OBSTACLE_HEIGHT))) /
    CLIMB_SPEED_MULT;

  // Mantle onto the top surface (crates, desks, ledges, thick wall tops).
  const inset = Math.min(Math.max(0.5, radius + 0.1), thickness / 2);
  if (thickness >= MANTLE_MIN_DEPTH) {
    const edge = inside0 - 0.03;
    const ex = feet.x + dx * (edge + inset);
    const ez = feet.z + dz * (edge + inset);
    if (Math.abs(getGroundHeight(ex, ez, top - 0.1) - top) <= 0.05 && free(ex, ez, top)) {
      return makePlan('climb', new THREE.Vector3(ex, top, ez), climbDuration, null);
    }
  }

  // Anything else up to CLIMB_MAX_HEIGHT that cannot be stood on: go over it to
  // the far side (vault when low, climb over when tall).
  if (thickness < MARCH_MAX) {
    const end = farEnd();
    if (end) {
      let clear = true;
      for (let m = 0; m <= thickness && clear; m += 0.1) {
        clear = free(qx + dx * m, qz + dz * m, top + 0.05);
      }
      if (clear) {
        const extra = 0.25 * Math.max(0, thickness - THIN_MAX);
        return h <= VAULT_MAX_HEIGHT
          ? makePlan('vault', end, 0.55 + extra, null)
          : makePlan('climb', end, climbDuration + (0.2 + extra) / CLIMB_SPEED_MULT, null);
      }
    }
  }
  return null;
}

export function startTraversal(plan: TraversalPlan): TraversalState {
  return {
    ...plan,
    start: plan.start.clone(),
    end: plan.end.clone(),
    elapsed: 0,
    glassBroken: false,
  };
}

/** Normalised progress 0..1. */
export function traversalProgress(state: Pick<TraversalState, 'elapsed' | 'duration'>): number {
  if (state.duration <= 0) return 1;
  return Math.min(1, Math.max(0, state.elapsed / state.duration));
}

/** Eye height above the feet at progress `t` (body tucks while crossing). */
export function traversalEyeHeight(kind: TraversalKind, t: number): number {
  const p = clamp01(t);
  // Vault is a tuck over the top like the window move, just quicker and less deep.
  if (kind === 'vault') {
    return 1.6 - 0.6 * smoothRange(0, 0.25, p) * (1 - smoothRange(0.7, 1, p));
  }
  if (kind === 'window') {
    return 1.6 - 0.8 * smoothRange(0, 0.25, p) * (1 - smoothRange(0.75, 1, p));
  }
  return 1.6 - 0.4 * smoothRange(0, 0.2, p) * (1 - smoothRange(0.65, 1, p));
}
