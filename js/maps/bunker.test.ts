import { expect, it } from 'vitest';
import { BUNKER } from './bunker.ts';

it('defines an enclosed bunker with interior cover and no elevation geometry', () => {
  expect(BUNKER.id).toBe('bunker');
  expect(BUNKER.walls.length).toBeGreaterThan(20);
  expect(BUNKER.slabs).toHaveLength(0);
  expect(BUNKER.ramps).toHaveLength(0);
});
