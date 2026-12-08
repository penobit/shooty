import { expect, it } from 'vitest';
import { DOWNTOWN, makeBuilding } from './downtown.ts';

it('defines a multi-level city layout with stairs, windows, and pits', () => {
  expect(DOWNTOWN.id).toBe('downtown');
  expect(DOWNTOWN.style).toBe('city');
  expect(DOWNTOWN.slabs.length).toBeGreaterThan(0);
  expect(DOWNTOWN.ramps.length).toBeGreaterThan(0);
  expect(DOWNTOWN.windows.length).toBeGreaterThan(0);
  expect(DOWNTOWN.pits.length).toBeGreaterThan(0);
});

it('builds a simple facade without stairs or windows', () => {
  const building = makeBuilding({
    x0: 0,
    x1: 10,
    z0: 0,
    z1: 10,
    storeys: 1,
    floorHeight: 3,
    thickness: 0.5,
    doors: [],
    windows: false,
  });
  expect(building.ramps).toHaveLength(0);
  expect(building.windows).toHaveLength(0);
  expect(building.slabs.some((slab) => !slab.openings)).toBe(true);
  expect(building.walls.length).toBeGreaterThan(0);
});

it('handles overlapping and full-width doors without producing negative wall segments', () => {
  const building = makeBuilding({
    x0: 0,
    x1: 10,
    z0: 0,
    z1: 10,
    storeys: 1,
    floorHeight: 3,
    thickness: 0.5,
    windows: true,
    doors: [
      { side: 'north', center: 4, width: 6 },
      { side: 'north', center: 5, width: 6 },
      { side: 'south', center: 5, width: 10 },
    ],
  });
  expect(building.walls.every((wall) => wall[2] > 0 && wall[3] > 0)).toBe(true);
  expect(building.windows.length).toBeGreaterThan(0);
});

it('supports a one-storey stairwell without a second landing', () => {
  const building = makeBuilding({
    x0: 0,
    x1: 14,
    z0: 0,
    z1: 14,
    storeys: 1,
    floorHeight: 3.2,
    thickness: 0.6,
    doors: [],
    windows: false,
    stairwell: { minZ: 2, maxZ: 7, firstSide: 'east' },
  });
  expect(building.ramps).toHaveLength(1);
  expect(building.slabs.some((slab) => slab.openings?.length === 1)).toBe(true);
});

it('omits zero-width walls in a degenerate footprint', () => {
  const building = makeBuilding({
    x0: 0,
    x1: 0,
    z0: 0,
    z1: 0,
    storeys: 1,
    floorHeight: 3,
    thickness: 0.5,
    doors: [],
    windows: false,
  });
  expect(building.walls).toHaveLength(0);
});
