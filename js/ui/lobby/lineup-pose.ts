// Pure pose math for the lineup avatars (no rig / weapon imports, so it is unit-testable).
import { LEG } from '../../models/characters/enemy.ts';

export interface LegAngles {
  hip: number;
  knee: number;
  foot: number;
}

const clamp1 = (v: number): number => Math.max(-1, Math.min(1, v));

/** Planar two-bone leg IK (same convention as the enemy walk). */
export function solveLeg(zt: number, yt: number, hipY: number): LegAngles {
  const L1 = LEG.thigh;
  const L2 = LEG.shin;
  const maxD = L1 + L2 - 1e-6;
  let dz = zt;
  let dy = yt - hipY;
  let d = Math.hypot(dz, dy);
  if (d > maxD) {
    const k = maxD / d;
    dz *= k;
    dy *= k;
    d = maxD;
  }
  const phiT = Math.atan2(dz, -dy);
  const alpha = Math.acos(clamp1((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d)));
  const beta = Math.acos(clamp1((L2 * L2 + d * d - L1 * L1) / (2 * L2 * d)));
  return { hip: -(phiT + alpha), knee: alpha + beta, foot: phiT - beta };
}

/** Shortest signed angle from a to b. */
export function angleDelta(a: number, b: number): number {
  return Math.atan2(Math.sin(b - a), Math.cos(b - a));
}
