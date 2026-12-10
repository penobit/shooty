import { border, lowWall } from './geometry.ts';
import type { MapDefinition, PropDef, RampDef, SlabDef, Wall } from './types.ts';

// SIROCCO: a sun-bleached desert town built for three-lane fights. Each half has a long
// open lane behind a gate, a middle street through a doorway and a roofed tunnel, and
// both halves meet in a cross street with a raised courtyard at either end. The north
// half is the south half rotated 180 degrees, so neither team has the better side.
//
// Everything is declared for the south half (RED's side, z > 0) and mirrored.

const SIZE = 64;
const BUILDING = 6; // height of the solid town blocks
const DOOR = 4.5; // height of gate / doorway walls
const LINTEL = 3.2; // underside of the beam over a doorway

const SOUTH_WALLS: Wall[] = [
  // solid town blocks
  [-13, 14, 14, 12, 0, BUILDING], // west block (between the long lane and mid)
  [11, 14, 10, 16, 0, BUILDING], // east block (mid / tunnel)
  [26, 15, 10, 14, 0, BUILDING], // outer east block (tunnel / border)
  [-26, 27, 6, 4, 0, BUILDING], // corner house by the spawn
  // middle-street doorway
  [-3.75, 10, 4.5, 1, 0, DOOR],
  [3.75, 10, 4.5, 1, 0, DOOR],
  [0, 10, 3, 1, LINTEL, DOOR],
  // long-lane gate
  [-29.25, 18, 3.5, 1, 0, DOOR],
  [-22, 18, 4, 1, 0, DOOR],
  [-25.75, 18, 3.5, 1, LINTEL, DOOR],
  // low cover (can be shot and jumped over)
  lowWall(-5, 3, 5, 0.7, 1.15),
  lowWall(-24, 11, 0.7, 4, 1.15),
  lowWall(9, 26, 4, 0.7, 1.15),
  lowWall(-27, 0.5, 0.6, 3.5, 2.2), // courtyard parapet
];

const SOUTH_SLABS: SlabDef[] = [
  // tunnel roof between the east blocks
  { x: 18.5, z: 15, width: 5, depth: 14, base: 3, top: 3.4 },
  // raised west courtyard at the end of the cross street
  { x: -27, z: -2, width: 8, depth: 10, base: 0, top: 1.1 },
];

const SOUTH_RAMPS: RampDef[] = [
  // steps up to the west courtyard from the cross street (high end at x = -23)
  {
    minX: -23,
    maxX: -19,
    minZ: -5,
    maxZ: -1,
    axis: 'x',
    yMin: 0,
    yMax: 1.1,
    reverse: true,
    steps: true,
  },
];

const SOUTH_PROPS: PropDef[] = [
  // spawn plaza
  { kind: 'crate', x: -14, z: 25, scale: 1.3 },
  { kind: 'crate', x: -12.6, z: 25.2, scale: 1 },
  { kind: 'crate', x: 15, z: 28, scale: 1.4 },
  { kind: 'palm', x: -3, z: 25 },
  { kind: 'palm', x: 22, z: 25.5, scale: 0.9 },
  // long lane
  { kind: 'crate', x: -29.5, z: 13, scale: 1.4 },
  { kind: 'crate', x: -29.5, z: 13, y: 1.4, scale: 1 },
  { kind: 'crate', x: -21.2, z: 22, scale: 1.2 },
  // middle street
  { kind: 'crate', x: 4.6, z: 16, scale: 1.3 },
  { kind: 'crate', x: -4.8, z: 20.5, scale: 1 },
  // tunnel
  { kind: 'crate', x: 17, z: 12, scale: 0.9 },
  // cross street
  { kind: 'crate', x: 8, z: 2.2, scale: 1.3 },
  { kind: 'crate', x: 9.3, z: 2.2, scale: 1 },
  { kind: 'crate', x: 8.6, z: 2.2, y: 1.3, scale: 0.8 },
  { kind: 'palm', x: -14, z: 5 },
  // raised courtyard
  { kind: 'crate', x: -29, z: -5.5, y: 1.1, scale: 1.3 },
  { kind: 'crate', x: -25, z: -6, y: 1.1, scale: 1 },
  { kind: 'crate', x: -29.4, z: 3.8, scale: 1.2 },
];

// ---------------------------------------------------------------- 180-degree mirror

const rotateWall = ([x, z, w, d, y0, y1]: Wall): Wall => [-x, -z, w, d, y0, y1];

const rotateSlab = (s: SlabDef): SlabDef => ({ ...s, x: -s.x, z: -s.z });

const rotateRamp = (r: RampDef): RampDef => ({
  ...r,
  minX: -r.maxX,
  maxX: -r.minX,
  minZ: -r.maxZ,
  maxZ: -r.minZ,
  // the high end moves to the opposite coordinate
  reverse: !r.reverse,
});

const rotateProp = (p: PropDef): PropDef => ({
  ...p,
  x: -p.x,
  z: -p.z,
  rot: (p.rot ?? 0) + Math.PI,
});

const mirrored = <T>(items: T[], rotate: (item: T) => T): T[] => [...items, ...items.map(rotate)];

const SPAWNS_RED = [
  { x: -8, z: 27, yaw: 0 },
  { x: 0, z: 28.5, yaw: 0 },
  { x: 7, z: 29, yaw: 0 },
  { x: -4, z: 23.5, yaw: 0 },
  { x: 4, z: 24, yaw: 0 },
];

export const SIROCCO: MapDefinition = {
  id: 'sirocco',
  name: 'SIROCCO',
  desc: 'Desert town: long lane, mid doors and a roofed tunnel around two courtyards',
  style: 'desert',
  size: SIZE,
  teamSpawns: [
    SPAWNS_RED,
    SPAWNS_RED.map(({ x, z, yaw }) => ({ x: -x, z: -z, yaw: yaw + Math.PI })),
  ],
  walls: [...border(SIZE), ...mirrored(SOUTH_WALLS, rotateWall)],
  slabs: mirrored(SOUTH_SLABS, rotateSlab),
  ramps: mirrored(SOUTH_RAMPS, rotateRamp),
  pits: [],
  windows: [],
  props: mirrored(SOUTH_PROPS, rotateProp),
  theme: {
    floor: 0xe2c793,
    wall: 0xdcbc86,
    accent: 0xb8662f,
    fog: 0xd9c39b,
    skyHorizon: 0xead6ab,
    skyTop: 0x3f78bd,
  },
};
