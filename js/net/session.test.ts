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

it('lists public internet rooms from the same directory, filtered by net', async () => {
  const fetcher = vi.fn().mockResolvedValue({
    ok: true,
    json: async () => [
      { code: 'NETA', name: 'Online', phase: 'lobby', net: 'internet', visibility: 'public' },
      { code: 'LANA', name: 'Local', phase: 'lobby', net: 'lan' },
      { code: 'PRIV', name: 'Hidden', phase: 'lobby', net: 'internet', visibility: 'private' },
      { code: 'BADN', name: 'Bad', phase: 'lobby', net: 'mars' },
    ],
  });
  vi.stubGlobal('fetch', fetcher);
  const rooms = await listRooms('internet');
  expect(fetcher).toHaveBeenCalledWith('/lan/rooms?net=internet');
  expect(rooms.map((r) => r.code)).toEqual(['NETA']);
  expect(rooms[0]).toMatchObject({ net: 'internet', visibility: 'public' });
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
      net: 'lan',
      visibility: 'public',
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
      net: 'lan',
      visibility: 'public',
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
