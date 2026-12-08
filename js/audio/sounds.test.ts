import { describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => ({ tone: vi.fn(), noise: vi.fn(), shot: vi.fn() }));
vi.mock('./audio', () => ({
  playTone: calls.tone,
  playNoise: calls.noise,
  playGunshot: calls.shot,
}));

vi.resetModules();
const { sounds } = await import('./sounds');

describe('sound bank', () => {
  it('routes every cue to an audio primitive with weapon specific gunshot settings', () => {
    for (const cue of Object.values(sounds)) {
      const before =
        calls.tone.mock.calls.length + calls.noise.mock.calls.length + calls.shot.mock.calls.length;
      cue();
      const after =
        calls.tone.mock.calls.length + calls.noise.mock.calls.length + calls.shot.mock.calls.length;
      expect(after).toBeGreaterThan(before);
    }
    expect(calls.shot).toHaveBeenCalledTimes(5);
    expect(calls.shot.mock.calls.some(([options]) => options.echo === true)).toBe(true);
    expect(calls.tone).toHaveBeenCalled();
    expect(calls.noise).toHaveBeenCalled();
  });
});
