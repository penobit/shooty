import { border } from './geometry.ts';
import type { MapDefinition, Wall } from './types.ts';

// An open courtyard split by low corner cover and a central cross.
const COURTYARD_INTERIOR: Wall[] = [
  [-10, -10, 6, 1],
  [-10, -10, 1, 6],
  [10, -10, 6, 1],
  [10, -10, 1, 6],
  [10, 10, 6, 1],
  [10, 10, 1, 6],
  [-10, 10, 6, 1],
  [-10, 10, 1, 6],
  [0, -16, 10, 1],
  [0, 16, 10, 1],
  [-16, 0, 1, 10],
  [16, 0, 1, 10],
  [-6, 0, 1, 5],
  [6, 0, 1, 5],
  [0, -5, 5, 1],
  [0, 5, 5, 1],
];

export const COURTYARD: MapDefinition = {
  id: 'courtyard',
  name: 'COURTYARD',
  desc: 'Open lanes split by low cover and a central cross',
  style: 'factory',
  size: 48,
  walls: [...border(), ...COURTYARD_INTERIOR],
  slabs: [],
  ramps: [],
  pits: [],
  windows: [],
  props: [],
  theme: {
    floor: 0xa89a7c,
    wall: 0x9a927f,
    accent: 0xffcf8a,
    fog: 0x9b8a76,
    skyHorizon: 0x9b8a76,
    skyTop: 0x23324e,
  },
};
