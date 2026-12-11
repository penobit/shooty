import type { TraversalKind } from './traversal.ts';

// First-person camera motion during vault / climb / window traversal.

export interface TraversalViewOffset {
  /** Extra camera Y offset in metres, added on top of the eye position. */
  y: number;
  /** Extra pitch in radians (negative looks down), added to the view pitch. */
  pitch: number;
  /** Camera roll in radians. */
  roll: number;
}

function smooth(e0: number, e1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

/** 0 at both ends, 1 across the plateau between `a..b` (eased in over a0..a, out over b..b1). */
function bump(a0: number, a: number, b: number, b1: number, t: number): number {
  return smooth(a0, a, t) * (1 - smooth(b, b1, t));
}

/** Camera offset for `kind` at progress `t` (0..1). Zero at t=0 and t=1. */
export function traversalCameraOffset(kind: TraversalKind, t: number): TraversalViewOffset {
  const p = Math.min(1, Math.max(0, t));
  if (p <= 0 || p >= 1) return { y: 0, pitch: 0, roll: 0 };
  const sine = Math.sin(Math.PI * p);
  switch (kind) {
    case 'vault':
      return {
        y: -0.08 * bump(0, 0.25, 0.55, 1, p),
        pitch: -0.2 * bump(0, 0.25, 0.55, 1, p),
        roll: 0.02 * Math.sin(2 * Math.PI * p) * sine,
      };
    case 'window':
      return {
        y: -0.1 * bump(0, 0.3, 0.65, 1, p),
        pitch: -0.25 * bump(0, 0.3, 0.65, 1, p),
        roll: 0.05 * Math.sin(2 * Math.PI * p) * sine,
      };
    case 'climb': {
      const reach = bump(0, 0.2, 0.3, 0.5, p);
      const push = bump(0.45, 0.65, 0.8, 0.95, p);
      const stand = bump(0.8, 0.9, 0.92, 1, p);
      return {
        y: -0.04 * push + 0.03 * stand,
        pitch: 0.15 * reach - 0.35 * push,
        roll: 0.05 * bump(0.25, 0.4, 0.5, 0.65, p),
      };
    }
  }
}
