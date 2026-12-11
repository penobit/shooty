// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { DEFAULT_MAP } from '../maps/definitions.ts';
import { joinRoom, listRooms } from './session.ts';

vi.mock('../world/spawn.ts', () => ({ findRandomSpawn: vi.fn() }));
vi.mock('../systems/weapon-drops.ts', () => ({
  getWeaponDropPositionAt: vi.fn(),
  hasWeaponDropLineOfSight: vi.fn(),
  pointsAtWeaponDrop: vi.fn(),
}));

afterEach(() => vi.unstubAllGlobals());

it('rejects malformed room codes before opening a peer', async () => {
  await expect(joinRoom('internet', 'Player', 'A!')).rejects.toThrow(
    'Room code must be 4 letters/digits',
  );
});

it('skips room listing for internet games', async () => {
  const fetcher = vi.fn();
  vi.stubGlobal('fetch', fetcher);
  await expect(listRooms('internet')).resolves.toEqual([]);
  expect(fetcher).not.toHaveBeenCalled();
});

it('validates LAN room listings and supplies defaults for optional values', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({
      ok: true,
      json: async () => [
        null,
        {},
        {
          code: 'ABCD',
          name: 'Arena',
          players: '3',
          maxPlayers: 8,
          maxScore: 30,
          mode: 'ffa',
          map: 'foundry',
          camera: 'free',
          phase: 'playing',
        },
        { code: 'WXYZ', name: 'Fallback', players: null, map: 'unknown', phase: 'unknown' },
      ],
    }),
  );
  await expect(listRooms('lan')).resolves.toEqual([
    {
      code: 'ABCD',
      name: 'Arena',
      players: 3,
      maxPlayers: 8,
      maxScore: 30,
      mode: 'ffa',
      map: 'foundry',
      camera: 'free',
      phase: 'playing',
    },
    {
      code: 'WXYZ',
      name: 'Fallback',
      players: 0,
      maxPlayers: 0,
      maxScore: 0,
      mode: 'tdm',
      map: DEFAULT_MAP,
      camera: 'free',
      phase: 'lobby',
    },
  ]);
});

it('returns an empty list if the LAN service fails or returns invalid data', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false }));
  await expect(listRooms('lan')).resolves.toEqual([]);
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) }));
  await expect(listRooms('lan')).resolves.toEqual([]);
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
  await expect(listRooms('lan')).resolves.toEqual([]);
});
