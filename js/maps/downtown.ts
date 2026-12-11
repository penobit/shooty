import { border, lowWall, pitRails, rail } from './geometry.ts';
import type {
  MapDefinition,
  Wall,
  SlabDef,
  SlabOpening,
  RampDef,
  PitDef,
  WindowDef,
  RailDef,
  PropDef,
  GroundRect,
} from './types.ts';

// ---------- parametric buildings (walls, windows, floors, roofs, basements) ----------

type Side = 'north' | 'south' | 'east' | 'west';

interface DoorSpec {
  side: Side;
  center: number; // local coordinate along the facade, measured from x0 / z0
  width: number;
  floor?: number; // 0 = ground floor (default)
}

interface BuildingSpec {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  storeys: number;
  floorHeight: number;
  thickness: number;
  doors: DoorSpec[];
  windows: boolean;
  windowWidth?: number;
  windowGap?: number;
  basement?: { depth: number; stair: RampDef };
  stairwell?: StairwellSpec;
}

interface StairwellSpec {
  minZ: number;
  maxZ: number;
  firstSide: 'east' | 'west';
}

interface BuildingParts {
  walls: Wall[];
  slabs: SlabDef[];
  ramps: RampDef[];
  pits: PitDef[];
  windows: WindowDef[];
  rails: RailDef[];
}

interface Opening {
  start: number;
  end: number;
}

function segmentsBetween(a: number, b: number, openings: Opening[]): [number, number][] {
  const sorted = openings
    .map((o) => ({ start: Math.max(a, o.start), end: Math.min(b, o.end) }))
    .filter((o) => o.end > o.start)
    .sort((x, y) => x.start - y.start);
  const out: [number, number][] = [];
  let cursor = a;
  for (const o of sorted) {
    if (o.start > cursor) out.push([cursor, o.start]);
    cursor = Math.max(cursor, o.end);
  }
  if (cursor < b) out.push([cursor, b]);
  return out;
}

function windowRanges(len: number, w = 1.8, gap = 6): Opening[] {
  const count = Math.max(1, Math.round((len - 2) / (w + gap)));
  const total = count * w + (count - 1) * gap;
  const start = (len - total) / 2;
  return Array.from({ length: count }, (_, i) => {
    const a = start + i * (w + gap);
    return { start: a, end: a + w };
  });
}

export function makeBuilding(spec: BuildingSpec): BuildingParts {
  const { x0, x1, z0, z1, storeys, floorHeight: H, thickness: t, doors, windows } = spec;
  const parts: BuildingParts = {
    walls: [],
    slabs: [],
    ramps: [],
    pits: [],
    windows: [],
    rails: [],
  };
  const cx = (x0 + x1) / 2;
  const cz = (z0 + z1) / 2;
  const spanX = x1 - x0;
  const spanZ = z1 - z0;
  const roofY = storeys * H;
  const floorSlabThickness = 0.2;
  const stairwell = spec.stairwell;
  const sides: Side[] = ['north', 'south', 'east', 'west'];

  const sideSpan = (side: Side): [number, number] =>
    side === 'north' || side === 'south' ? [x0, x1] : [z0, z1];

  const wallAlong = (side: Side, a: number, b: number, y0: number, y1: number): Wall | null => {
    const len = b - a;
    if (len <= 0.001 || y1 <= y0) return null;
    const c = (a + b) / 2;
    if (side === 'north' || side === 'south') {
      return [c, side === 'north' ? z0 : z1, len, t, y0, y1];
    }
    return [side === 'west' ? x0 : x1, c, t, len, y0, y1];
  };

  const pushWall = (side: Side, a: number, b: number, y0: number, y1: number): void => {
    const w = wallAlong(side, a, b, y0, y1);
    if (w) parts.walls.push(w);
  };

  // Each floor's stairs sit against a different building wall. The west and
  // east flights are separated by the room, rather than sharing a stairwell.
  const stairWidth = 2.4;
  const westLane: SlabOpening | undefined = stairwell
    ? {
        minX: x0 + t / 2,
        maxX: x0 + t / 2 + stairWidth,
        minZ: stairwell.minZ,
        maxZ: stairwell.maxZ,
      }
    : undefined;
  const eastLane: SlabOpening | undefined = stairwell
    ? {
        minX: x1 - t / 2 - stairWidth,
        maxX: x1 - t / 2,
        minZ: stairwell.minZ,
        maxZ: stairwell.maxZ,
      }
    : undefined;
  const firstLane = stairwell?.firstSide === 'west' ? westLane : eastLane;
  const secondLane = stairwell?.firstSide === 'west' ? eastLane : westLane;
  // The third flight runs along the north wall, perpendicular to both.
  const northLane: SlabOpening | undefined =
    storeys > 2
      ? {
          minX: x1 - t / 2 - 8.6,
          maxX: x1 - t / 2 - 1.6,
          minZ: z0 + t / 2,
          maxZ: z0 + t / 2 + 2.2,
        }
      : undefined;

  // Intermediate floors and the roof are solid slabs that double as ceilings.
  for (let f = 1; f <= storeys; f++) {
    const top = f * H;
    const openings: SlabOpening[] = stairwell
      ? f === 1
        ? [firstLane!, ...(storeys > 1 ? [secondLane!] : [])]
        : [...(f === 2 && secondLane ? [secondLane] : []), ...(northLane ? [northLane] : [])]
      : [];
    parts.slabs.push({
      x: cx,
      z: cz,
      width: spanX + t,
      depth: spanZ + t,
      base: top - floorSlabThickness,
      top,
      ...(openings.length ? { openings } : {}),
    });
  }

  // Guardrails on the upper floor around each stair opening: the inner edge and
  // the low end. The walk-on (top) end stays open.
  if (stairwell) {
    const openingRails = (
      lane: SlabOpening,
      y: number,
      axis: 'x' | 'z',
      reverse: boolean,
    ): void => {
      if (axis === 'z') {
        const innerX = lane.minX <= x0 + t ? lane.maxX : lane.minX;
        const lowZ = reverse ? lane.maxZ : lane.minZ;
        parts.rails.push(rail(innerX, lane.minZ, innerX, lane.maxZ, y));
        parts.rails.push(rail(lane.minX, lowZ, lane.maxX, lowZ, y));
      } else {
        const lowX = reverse ? lane.maxX : lane.minX;
        parts.rails.push(rail(lane.minX, lane.maxZ, lane.maxX, lane.maxZ, y));
        parts.rails.push(rail(lowX, lane.minZ, lowX, lane.maxZ, y));
      }
    };
    for (let f = 0; f < storeys; f++) {
      const y = (f + 1) * H;
      if (f === 2 && northLane) openingRails(northLane, y, 'x', true);
      else openingRails(f === 0 ? firstLane! : secondLane!, y, 'z', f % 2 === 1);
    }
  }

  // The floor between the flights stays solid and walkable.
  if (stairwell) {
    for (let f = 0; f < storeys; f++) {
      if (f === 2 && northLane) {
        parts.ramps.push({
          ...northLane,
          axis: 'x',
          yMin: f * H,
          yMax: (f + 1) * H,
          reverse: true,
          steps: true,
        });
        continue;
      }
      const lane = f === 0 ? firstLane! : secondLane!;
      parts.ramps.push({
        minX: lane.minX,
        maxX: lane.maxX,
        minZ: stairwell.minZ,
        maxZ: stairwell.maxZ,
        axis: 'z',
        yMin: f * H,
        yMax: (f + 1) * H,
        reverse: f % 2 === 1,
        steps: true,
      });
    }

    // Walls touch the stair sides through the final step and stop at the
    // underside of the floor above, keeping their caps out of the floor.
    const wallThickness = 0.15;
    const hallwayMidZ = (stairwell.minZ + stairwell.maxZ) / 2;
    const hallwayLength = stairwell.maxZ - stairwell.minZ;
    const firstInnerEdge = stairwell.firstSide === 'west' ? firstLane!.maxX : firstLane!.minX;
    parts.walls.push([
      firstInnerEdge,
      hallwayMidZ,
      wallThickness,
      hallwayLength,
      0,
      H - floorSlabThickness,
    ]);
    if (storeys > 1) {
      const secondInnerEdge = stairwell.firstSide === 'west' ? secondLane!.minX : secondLane!.maxX;
      parts.walls.push([
        secondInnerEdge,
        hallwayMidZ,
        wallThickness,
        hallwayLength,
        H,
        2 * H - floorSlabThickness,
      ]);
    }
    if (northLane) {
      parts.walls.push([
        (northLane.minX + northLane.maxX) / 2,
        northLane.maxZ,
        northLane.maxX - northLane.minX,
        wallThickness,
        2 * H,
        3 * H - floorSlabThickness,
      ]);
    }

    // Landings bridge flights on opposite walls at each upper floor.
    for (let f = 1; f <= storeys; f++) {
      if (f === 3 && northLane) {
        parts.slabs.push({
          x: northLane.minX - 0.5,
          z: (northLane.minZ + northLane.maxZ) / 2,
          width: 1.8,
          depth: northLane.maxZ - northLane.minZ,
          base: f * H - floorSlabThickness,
          top: f * H,
        });
        continue;
      }
      const atMaxZ = f % 2 === 1;
      const landingDepth = 1.8;
      const landingZ = atMaxZ ? stairwell.maxZ + 0.5 : stairwell.minZ - 0.5;
      parts.slabs.push({
        x: cx,
        z: landingZ,
        width: spanX - t,
        depth: landingDepth,
        base: f * H - floorSlabThickness,
        top: f * H,
      });
    }
  }

  // Facades: solid lintel, sill and window-band strips with real openings.
  for (let f = 0; f < storeys; f++) {
    const base = f * H;
    const sillTop = base + 0.9;
    const winTop = base + 2.1;
    const lintelTop = base + H;

    for (const side of sides) {
      const [a, b] = sideSpan(side);
      const len = b - a;
      const floorDoors = doors
        .filter((d) => (d.floor ?? 0) === f && d.side === side)
        .map((d) => ({
          start: a + d.center - d.width / 2,
          end: a + d.center + d.width / 2,
        }));

      // Door openings cut the sill and window band; the lintel above stays.
      for (const [s, e] of segmentsBetween(a, b, floorDoors)) {
        pushWall(side, s, e, base, sillTop);
      }

      let winOpenings: Opening[] = [];
      if (windows) {
        winOpenings = windowRanges(len, spec.windowWidth, spec.windowGap)
          .map((w) => ({ start: a + w.start, end: a + w.end }))
          .filter((w) => !floorDoors.some((d) => w.start < d.end && w.end > d.start));
        for (const w of winOpenings) {
          parts.windows.push({
            x:
              side === 'north' || side === 'south'
                ? (w.start + w.end) / 2
                : side === 'west'
                  ? x0
                  : x1,
            z:
              side === 'north' || side === 'south'
                ? side === 'north'
                  ? z0
                  : z1
                : (w.start + w.end) / 2,
            length: w.end - w.start,
            height: winTop - sillTop,
            y: (sillTop + winTop) / 2,
            axis: side === 'north' || side === 'south' ? 'x' : 'z',
          });
        }
      }

      const bandOpenings = [...floorDoors, ...winOpenings];
      for (const [s, e] of segmentsBetween(a, b, bandOpenings)) {
        pushWall(side, s, e, sillTop, winTop);
      }
      pushWall(side, a, b, winTop, lintelTop);
    }
  }

  // Low roof parapets provide standing and crouched cover without hiding a
  // standing player's view over the skyline.
  const parapetHeight = 1.15;
  pushWall('north', x0, x1, roofY, roofY + parapetHeight);
  pushWall('south', x0, x1, roofY, roofY + parapetHeight);
  pushWall('east', z0, z1, roofY, roofY + parapetHeight);
  pushWall('west', z0, z1, roofY, roofY + parapetHeight);
  const capBase = roofY + parapetHeight - 0.1;
  parts.slabs.push(
    { x: cx, z: z0, width: spanX, depth: t, base: capBase, top: roofY + parapetHeight },
    { x: cx, z: z1, width: spanX, depth: t, base: capBase, top: roofY + parapetHeight },
    { x: x0, z: cz, width: t, depth: spanZ, base: capBase, top: roofY + parapetHeight },
    { x: x1, z: cz, width: t, depth: spanZ, base: capBase, top: roofY + parapetHeight },
  );

  // Basement: sealed room under the footprint, reached by a stair through a hole.
  if (spec.basement) {
    const d = spec.basement.depth;
    parts.slabs.push({
      x: cx,
      z: cz,
      width: spanX + t,
      depth: spanZ + t,
      base: -d - 0.6,
      top: -d,
    });
    for (const side of sides) {
      const [a, b] = sideSpan(side);
      pushWall(side, a, b, -d - 0.3, 0);
    }
    const st = spec.basement.stair;
    parts.ramps.push({ ...st, steps: true });
    // Guardrails keep people from walking into the hole; the stair's top end stays open.
    parts.rails.push(...pitRails(st, st.axis, !st.reverse));
    parts.pits.push({ minX: st.minX, maxX: st.maxX, minZ: st.minZ, maxZ: st.maxZ, floorY: -d });
  }

  return parts;
}

// A large city block with four different buildings and street cover between them.
const BUILDING_A = makeBuilding({
  x0: -36,
  x1: -22,
  z0: -30,
  z1: -16,
  storeys: 2,
  floorHeight: 3.2,
  thickness: 0.6,
  doors: [
    { side: 'south', center: 7, width: 3 },
    { side: 'east', center: 7, width: 3 },
    { side: 'north', center: 5, width: 5, floor: 1 }, // exterior stairs to floor 1
  ],
  windows: true,
  stairwell: { minZ: -25, maxZ: -18, firstSide: 'west' },
  basement: {
    depth: 3,
    stair: { minX: -33, maxX: -29, minZ: -27, maxZ: -21, axis: 'z', yMin: -3, yMax: 0 },
  },
});

const BUILDING_B = makeBuilding({
  x0: 14,
  x1: 34,
  z0: -32,
  z1: -12,
  storeys: 3,
  floorHeight: 3.2,
  thickness: 0.6,
  doors: [
    { side: 'north', center: 10, width: 4 },
    { side: 'south', center: 10, width: 3 },
    { side: 'west', center: 10, width: 5, floor: 1 }, // exterior stairs to floor 1
  ],
  windows: true,
  stairwell: { minZ: -27, maxZ: -20, firstSide: 'west' },
  basement: {
    depth: 3,
    stair: { minX: 18, maxX: 22, minZ: -26, maxZ: -20, axis: 'z', yMin: -3, yMax: 0 },
  },
});

// A wide single-storey warehouse with roll-up doors and no windows.
const BUILDING_C = makeBuilding({
  x0: -18,
  x1: 10,
  z0: 16,
  z1: 34,
  storeys: 1,
  floorHeight: 3.6,
  thickness: 0.6,
  doors: [
    { side: 'south', center: 14, width: 6 },
    { side: 'north', center: 14, width: 6 },
  ],
  windows: false,
  stairwell: { minZ: 22, maxZ: 29, firstSide: 'west' },
});

// A small suburban house.
const BUILDING_D = makeBuilding({
  x0: 20,
  x1: 32,
  z0: 14,
  z1: 26,
  storeys: 1,
  floorHeight: 3.2,
  thickness: 0.6,
  doors: [
    { side: 'south', center: 6, width: 2.5 },
    { side: 'north', center: 6, width: 2.5 },
  ],
  windows: true,
  stairwell: { minZ: 16, maxZ: 23, firstSide: 'east' },
});

// Three-storey office building on the central avenue.
const BUILDING_E = makeBuilding({
  x0: -16,
  x1: -2,
  z0: -11,
  z1: 5,
  storeys: 3,
  floorHeight: 3.2,
  thickness: 0.6,
  doors: [
    { side: 'south', center: 7, width: 3.2 },
    { side: 'west', center: 8, width: 3 },
  ],
  windows: true,
  stairwell: { minZ: -7, maxZ: 0, firstSide: 'east' },
});

const BUILDINGS = [BUILDING_A, BUILDING_B, BUILDING_C, BUILDING_D, BUILDING_E];

const DOWNTOWN_WALLS: Wall[] = [
  ...border(80),
  ...BUILDINGS.flatMap((b) => b.walls),
  // street cover / planters
  lowWall(2, -12, 4, 1),
  lowWall(6, 4, 4, 1),
  lowWall(-6, 10, 1, 4),
  lowWall(8, 8, 1, 4),
  lowWall(-19, 0, 1, 5),
  lowWall(10, -2, 1, 5),
  lowWall(-6, -20, 5, 1),
  lowWall(2, -24, 5, 1),
];

const DOWNTOWN_SLABS: SlabDef[] = [
  ...BUILDINGS.flatMap((b) => b.slabs),
  // landing platforms at the top of the exterior staircases
  { x: -31, z: -30.8, width: 5, depth: 1, base: 3.0, top: 3.2 },
  { x: 13.7, z: -22, width: 1.2, depth: 5, base: 3.0, top: 3.2 },
];
const DOWNTOWN_RAMPS: RampDef[] = [
  ...BUILDINGS.flatMap((b) => b.ramps),
  // exterior staircases end at the landing platforms
  { minX: -33.5, maxX: -28.5, minZ: -37, maxZ: -31.3, axis: 'z', yMin: 0, yMax: 3.2, steps: true },
  { minX: 7, maxX: 13.1, minZ: -24.5, maxZ: -19.5, axis: 'x', yMin: 0, yMax: 3.2, steps: true },
];
const DOWNTOWN_PITS: PitDef[] = BUILDINGS.flatMap((b) => b.pits);
// Guardrails along both sides of the exterior staircases and their landings.
const DOWNTOWN_RAILS: RailDef[] = [
  ...BUILDINGS.flatMap((b) => b.rails),
  ...[-33.5, -28.5].flatMap((x) => [rail(x, -37, x, -31.3, 0, 3.2), rail(x, -31.3, x, -30.3, 3.2)]),
  ...[-24.5, -19.5].flatMap((z) => [rail(7, z, 13.1, z, 0, 3.2), rail(13.1, z, 14, z, 3.2)]),
];
const DOWNTOWN_WINDOWS: WindowDef[] = BUILDINGS.flatMap((b) => b.windows);

// Asphalt and pavement overlays for the open ground between the buildings.
// Rectangles are kept apart from the building footprints and basement pits.
const DOWNTOWN_ROADS: GroundRect[] = [
  // central avenue, from the north street down to the main cross street
  { minX: 0, maxX: 6, minZ: -38, maxZ: 6 },
  // avenue continues south between the warehouse and the house
  { minX: 11, maxX: 19, minZ: 14, maxZ: 38 },
  // main east-west street across the block
  { minX: -38, maxX: 38, minZ: 6, maxZ: 14 },
  // north street, split by the central avenue
  { minX: -24, maxX: 0, minZ: -38, maxZ: -33 },
  { minX: 6, maxX: 34, minZ: -38, maxZ: -33 },
  // west alley between the corner block and the office
  { minX: -21, maxX: -17, minZ: -30, maxZ: 6 },
  // east alley past the tower
  { minX: 34, maxX: 38, minZ: -38, maxZ: 6 },
];

const DOWNTOWN_SIDEWALKS: GroundRect[] = [
  // central avenue
  { minX: -1, maxX: 0, minZ: -33, maxZ: 5 },
  { minX: 6, maxX: 7, minZ: -33, maxZ: 5 },
  { minX: 10, maxX: 11, minZ: 15, maxZ: 38 },
  { minX: 19, maxX: 20, minZ: 15, maxZ: 38 },
  // main street, north side
  { minX: -38, maxX: -21, minZ: 5, maxZ: 6 },
  { minX: -17, maxX: -1, minZ: 5, maxZ: 6 },
  { minX: 7, maxX: 38, minZ: 5, maxZ: 6 },
  // main street, south side (the house sits flush against the pavement)
  { minX: -38, maxX: 10, minZ: 14, maxZ: 15 },
  { minX: 32, maxX: 38, minZ: 14, maxZ: 15 },
  // north street, south side
  { minX: -24, maxX: -1, minZ: -33, maxZ: -32 },
  { minX: 7, maxX: 33, minZ: -33, maxZ: -32 },
  // east alley (the tower sits flush against the road's west edge)
  { minX: 33, maxX: 34, minZ: -12, maxZ: 5 },
  { minX: 38, maxX: 39, minZ: -38, maxZ: 5 },
];

const DOWNTOWN_PROPS: PropDef[] = [
  // street furniture
  { kind: 'streetlight', x: -20, z: -8 },
  { kind: 'streetlight', x: 0, z: -4 },
  { kind: 'streetlight', x: 10, z: 4 },
  { kind: 'streetlight', x: -10, z: 10 },
  { kind: 'streetlight', x: 2, z: -30 },
  { kind: 'barrier', x: 2, z: -8, rot: 0 },
  { kind: 'barrier', x: 6, z: 2, rot: 0.4 },
  { kind: 'barrier', x: -13, z: 9, rot: -0.3 },
  { kind: 'crate', x: 12, z: 8 },
  { kind: 'crate', x: 13, z: 8.8, scale: 0.8 },
  { kind: 'crate', x: -20, z: 14 },
  { kind: 'crate', x: -21, z: 15, scale: 0.9 },
  { kind: 'crate', x: 12, z: -14 },
  { kind: 'crate', x: -22, z: 0, scale: 0.9 },
  // upper-floor accents
  { kind: 'crate', x: -30, z: -24, y: 3.2, scale: 0.9 },
  { kind: 'barrier', x: -31.5, z: -19.5, y: 3.2, rot: 0.2, scale: 0.8 },
  { kind: 'crate', x: 24, z: -20, y: 3.2, scale: 0.9 },
  { kind: 'barrier', x: 20, z: -24, y: 3.2, rot: -0.4, scale: 0.8 },
  { kind: 'crate', x: 18, z: -15, y: 6.4, scale: 0.9 },
  // basement clutter (under the buildings)
  { kind: 'crate', x: -35, z: -18, y: -3, scale: 0.9 },
  { kind: 'crate', x: -24, z: -28, y: -3, scale: 0.8 },
  { kind: 'barrier', x: -24, z: -20, y: -3, rot: 0.5, scale: 0.9 },
  { kind: 'crate', x: 16, z: -29, y: -3 },
  { kind: 'crate', x: 32, z: -14, y: -3, scale: 0.8 },
  { kind: 'barrier', x: 30, z: -30, y: -3, rot: -0.4, scale: 0.9 },
  // street-side bins along the sidewalks
  { kind: 'trashcan', x: -0.5, z: -20 },
  { kind: 'trashcan', x: 6.5, z: -10 },
  { kind: 'trashcan', x: -5, z: 5.7 },
  { kind: 'trashcan', x: -5, z: -32.7 },
  { kind: 'trashcan', x: 10.7, z: 20 },
  { kind: 'trashcan', x: 19.5, z: 30 },
  { kind: 'trashcan', x: 33.3, z: -10 },
  { kind: 'trashcan', x: 33.5, z: 14.5 },
  { kind: 'trashcan', x: 38.5, z: -15 },
  // ground-floor offices (building A)
  { kind: 'desk', x: -27.5, z: -26.5 },
  { kind: 'chair', x: -27.5, z: -25.2, rot: Math.PI },
  { kind: 'desk', x: -25.5, z: -29 },
  { kind: 'chair', x: -25.5, z: -27.7, rot: Math.PI },
  // floor 1 offices (building A)
  { kind: 'desk', x: -29, z: -27.5, y: 3.2 },
  { kind: 'chair', x: -29, z: -26.2, y: 3.2, rot: Math.PI },
  { kind: 'desk', x: -29, z: -21.5, y: 3.2 },
  { kind: 'chair', x: -29, z: -20.2, y: 3.2, rot: Math.PI },
  // ground-floor offices (building B)
  { kind: 'desk', x: 26, z: -24 },
  { kind: 'chair', x: 26, z: -22.7, rot: Math.PI },
  { kind: 'desk', x: 24, z: -15.5 },
  { kind: 'chair', x: 24, z: -14.2, rot: Math.PI },
  { kind: 'desk', x: 29, z: -29 },
  { kind: 'chair', x: 29, z: -27.7, rot: Math.PI },
  // floor 1 offices (building B)
  { kind: 'desk', x: 26, z: -29, y: 3.2 },
  { kind: 'chair', x: 26, z: -27.7, y: 3.2, rot: Math.PI },
  { kind: 'desk', x: 23, z: -15.5, y: 3.2 },
  { kind: 'chair', x: 23, z: -14.2, y: 3.2, rot: Math.PI },
  // floor 2 offices (building B)
  { kind: 'desk', x: 21, z: -29.5, y: 6.4 },
  { kind: 'chair', x: 21, z: -28.2, y: 6.4, rot: Math.PI },
  { kind: 'desk', x: 26, z: -15, y: 6.4 },
  { kind: 'chair', x: 26, z: -13.7, y: 6.4, rot: Math.PI },
  // warehouse work stations (building C)
  { kind: 'desk', x: 5, z: 21 },
  { kind: 'chair', x: 5, z: 22.3, rot: Math.PI },
  { kind: 'desk', x: 5, z: 28 },
  { kind: 'chair', x: 5, z: 26.7, rot: Math.PI },
  { kind: 'desk', x: -8, z: 31 },
  { kind: 'chair', x: -8, z: 29.7, rot: Math.PI },
  // house furniture (building D)
  { kind: 'desk', x: 23, z: 19 },
  { kind: 'chair', x: 23, z: 20.3, rot: Math.PI },
  { kind: 'desk', x: 23, z: 23 },
  { kind: 'chair', x: 23, z: 24.3, rot: Math.PI },
  // office floors (building E)
  { kind: 'desk', x: -11, z: -6 },
  { kind: 'chair', x: -11, z: -4.7, rot: Math.PI },
  { kind: 'desk', x: -7, z: 3 },
  { kind: 'chair', x: -7, z: 1.7, rot: Math.PI },
  { kind: 'desk', x: -13, z: -9 },
  { kind: 'chair', x: -13, z: -7.7, rot: Math.PI },
  { kind: 'desk', x: -9, z: 3, y: 3.2 },
  { kind: 'chair', x: -9, z: 1.7, y: 3.2, rot: Math.PI },
  { kind: 'desk', x: -9, z: -9, y: 3.2 },
  { kind: 'chair', x: -9, z: -7.7, y: 3.2, rot: Math.PI },
  { kind: 'desk', x: -9, z: 3, y: 6.4 },
  { kind: 'chair', x: -9, z: 1.7, y: 6.4, rot: Math.PI },
  { kind: 'desk', x: -11, z: -5, y: 6.4 },
  { kind: 'chair', x: -11, z: -3.7, y: 6.4, rot: Math.PI },
];

export const DOWNTOWN: MapDefinition = {
  id: 'downtown',
  name: 'DOWNTOWN',
  desc: 'A downtown block with five buildings, interior stairs, rooftop cover, and basements',
  style: 'city',
  size: 80,
  teamSpawns: [
    [
      { x: -35, z: 34, yaw: 0 },
      { x: -27, z: 36, yaw: 0 },
      { x: -37, z: 25, yaw: 0 },
      { x: -30, z: 30, yaw: 0 },
    ],
    [
      { x: 35, z: -35, yaw: Math.PI },
      { x: 27, z: -37, yaw: Math.PI },
      { x: 37, z: -26, yaw: Math.PI },
      { x: 30, z: -37, yaw: Math.PI },
    ],
  ],
  // Bomb sites: open ground halfway between both spawns (main street junction, west block).
  bombSites: [
    { id: 'A', x: 15, z: 13 },
    { id: 'B', x: -15, z: -15 },
  ],
  walls: DOWNTOWN_WALLS,
  slabs: DOWNTOWN_SLABS,
  ramps: DOWNTOWN_RAMPS,
  pits: DOWNTOWN_PITS,
  windows: DOWNTOWN_WINDOWS,
  rails: DOWNTOWN_RAILS,
  props: DOWNTOWN_PROPS,
  roads: DOWNTOWN_ROADS,
  sidewalks: DOWNTOWN_SIDEWALKS,
  theme: {
    floor: 0x8c8f93,
    wall: 0x6e7480,
    accent: 0xffc24a,
    fog: 0x7c818b,
    skyHorizon: 0xb9a58f,
    skyTop: 0x26364f,
  },
};
