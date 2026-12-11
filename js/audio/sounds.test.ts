import { describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => ({ tone: vi.fn(), noise: vi.fn(), shot: vi.fn() }));
vi.mock('./audio.ts', () => ({
  playTone: calls.tone,
  playNoise: calls.noise,
  playGunshot: calls.shot,
}));

vi.resetModules();
const { sounds } = await import('./sounds.ts');

describe('sound bank', () => {
  it('scales enemy footstep volume down as the distance grows', () => {
    calls.noise.mockClear();
    sounds.enemyStep({ x: 0, y: 0, z: 2 });
    sounds.enemyStep({ x: 0, y: 0, z: 40 });
    const near = calls.noise.mock.calls[0]!;
    const far = calls.noise.mock.calls[1]!;
    expect(near[1] as number).toBeGreaterThan(far[1] as number);
    expect(far[1] as number).toBeGreaterThan(0);
    // The panner range is widened so its own attenuation does not double up.
    expect(near[4] as number).toBeGreaterThan(40);
  });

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

  it('cracks armor with high-passed noise and metallic tones', () => {
    calls.noise.mockClear();
    calls.tone.mockClear();
    sounds.armorBreak();
    expect(calls.noise.mock.calls.some((args) => args[5] === 'highpass')).toBe(true);
    expect(calls.tone.mock.calls.some((args) => (args[0] as number) > 2000)).toBe(true);
    calls.noise.mockClear();
    sounds.armorHitSelf();
    expect(calls.noise.mock.calls.some((args) => args[5] === 'highpass')).toBe(true);
  });
});
