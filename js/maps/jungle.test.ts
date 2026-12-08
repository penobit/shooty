import { expect, it } from 'vitest';
import { JUNGLE } from './jungle.ts';

it('defines jungle cover with trees, rocks, and bushes', () => {
  expect(JUNGLE.id).toBe('jungle');
  expect(JUNGLE.style).toBe('jungle');
  expect(new Set(JUNGLE.props.map((prop) => prop.kind))).toEqual(new Set(['tree', 'rock', 'bush']));
});
