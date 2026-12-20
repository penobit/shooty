import { describe, expect, it } from 'vitest';
import { parseLobby } from './validate.ts';

const base = { name: 'Room', mode: 'tdm', maxScore: 5, maxPlayers: 4, map: 'foundry' } as const;

describe('room camera mode', () => {
  it('parses and defaults the camera mode in lobby messages', () => {
    const raw = { config: { ...base, camera: 'tpp' }, players: [], scores: [0, 0], phase: 'lobby' };
    expect(parseLobby(raw)?.config.camera).toBe('tpp');
    expect(parseLobby({ ...raw, config: { ...base, camera: 'bad' } })?.config.camera).toBe('free');
    expect(parseLobby({ ...raw, config: base })?.config.camera).toBe('free');
  });
});
