import { expect, it } from 'vitest';
import { COURTYARD } from './courtyard.ts';

it('defines an open courtyard split by walls and central cover', () => {
  expect(COURTYARD.id).toBe('courtyard');
  expect(COURTYARD.walls.length).toBeGreaterThan(15);
  expect(COURTYARD.style).toBe('factory');
});
