import { expect, it } from 'vitest';
import { FOUNDRY } from './foundry.ts';

it('defines a raised platform with a connecting ramp', () => {
  expect(FOUNDRY.id).toBe('foundry');
  expect(FOUNDRY.slabs).toHaveLength(1);
  expect(FOUNDRY.ramps).toHaveLength(1);
  expect(FOUNDRY.ramps[0]?.yMax).toBe(FOUNDRY.slabs[0]?.top);
});
