import { expect, it } from 'vitest';
import { DOWNTOWN, makeBuilding } from './downtown.ts';

interface Rect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

const BUILDING_FOOTPRINTS: Rect[] = [
  { minX: -36, maxX: -22, minZ: -30, maxZ: -16 },
  { minX: 14, maxX: 34, minZ: -32, maxZ: -12 },
  { minX: -18, maxX: 10, minZ: 16, maxZ: 34 },
  { minX: 20, maxX: 32, minZ: 14, maxZ: 26 },
  { minX: -16, maxX: -2, minZ: -11, maxZ: 5 },
];

const overlaps = (a: Rect, b: Rect): boolean =>
  a.minX < b.maxX && a.maxX > b.minX && a.minZ < b.maxZ && a.maxZ > b.minZ;

it('defines a multi-level city layout with stairs, windows, and pits', () => {
  expect(DOWNTOWN.id).toBe('downtown');
  expect(DOWNTOWN.style).toBe('city');
  expect(DOWNTOWN.slabs.length).toBeGreaterThan(0);
  expect(DOWNTOWN.ramps.length).toBeGreaterThan(0);
  expect(DOWNTOWN.windows.length).toBeGreaterThan(0);
  expect(DOWNTOWN.pits.length).toBeGreaterThan(0);
});

it('lays roads and sidewalks only on the open ground', () => {
  const roads = DOWNTOWN.roads ?? [];
  const sidewalks = DOWNTOWN.sidewalks ?? [];
  expect(roads.length).toBeGreaterThan(0);
  expect(sidewalks.length).toBeGreaterThan(0);

  const half = DOWNTOWN.size / 2;
  for (const rect of [...roads, ...sidewalks]) {
    expect(rect.minX).toBeGreaterThanOrEqual(-half);
    expect(rect.maxX).toBeLessThanOrEqual(half);
    expect(rect.minZ).toBeGreaterThanOrEqual(-half);
    expect(rect.maxZ).toBeLessThanOrEqual(half);
    for (const footprint of BUILDING_FOOTPRINTS)
      expect(overlaps(rect, footprint), `overlaps building at ${rect.minX},${rect.minZ}`).toBe(
        false,
      );
    for (const pit of DOWNTOWN.pits)
      expect(overlaps(rect, pit), `overlaps pit at ${rect.minX},${rect.minZ}`).toBe(false);
  }
  for (let i = 0; i < roads.length; i++)
    for (let j = i + 1; j < roads.length; j++)
      expect(overlaps(roads[i]!, roads[j]!), `roads ${i} and ${j} overlap`).toBe(false);
});

it('furnishes the buildings and the sidewalks', () => {
  const props = DOWNTOWN.props;
  const desks = props.filter((p) => p.kind === 'desk');
  const chairs = props.filter((p) => p.kind === 'chair');
  const bins = props.filter((p) => p.kind === 'trashcan');
  expect(desks.length).toBeGreaterThan(0);
  expect(chairs.length).toBeGreaterThan(0);
  expect(bins.length).toBeGreaterThan(0);

  for (const item of [...desks, ...chairs]) {
    const rect: Rect = {
      minX: item.x - 1,
      maxX: item.x + 1,
      minZ: item.z - 0.5,
      maxZ: item.z + 0.5,
    };
    const inside = BUILDING_FOOTPRINTS.some(
      (f) => rect.minX > f.minX && rect.maxX < f.maxX && rect.minZ > f.minZ && rect.maxZ < f.maxZ,
    );
    expect(inside, `furniture at ${item.x},${item.z} is outside a building`).toBe(true);
  }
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

it('puts guardrails around basement holes and unwalled stairs', () => {
  const rails = DOWNTOWN.rails ?? [];
  const hole = DOWNTOWN.pits[0]!;
  const onHoleEdge = rails.filter(
    (r) =>
      r.y1 === 0 &&
      r.x1 >= hole.minX &&
      r.x2 <= hole.maxX &&
      r.z1 >= hole.minZ &&
      r.z2 <= hole.maxZ,
  );
  // three closed sides; the walk-in side stays open
  expect(onHoleEdge).toHaveLength(3);
  // exterior staircases are railed on both sides and rise with the steps
  expect(rails.filter((r) => r.y1 === 0 && r.y2 === 3.2)).toHaveLength(4);
});
