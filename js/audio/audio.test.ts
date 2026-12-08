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
    const { playTone } = await import('./audio');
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
    const { playNoise } = await import('./audio');
    playNoise(0.5, 0.2, 800);
    expect(audio.ctx.createBuffer).toHaveBeenCalledWith(1, 5, 10);
    expect(audio.ctx.createBiquadFilter.mock.results[0]!.value.frequency.value).toBe(800);
    expect(audio.ctx.createBufferSource.mock.results[0]!.value.stop).toHaveBeenCalledWith(3.5);
  });

  it('synthesizes gunshot layers and optional echo using a cached noise buffer', async () => {
    const { playGunshot } = await import('./audio');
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
    const { playTone, playNoise, playGunshot } = await import('./audio');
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
