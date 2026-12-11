import * as THREE from 'three';
import type { TraversalPlan } from './traversal.ts';

// Pure path math for traversal moves. Kept free of world/map imports so the
// animation code can use it without pulling in the renderer.

/** Distance from the feet to the wall face while hanging during a climb. */
const CLING_GAP = 0.4;

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
const smooth = (v: number): number => {
  const c = clamp01(v);
  return c * c * (3 - 2 * c);
};
const smoothRange = (a: number, b: number, v: number): number => smooth((v - a) / (b - a));

/** Feet position along the move at progress `t` (0..1). Never intersects the obstacle. */
export function sampleTraversalFeet(
  plan: TraversalPlan,
  t: number,
  out: THREE.Vector3,
): THREE.Vector3 {
  const p = clamp01(t);
  const sy = plan.start.y;
  const ey = plan.end.y;
  let u: number;
  let y: number;
  // Climbs first shuffle in to hang against the wall face instead of dangling a
  // body-length away from it.
  let cling = 0;
  if (plan.kind === 'climb') {
    const reach = (plan.gripX - plan.start.x) * plan.dirX + (plan.gripZ - plan.start.z) * plan.dirZ;
    cling = Math.max(0, reach - CLING_GAP) * smooth(p / 0.25);
  }
  if (plan.kind === 'climb' && ey < plan.obstacleTopY - 0.3) {
    // Climb over a wall: pull up, cross the top, drop to the far ground.
    const peak = Math.max(plan.obstacleTopY + 0.1, sy);
    const high = sy + (peak - sy) * smooth(p / 0.55);
    y = high + (ey - high) * smoothRange(0.8, 1, p);
    u = smoothRange(0.5, 0.85, p);
  } else if (plan.kind === 'climb') {
    // Pull up until the waist is level with the ledge, then lean over it and rise
    // onto the top as the body moves forward (a mantle, not a hover above the edge).
    const mid = Math.max(sy, Math.min(ey, plan.obstacleTopY - 0.75));
    const pulled = sy + (mid - sy) * smooth(p / 0.5);
    y = pulled + (ey - mid) * smoothRange(0.42, 0.88, p);
    u = smoothRange(0.5, 1, p);
  } else {
    // Rise above the obstacle, slide across, then settle onto the far ground.
    const clearance = plan.kind === 'window' ? 0.08 : 0.15;
    const peak = Math.max(plan.obstacleTopY + clearance, ey);
    const rise = 1 - (1 - clamp01(p / 0.3)) ** 2;
    const high = sy + (peak - sy) * rise;
    y = high + (ey - high) * smoothRange(0.7, 1, p);
    u = smoothRange(0.2, 0.9, p);
  }
  const fx = plan.end.x - plan.start.x;
  const fz = plan.end.z - plan.start.z;
  const total = Math.hypot(fx, fz);
  // Blend the cling offset into the straight-line path; it is fully absorbed by u = 1.
  const along = total > 1e-6 ? Math.min(cling, total) * (1 - u) : 0;
  out.x = plan.start.x + fx * u + plan.dirX * along;
  out.z = plan.start.z + fz * u + plan.dirZ * along;
  out.y = p >= 1 ? ey : p <= 0 ? sy : y;
  return out;
}

export interface LedgeTarget {
  /** Height of the ledge top above the feet. */
  up: number;
  /** Distance of the grip point ahead of the feet along the travel direction. */
  fwd: number;
}

const ledgeFeet = new THREE.Vector3();

/** Where the ledge being climbed sits relative to the feet at progress `t`. */
export function ledgeRelativeToFeet(plan: TraversalPlan, t: number, out: LedgeTarget): LedgeTarget {
  sampleTraversalFeet(plan, t, ledgeFeet);
  out.up = plan.obstacleTopY - ledgeFeet.y;
  out.fwd = (plan.gripX - ledgeFeet.x) * plan.dirX + (plan.gripZ - ledgeFeet.z) * plan.dirZ;
  return out;
}
