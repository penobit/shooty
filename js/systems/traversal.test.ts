import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';

vi.mock('../core/scene.ts', () => ({ scene: new THREE.Scene() }));
vi.mock('../core/lighting.ts', () => ({
  LAMPS: [],
  setLampRing: () => undefined,
  setNightLighting: () => undefined,
}));
vi.mock('../settings/quality.ts', () => ({
  applyQuality: () => undefined,
  setArenaHalf: () => undefined,
}));
vi.mock('../maps/selection.ts', () => ({ getSelectedMapKey: () => 'downtown' }));
vi.mock('three/examples/jsm/utils/BufferGeometryUtils.js', () => ({
  mergeGeometries: () => new THREE.BoxGeometry(),
}));
vi.mock('../utils/textures.ts', () => ({
  makeConcreteFloorMaps: () => ({}),
  makePanelWallMaps: () => ({}),
  makeDiamondPlateMaps: () => ({}),
  makeHazardMaps: () => ({}),
  makeStainTexture: () => null,
  worldUV: (geometry: THREE.BufferGeometry) => geometry,
}));

import { collidesWithWall } from '../world/collision.ts';
import { applyMap, getActiveMap, getGroundHeight, walls } from '../world/map.ts';
import type { Wall } from '../world/map.ts';
import type { WindowDef } from '../maps/types.ts';
import {
  CLIMB_MAX_HEIGHT,
  detectTraversal,
  ledgeRelativeToFeet,
  sampleTraversalFeet,
  traversalEyeHeight,
} from './traversal.ts';
import type { TraversalKind, TraversalPlan } from './traversal.ts';

const R = 0.4;
// Test geometry lives far from the arena so real map data cannot interfere.
const OX = 800;

let addedWalls: Wall[] = [];
let addedWindows: WindowDef[] = [];

function addWall(w: Wall): void {
  walls.push(w);
  addedWalls.push(w);
}

beforeEach(() => {
  applyMap('downtown');
  addedWalls = [];
  addedWindows = [];
});

afterEach(() => {
  for (const w of addedWalls) walls.splice(walls.indexOf(w), 1);
  const windows = getActiveMap().windows;
  for (const w of addedWindows) windows.splice(windows.indexOf(w), 1);
});

describe('detectTraversal', () => {
  it('returns null on open floor', () => {
    expect(detectTraversal({ x: OX, y: 0, z: 0 }, 1, 0, R)).toBeNull();
  });

  it('vaults a thin parapet onto the far side', () => {
    addWall([OX + 1, 0, 0.3, 6, 0, 1.15]);
    const plan = detectTraversal({ x: OX, y: 0, z: 0 }, 1, 0, R);
    expect(plan?.kind).toBe('vault');
    if (!plan) return;
    expect(plan.obstacleTopY).toBeCloseTo(1.15);
    expect(plan.end.x).toBeGreaterThan(OX + 1.15 + R);
    expect(plan.end.y).toBe(0);
    expect(plan.dirX).toBeCloseTo(1);
    expect(plan.start.x).toBe(OX);
    expect(collidesWithWall(plan.end.x, plan.end.z, R, plan.end.y)).toBe(false);
  });

  it('normalises the direction', () => {
    addWall([OX + 1, 0, 0.3, 6, 0, 1.15]);
    const plan = detectTraversal({ x: OX, y: 0, z: 0 }, 5, 0, R);
    expect(plan?.dirX).toBeCloseTo(1);
    expect(plan?.dirZ).toBeCloseTo(0);
  });

  it('ignores steps lower than 0.45 m', () => {
    addWall([OX + 1, 0, 0.3, 6, 0, 0.3]);
    expect(detectTraversal({ x: OX, y: 0, z: 0 }, 1, 0, R)).toBeNull();
  });

  it('refuses walls taller than the climb limit', () => {
    addWall([OX + 1, 0, 0.3, 6, 0, 3.5]);
    expect(detectTraversal({ x: OX, y: 0, z: 0 }, 1, 0, R)).toBeNull();
  });

  it('climbs over a thin 2.2 m wall to the far-side ground', () => {
    addWall([OX + 1, 0, 0.3, 6, 0, 2.2]);
    const plan = detectTraversal({ x: OX, y: 0, z: 0 }, 1, 0, R);
    expect(plan?.kind).toBe('climb');
    if (!plan) return;
    expect(plan.obstacleTopY).toBeCloseTo(2.2);
    expect(plan.end.y).toBe(0);
    expect(plan.end.x).toBeGreaterThan(OX + 1.15 + R);
    expect(collidesWithWall(plan.end.x, plan.end.z, R, plan.end.y)).toBe(false);
    expect(plan.duration).toBeGreaterThan(1.0);
    const out = new THREE.Vector3();
    for (let i = 0; i <= 200; i++) {
      sampleTraversalFeet(plan, i / 200, out);
      if (out.x > OX + 0.85 && out.x < OX + 1.15) expect(out.y).toBeGreaterThanOrEqual(2.2);
    }
  });

  it('refuses a thin wall above the climb limit', () => {
    addWall([OX + 1, 0, 0.3, 6, 0, 3.0]);
    expect(detectTraversal({ x: OX, y: 0, z: 0 }, 1, 0, R)).toBeNull();
  });

  it('does not vault when something blocks the head room above the top', () => {
    addWall([OX + 1, 0, 0.3, 6, 0, 1.15]);
    addWall([OX + 1, 0, 3, 6, 1.6, 3]);
    expect(detectTraversal({ x: OX, y: 0, z: 0 }, 1, 0, R)).toBeNull();
  });

  it('climbs onto a thick 2.4 m wall and can stand on its top', () => {
    addWall([OX + 1.2, 0, 1, 6, 0, 2.4]);
    expect(getGroundHeight(OX + 1.2, 0, 2.3)).toBeCloseTo(2.4);
    const plan = detectTraversal({ x: OX, y: 0, z: 0 }, 1, 0, R);
    expect(plan?.kind).toBe('climb');
    expect(plan?.end.y).toBeCloseTo(2.4);
    expect(plan?.end.x).toBeGreaterThan(OX + 0.7);
    expect(plan?.end.x).toBeLessThan(OX + 1.7);
  });

  it('climbs over a wall too thick to vault but too narrow to stand on top of', () => {
    addWall([OX + 1, 0, 0.5, 6, 0, 2.5]);
    const plan = detectTraversal({ x: OX, y: 0, z: 0 }, 1, 0, R);
    expect(plan?.kind).toBe('climb');
    expect(plan?.end.y).toBe(0);
    expect(plan?.end.x).toBeGreaterThan(OX + 1.25 + R);
  });

  it('vaults a low barrier the body only clips at the side', () => {
    addWall([OX + 1, 0.35, 0.3, 0.3, 0, 1]);
    const plan = detectTraversal({ x: OX, y: 0, z: 0 }, 1, 0, R);
    expect(plan?.kind).toBe('vault');
  });

  it('vaults off a roof parapet ending in the air at roof height', () => {
    const roof = { x: OX + 0.2, z: 0, width: 2, depth: 6, base: 9.4, top: 9.6 };
    getActiveMap().slabs.push(roof);
    addWall([OX + 1.35, 0, 0.3, 6, 9.6, 10.75]);
    try {
      const plan = detectTraversal({ x: OX, y: 9.6, z: 0 }, 1, 0, R);
      expect(plan?.kind).toBe('vault');
      expect(plan?.end.y).toBeCloseTo(9.6);
      expect(plan?.end.x).toBeGreaterThan(OX + 1.5 + R);
    } finally {
      const slabs = getActiveMap().slabs;
      slabs.splice(slabs.indexOf(roof), 1);
    }
  });

  describe('thick obstacle', () => {
    let slab: ReturnType<typeof getActiveMap>['slabs'][number];
    beforeEach(() => {
      slab = { x: OX + 2.5, z: 0, width: 3, depth: 6, base: 0, top: 2.2 };
      getActiveMap().slabs.push(slab);
    });
    afterEach(() => {
      const slabs = getActiveMap().slabs;
      slabs.splice(slabs.indexOf(slab), 1);
    });

    it('climbs a 2.2 m thick block', () => {
      const plan = detectTraversal({ x: OX, y: 0, z: 0 }, 1, 0, R);
      expect(plan?.kind).toBe('climb');
      if (!plan) return;
      expect(plan.end.y).toBeCloseTo(2.2);
      expect(plan.end.x).toBeGreaterThan(OX + 1);
      expect(plan.end.x).toBeLessThan(OX + 4);
      expect(plan.duration).toBeGreaterThanOrEqual(0.9);
      expect(plan.duration).toBeLessThanOrEqual(1.3);
      expect(collidesWithWall(plan.end.x, plan.end.z, R, plan.end.y)).toBe(false);
    });

    it('refuses a block above the climb limit', () => {
      slab.top = CLIMB_MAX_HEIGHT + 0.5;
      expect(detectTraversal({ x: OX, y: 0, z: 0 }, 1, 0, R)).toBeNull();
    });
  });

  describe('window', () => {
    const def: WindowDef = { x: OX + 1, z: 0, length: 1.6, height: 1.2, y: 1.5, axis: 'z' };
    beforeEach(() => {
      addedWindows.push(def);
      getActiveMap().windows.push(def);
      // Facade along Z at x = OX + 1: sill below the opening, lintel above, jambs either side.
      addWall([OX + 1, 0, 0.3, 1.6, 0, 0.9]);
      addWall([OX + 1, 0, 0.3, 1.6, 2.1, 4]);
      addWall([OX + 1, -2.5, 0.3, 3.4, 0, 4]);
      addWall([OX + 1, 2.5, 0.3, 3.4, 0, 4]);
    });

    it('goes through an opening whose sill is in vault range', () => {
      const plan = detectTraversal({ x: OX, y: 0, z: 0 }, 1, 0, R);
      expect(plan?.kind).toBe('window');
      expect(plan?.window).toBe(def);
      if (!plan) return;
      expect(plan.obstacleTopY).toBeCloseTo(0.9);
      expect(plan.end.x).toBeGreaterThan(OX + 1.15);
      expect(plan.end.y).toBe(0);
      expect(collidesWithWall(plan.end.x, plan.end.z, R, plan.end.y)).toBe(false);
      expect(plan.duration).toBeCloseTo(0.8);
    });

    it('jumps out of an upper-floor window above it, ending in the air at floor height', () => {
      const upper: WindowDef = { ...def, y: 4.7 };
      addedWindows.push(upper);
      getActiveMap().windows.push(upper);
      const floor = { x: OX - 1, z: 0, width: 3.7, depth: 8, base: 3, top: 3.2 };
      getActiveMap().slabs.push(floor);
      // Upper storey facade: sill to 4.1, lintel from 5.3.
      addWall([OX + 1, 0, 0.3, 1.6, 4, 4.1]);
      addWall([OX + 1, 0, 0.3, 1.6, 5.3, 7]);
      addWall([OX + 1, -2.5, 0.3, 3.4, 4, 7]);
      addWall([OX + 1, 2.5, 0.3, 3.4, 4, 7]);
      try {
        const plan = detectTraversal({ x: OX, y: 3.2, z: 0 }, 1, 0, R);
        expect(plan?.kind).toBe('window');
        expect(plan?.window).toBe(upper);
        expect(plan?.obstacleTopY).toBeCloseTo(4.1);
        expect(plan?.end.y).toBeCloseTo(3.2);
        expect(plan?.end.x).toBeGreaterThan(OX + 1.15);
      } finally {
        const slabs = getActiveMap().slabs;
        slabs.splice(slabs.indexOf(floor), 1);
      }
    });

    it('does not use the window beside the opening (solid wall)', () => {
      expect(detectTraversal({ x: OX, y: 0, z: 2.5 }, 1, 0, R)).toBeNull();
    });
  });
});

describe('guardrails', () => {
  it('vaults over a basement hole guardrail', () => {
    // Building A's basement hole spans z -27..-21; its low end (z = -27) is railed.
    const plan = detectTraversal({ x: -31, y: 0, z: -28.4 }, 0, 1, R);
    expect(plan?.kind).toBe('vault');
    expect(plan?.obstacleTopY).toBeCloseTo(1);
  });
});

describe('sampleTraversalFeet', () => {
  const mk = (kind: TraversalKind, endY: number, top: number): TraversalPlan => ({
    kind,
    duration: 1,
    start: new THREE.Vector3(0, 0, 0),
    end: new THREE.Vector3(3, endY, 0),
    obstacleTopY: top,
    gripX: 0,
    gripZ: 0,
    dirX: 1,
    dirZ: 0,
    window: null,
  });
  const out = new THREE.Vector3();

  it('hits the endpoints exactly', () => {
    for (const kind of ['vault', 'window', 'climb'] as const) {
      const plan = mk(kind, 1, 1);
      expect(sampleTraversalFeet(plan, 0, out).distanceTo(plan.start)).toBeCloseTo(0);
      expect(sampleTraversalFeet(plan, 1, out).distanceTo(plan.end)).toBeCloseTo(0);
    }
  });

  it('is continuous', () => {
    for (const kind of ['vault', 'window', 'climb'] as const) {
      const plan = mk(kind, 0, 1.15);
      const prev = new THREE.Vector3();
      sampleTraversalFeet(plan, 0, prev);
      for (let i = 1; i <= 200; i++) {
        sampleTraversalFeet(plan, i / 200, out);
        expect(out.distanceTo(prev)).toBeLessThan(0.1);
        prev.copy(out);
      }
    }
  });

  it('rises above the obstacle before crossing it (vault, window)', () => {
    for (const kind of ['vault', 'window'] as const) {
      const plan = mk(kind, 0, 1.15);
      for (let i = 0; i <= 100; i++) {
        sampleTraversalFeet(plan, i / 100, out);
        // Obstacle occupies x in [1, 1.4] in this synthetic setup.
        if (out.x > 1 && out.x < 1.4) expect(out.y).toBeGreaterThanOrEqual(1.15);
      }
    }
  });

  it('window stays under the lintel', () => {
    const plan = mk('window', 0, 0.9);
    for (let i = 0; i <= 100; i++) {
      sampleTraversalFeet(plan, i / 100, out);
      const t = i / 100;
      expect(out.y + traversalEyeHeight('window', t)).toBeLessThan(2.1);
    }
  });

  it('climb rises mostly vertically before moving forward', () => {
    const plan = mk('climb', 2, 2);
    sampleTraversalFeet(plan, 0.4, out);
    expect(out.x).toBe(0);
    expect(out.y).toBeGreaterThan(1);
    sampleTraversalFeet(plan, 0.5, out);
    // Waist level with the ledge before leaning over it.
    expect(out.y).toBeGreaterThan(1.2);
    expect(out.y).toBeLessThan(2);
    sampleTraversalFeet(plan, 0.9, out);
    expect(out.y).toBeCloseTo(2, 0);
  });

  it('keeps the grip point on the ledge top while the body pulls up', () => {
    const plan = { ...mk('climb', 2, 2), gripX: 0.8 };
    const ledge = { up: 0, fwd: 0 };
    ledgeRelativeToFeet(plan, 0, ledge);
    expect(ledge.up).toBeCloseTo(2);
    expect(ledge.fwd).toBeCloseTo(0.8);
    ledgeRelativeToFeet(plan, 0.3, ledge);
    // Clung in to the wall face: closer than at the start.
    expect(ledge.fwd).toBeLessThan(0.8);
    expect(ledge.up).toBeLessThan(2);
  });
});

describe('traversalEyeHeight', () => {
  it('is 1.6 at the ends and within bounds, continuously', () => {
    for (const kind of ['vault', 'window', 'climb'] as const) {
      expect(traversalEyeHeight(kind, 0)).toBeCloseTo(1.6);
      expect(traversalEyeHeight(kind, 1)).toBeCloseTo(1.6);
      let prev = traversalEyeHeight(kind, 0);
      let min = prev;
      for (let i = 1; i <= 200; i++) {
        const v = traversalEyeHeight(kind, i / 200);
        expect(v).toBeLessThanOrEqual(1.6 + 1e-9);
        expect(Math.abs(v - prev)).toBeLessThan(0.05);
        min = Math.min(min, v);
        prev = v;
      }
      expect(min).toBeGreaterThanOrEqual(0.8 - 1e-9);
    }
  });

  it('tucks per kind', () => {
    expect(traversalEyeHeight('vault', 0.5)).toBeCloseTo(1.0);
    expect(traversalEyeHeight('window', 0.5)).toBeCloseTo(0.8);
    expect(traversalEyeHeight('climb', 0.3)).toBeCloseTo(1.2);
  });
});
