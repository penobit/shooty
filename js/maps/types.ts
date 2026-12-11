// Arena definitions. Pure data: world/map.ts turns these into geometry and collision.
// Every map is a square arena with an outer border.

export type MapKey = 'foundry' | 'courtyard' | 'bunker' | 'jungle' | 'downtown';
export type MapStyle = 'factory' | 'jungle' | 'city';

// [x, z, width, depth, baseY?, topY?] footprint of a collision wall (world units).
// base/top default to the ground and the normal arena wall height.
export type Wall = [number, number, number, number, number?, number?];

// A solid, walkable slab. `top` is the walking surface; `base` is its underside.
export interface SlabDef {
  x: number;
  z: number;
  width: number;
  depth: number;
  base: number;
  top: number;
  openings?: SlabOpening[];
}

export interface SlabOpening {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

// A straight ramp. `yMin`/`yMax` are the low/high surface heights. By default
// the ramp rises toward the max coordinate on `axis`; `reverse` makes it rise
// toward the min coordinate. `steps` renders a staircase while collision
// follows the same ramp surface.
export interface RampDef {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  axis: 'x' | 'z';
  yMin: number;
  yMax: number;
  reverse?: boolean;
  steps?: boolean;
}

// A glass pane filling a window opening (decor only, bullets pass through).
export interface WindowDef {
  x: number;
  z: number;
  length: number;
  height: number;
  y: number;
  axis: 'x' | 'z';
}

// An opening in the ground plane. Its floor is a walkable slab at `floorY`.
export interface PitDef {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  floorY: number;
}

// A guardrail line. `y1`/`y2` are the surface heights at (x1,z1) and (x2,z2).
export interface RailDef {
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  y1: number;
  y2: number;
}

export type PropKind =
  | 'tree'
  | 'rock'
  | 'bush'
  | 'crate'
  | 'barrier'
  | 'streetlight'
  | 'trashcan'
  | 'desk'
  | 'chair';

export interface PropDef {
  kind: PropKind;
  x: number;
  z: number;
  y?: number;
  rot?: number;
  scale?: number;
}

// A flat rectangle of ground decoration (roads, sidewalks) in world units.
export interface GroundRect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface MapTheme {
  floor: number;
  wall: number;
  accent: number;
  fog: number;
  skyHorizon: number;
  skyTop: number;
}

export interface SpawnPointDef {
  x: number;
  z: number;
  yaw: number;
}

// A bomb mode plant zone (radius defaults to BOMB_SITE_RADIUS).
export interface BombSiteDef {
  id: 'A' | 'B';
  x: number;
  z: number;
  radius?: number;
}

export interface MapDefinition {
  id: MapKey;
  name: string;
  desc: string;
  style: MapStyle;
  size: number; // arena is size x size metres
  teamSpawns?: [SpawnPointDef[], SpawnPointDef[]];
  bombSites?: [BombSiteDef, BombSiteDef];
  walls: Wall[]; // includes the outer border
  slabs: SlabDef[];
  ramps: RampDef[];
  pits: PitDef[];
  windows: WindowDef[];
  rails?: RailDef[];
  props: PropDef[];
  // Optional ground overlays painted on top of the arena floor.
  roads?: GroundRect[];
  sidewalks?: GroundRect[];
  theme: MapTheme;
}
