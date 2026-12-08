import { border } from './geometry.ts';
import type { MapDefinition, Wall } from './types.ts';

// Tight corridors with a central block and four side rooms.
const BUNKER_INTERIOR: Wall[] = [
  [-12, -11, 1, 10],
  [-12, 11, 1, 10],
  [12, -11, 1, 10],
  [12, 11, 1, 10],
  [-16, -16, 8, 1],
  [-16, -16, 1, 8],
  [16, -16, 8, 1],
  [16, -16, 1, 8],
  [-16, 16, 8, 1],
  [-16, 16, 1, 8],
  [16, 16, 8, 1],
  [16, 16, 1, 8],
  [-4, -4, 8, 1],
  [-4, 4, 8, 1],
  [-4, -4, 1, 8],
  [4, -4, 1, 8],
  [-18, 0, 1, 6],
  [18, 0, 1, 6],
  [0, -8, 6, 1],
  [0, 8, 6, 1],
];

export const BUNKER: MapDefinition = {
  id: 'bunker',
  name: 'BUNKER',
  desc: 'Tight corridors and crossfire around a central block',
  style: 'factory',
  size: 48,
  walls: [...border(), ...BUNKER_INTERIOR],
  slabs: [],
  ramps: [],
  pits: [],
  windows: [],
  props: [],
  theme: {
    floor: 0x7d8a8c,
    wall: 0x748184,
    accent: 0x8fd4e0,
    fog: 0x6c787d,
    skyHorizon: 0x6c787d,
    skyTop: 0x17242f,
  },
};
