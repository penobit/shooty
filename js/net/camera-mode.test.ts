import { describe, expect, it } from 'vitest';
import { Host } from './host.ts';
import { parseLobby } from './validate.ts';
import type { RoomConfig } from './protocol.ts';

const base = { name: 'Room', mode: 'tdm', maxScore: 5, maxPlayers: 4, map: 'foundry' } as const;

function host(camera: RoomConfig['camera']): Host {
  return new Host('host', 'Host', { ...base, camera }, { manualPoseFlush: true });
}

describe('room camera mode', () => {
  it('keeps the camera mode chosen by the room creator', () => {
    expect(host('free').lobby.config.camera).toBe('free');
    expect(host('tpp').lobby.config.camera).toBe('tpp');
    expect(host('fpp').lobby.config.camera).toBe('fpp');
  });

  it('falls back to free for invalid values from untrusted input', () => {
    const h = new Host(
      'host',
      'Host',
      { ...base, camera: 'sideways' as RoomConfig['camera'] },
      { manualPoseFlush: true },
    );
    expect(h.lobby.config.camera).toBe('free');
  });

  it('parses and defaults the camera mode in lobby messages', () => {
    const raw = { config: { ...base, camera: 'tpp' }, players: [], scores: [0, 0], phase: 'lobby' };
    expect(parseLobby(raw)?.config.camera).toBe('tpp');
    expect(parseLobby({ ...raw, config: { ...base, camera: 'bad' } })?.config.camera).toBe('free');
    expect(parseLobby({ ...raw, config: base })?.config.camera).toBe('free');
  });
});
