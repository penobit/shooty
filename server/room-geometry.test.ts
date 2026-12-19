import { expect, it } from 'vitest';
import { MAPS, type MapDefinition } from '../js/maps/definitions.ts';
import { RoomGeometry } from './room-geometry.ts';
import type { PoseState } from '../js/net/protocol.ts';
import type { DroppedWeapon } from '../js/weapons/inventory.ts';

function map(overrides: Partial<MapDefinition>): MapDefinition {
  return {
    ...MAPS.foundry,
    walls: [],
    slabs: [],
    ramps: [],
    pits: [],
    props: [],
    rails: [],
    ...overrides,
  };
}
const pose: PoseState = {
  x: 0,
  y: 0,
  z: 2,
  yaw: 0,
  pitch: 0,
  moving: false,
  sprinting: false,
  crouched: false,
  prone: false,
  sliding: false,
  weapon: 'ar',
};
const drop: DroppedWeapon = { id: 1, weapon: 'ar', ammo: 1, x: 0, y: 0.1, z: -2, yaw: 0 };

it('honours raised slabs, openings, slopes and ground reach', () => {
  const geometry = new RoomGeometry(
    map({
      slabs: [
        {
          x: 0,
          z: 0,
          width: 4,
          depth: 4,
          base: 1,
          top: 2,
          openings: [{ minX: -0.5, maxX: 0.5, minZ: -0.5, maxZ: 0.5 }],
        },
      ],
      ramps: [{ minX: 5, maxX: 9, minZ: -1, maxZ: 1, axis: 'x', yMin: 0, yMax: 2 }],
    }),
  );
  expect(geometry.blocked(1, 0, 0)).toBe(true);
  expect(geometry.blocked(0, 0, 0)).toBe(false);
  expect(geometry.ground(1, 0, 1.5)).toBe(2);
  expect(geometry.ground(0, 0, 1.5)).toBe(0);
  expect(geometry.ground(7, 0, 0.5)).toBe(1);
  expect(geometry.blocked(8, 0, 0)).toBe(true);
});

it('uses prop movement collision, ground and actual mesh visibility', () => {
  const geometry = new RoomGeometry(map({ props: [{ kind: 'crate', x: 0, z: 0 }] }));
  expect(geometry.blocked(0, 0, 0)).toBe(true);
  expect(geometry.ground(0, 0, 0.5)).toBe(1);
  expect(geometry.options().isWeaponDropVisible?.(pose, drop)).toBe(false);
  expect(geometry.options().placeWeaponDrop?.({ ...pose, x: 0, y: 1, z: 0 }, false)?.y).toBe(1.1);
});

it('isolates geometry and visibility across concurrent map instances', () => {
  const a = new RoomGeometry(map({ walls: [[0, 0, 3, 0.2, 0, 3]] }));
  const b = new RoomGeometry(map({}));
  expect(a.blocked(0, 0, 0)).toBe(true);
  expect(b.blocked(0, 0, 0)).toBe(false);
  expect(a.options().isWeaponDropVisible?.(pose, drop)).toBe(false);
  expect(b.options().isWeaponDropVisible?.(pose, drop)).toBe(true);
  expect(a.blocked(0, 0, 0)).toBe(true);
});

it('reproduces actual map props and raised terrain independently', () => {
  const jungle = new RoomGeometry(MAPS.jungle);
  const foundry = new RoomGeometry(MAPS.foundry);
  const prop = MAPS.jungle.props.find((p) => p.kind === 'tree');
  expect(prop).toBeDefined();
  if (!prop) return;
  expect(jungle.blocked(prop.x, prop.y ?? 0, prop.z)).toBe(true);
  const slab = MAPS.foundry.slabs.find((s) => s.top > 0.5 && !s.openings?.length);
  expect(slab).toBeDefined();
  if (!slab) return;
  expect(foundry.ground(slab.x, slab.z, slab.top)).toBeGreaterThanOrEqual(slab.top);
  expect(jungle.blocked(prop.x, prop.y ?? 0, prop.z)).toBe(true);
});
