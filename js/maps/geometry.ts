import type { Wall } from './types.ts';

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
