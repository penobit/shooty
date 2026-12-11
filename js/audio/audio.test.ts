import { beforeAll, describe, expect, it, vi } from 'vitest';

const audio = vi.hoisted(() => {
  const param = () => ({
    value: 0,
    setValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
  });
  const node = () => ({
    connect: vi.fn(),
    start: vi.fn(),
    stop: vi.fn(),
    type: '',
    frequency: param(),
    gain: param(),
    delayTime: param(),
    buffer: null,
  });
  const ctx = {
    state: 'suspended',
    currentTime: 3,
    sampleRate: 10,
    destination: {},
    resume: vi.fn(),
    createOscillator: vi.fn(node),
    createGain: vi.fn(node),
    createBufferSource: vi.fn(node),
    createBiquadFilter: vi.fn(node),
    createDelay: vi.fn(node),
    createStereoPanner: vi.fn(() => ({ connect: vi.fn(), pan: param() })),
    createPanner: vi.fn(() => ({
      connect: vi.fn(),
      panningModel: '',
      distanceModel: '',
      refDistance: 0,
      maxDistance: 0,
      rolloffFactor: 0,
      positionX: param(),
      positionY: param(),
      positionZ: param(),
    })),
    createBuffer: vi.fn((_channels: number, size: number) => ({
      getChannelData: () => new Float32Array(size),
    })),
  };
  return { ctx };
});

beforeAll(() => {
  vi.stubGlobal('window', {
    AudioContext: class {
      constructor() {
        return audio.ctx;
      }
    },
  });
});

describe('audio synthesis', () => {
  it('starts and stops tones with optional decay', async () => {
    const { playTone } = await import('./audio.ts');
    playTone(440, 0.2);
    expect(audio.ctx.resume).toHaveBeenCalled();
    expect(audio.ctx.createOscillator).toHaveBeenCalledOnce();
    expect(audio.ctx.createOscillator.mock.results[0]!.value.stop).toHaveBeenCalledWith(3.2);
    playTone(220, 0.1, 'sine', 0.2, false);
    expect(
      audio.ctx.createGain.mock.results[1]!.value.gain.exponentialRampToValueAtTime,
    ).not.toHaveBeenCalled();
  });

  it('fills and plays a filtered noise buffer', async () => {
    const { playNoise } = await import('./audio.ts');
    playNoise(0.5, 0.2, 800);
    expect(audio.ctx.createBuffer).toHaveBeenCalledWith(1, 5, 10);
    expect(audio.ctx.createBiquadFilter.mock.results[0]!.value.frequency.value).toBe(800);
    expect(audio.ctx.createBufferSource.mock.results[0]!.value.stop).toHaveBeenCalledWith(3.5);
    expect(audio.ctx.createBiquadFilter.mock.results[0]!.value.type).toBe('lowpass');
    playNoise(0.1, 0.2, 5000, undefined, 60, 'highpass');
    expect(audio.ctx.createBiquadFilter.mock.results[1]!.value.type).toBe('highpass');
  });

  it('synthesizes gunshot layers and optional echo using a cached noise buffer', async () => {
    const { playGunshot } = await import('./audio.ts');
    const options = {
      tail: 0.2,
      volume: 0.4,
      bodyFreq: 4500,
      thumpStart: 200,
      thumpEnd: 50,
      crack: 0.9,
    };
    playGunshot(options);
    playGunshot({ ...options, echo: true });
    expect(audio.ctx.createDelay).toHaveBeenCalledOnce();
    expect(audio.ctx.createBuffer).toHaveBeenCalledTimes(1);
    expect(audio.ctx.createBufferSource).toHaveBeenCalledTimes(4);
  });

  it('spatializes sounds with an HRTF panner at the listener-space position', async () => {
    const { playTone, playNoise, playGunshot } = await import('./audio.ts');
    audio.ctx.createPanner.mockClear();
    playTone(440, 0.1, 'square', 0.15, true, { x: -2, y: 0.5, z: 3 });
    playNoise(0.1, 0.2, 800, { x: 4, y: 1, z: -5 });
    playGunshot({
      tail: 0.1,
      volume: 0.2,
      bodyFreq: 3000,
      thumpStart: 200,
      thumpEnd: 50,
      crack: 0.5,
      position: { x: 0, y: 0, z: 6 },
    });
    const panners = audio.ctx.createPanner.mock.results.map((r) => r.value);
    expect(panners).toHaveLength(3);
    expect(panners.map((p) => p.panningModel)).toEqual(['HRTF', 'HRTF', 'HRTF']);
    expect(panners.map((p) => p.positionX.value)).toEqual([-2, 4, 0]);
    expect(panners.map((p) => p.positionY.value)).toEqual([0.5, 1, 0]);
    expect(panners.map((p) => p.positionZ.value)).toEqual([3, -5, 6]);
    expect(panners.map((p) => p.maxDistance)).toEqual([60, 60, 60]);
    for (const panner of panners)
      expect(panner.connect).toHaveBeenCalledWith(audio.ctx.destination);
  });

  it('lets callers widen the panner range when they scale volume themselves', async () => {
    const { playNoise } = await import('./audio.ts');
    audio.ctx.createPanner.mockClear();
    playNoise(0.1, 0.08, 350, { x: 0, y: 0, z: 40 }, 1000);
    expect(audio.ctx.createPanner.mock.results[0]!.value.maxDistance).toBe(1000);
  });

  it('falls back to a stereo panner when HRTF is unavailable', async () => {
    const { playNoise } = await import('./audio.ts');
    const original = audio.ctx.createPanner;
    audio.ctx.createPanner = undefined as unknown as typeof original;
    audio.ctx.createStereoPanner.mockClear();
    playNoise(0.1, 0.2, 800, { x: -3, y: 1, z: 4 });
    const panner = audio.ctx.createStereoPanner.mock.results[0]!.value;
    expect(panner.pan.value).toBeCloseTo(-0.6);
    audio.ctx.createPanner = original;
  });

  it('uses the WebKit audio constructor and skips resume when already running', async () => {
    vi.resetModules();
    audio.ctx.state = 'running';
    audio.ctx.resume.mockClear();
    vi.stubGlobal('window', {
      webkitAudioContext: class {
        constructor() {
          return audio.ctx;
        }
      },
    });
    const { playTone, playNoise, playGunshot } = await import('./audio.ts');
    playTone(440, 0.1);
    playNoise(0.1);
    playGunshot({
      tail: 0.1,
      volume: 0.2,
      bodyFreq: 3000,
      thumpStart: 200,
      thumpEnd: 50,
      crack: 0.5,
    });
    expect(audio.ctx.resume).not.toHaveBeenCalled();
  });
});
