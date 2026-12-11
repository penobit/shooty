import type { RailDef, Wall } from './types.ts';

export function border(size = 48): Wall[] {
  const half = size / 2;
  return [
    [0, -half + 0.5, size, 1],
    [0, half - 0.5, size, 1],
    [-half + 0.5, 0, 1, size],
    [half - 0.5, 0, 1, size],
  ];
}

// Low street furniture / cover that can be shot over but not walked through.
export function lowWall(x: number, z: number, w: number, d: number, top = 2.4): Wall {
  return [x, z, w, d, 0, top];
}

// A guardrail between two points; `y1`/`y2` are the walking-surface heights at each
// end, so rails can follow a staircase. Rendered as posts, balusters and a handrail.
export function rail(x1: number, z1: number, x2: number, z2: number, y1 = 0, y2 = y1): RailDef {
  return { x1, z1, x2, z2, y1, y2 };
}

// Rails around the open sides of a stair-hole, leaving the walk-in (top) edge open.
export function pitRails(
  r: { minX: number; maxX: number; minZ: number; maxZ: number },
  axis: 'x' | 'z',
  entryAtMax: boolean,
  y = 0,
): RailDef[] {
  if (axis === 'z') {
    const end = entryAtMax ? r.minZ : r.maxZ;
    return [
      rail(r.minX, r.minZ, r.minX, r.maxZ, y),
      rail(r.maxX, r.minZ, r.maxX, r.maxZ, y),
      rail(r.minX, end, r.maxX, end, y),
    ];
  }
  const end = entryAtMax ? r.minX : r.maxX;
  return [
    rail(r.minX, r.minZ, r.maxX, r.minZ, y),
    rail(r.minX, r.maxZ, r.maxX, r.maxZ, y),
    rail(end, r.minZ, end, r.maxZ, y),
  ];
}
