import { expect, it } from 'vitest';
import { hasVoiceActivity } from './voice-audio.ts';

it('distinguishes silence and quiet noise from audible voice levels', () => {
  expect(hasVoiceActivity(new Float32Array(480))).toBe(false);
  expect(hasVoiceActivity(new Float32Array(480).fill(0.005))).toBe(false);
  expect(hasVoiceActivity(new Float32Array(480).fill(0.05))).toBe(true);
  expect(hasVoiceActivity(new Float32Array())).toBe(false);
});
