// @vitest-environment jsdom
import { EventEmitter } from 'node:events';
import { afterEach, expect, it, vi } from 'vitest';
import type { RoomConfig, RoomListing } from './protocol.ts';
import { createRoom, joinRoom } from './session.ts';

vi.mock('../world/spawn.ts', () => ({
  findRandomSpawn: vi.fn(() => ({ x: 0, y: 0, z: 0, yaw: 0 })),
  findTeamSpawn: vi.fn(() => null),
}));
vi.mock('../systems/weapon-drops.ts', () => ({
  getWeaponDropPositionAt: vi.fn(() => ({ x: 0, y: 0, z: 0, yaw: 0 })),
  hasWeaponDropLineOfSight: vi.fn(() => true),
  pointsAtWeaponDrop: vi.fn(() => true),
}));

class FakeConnection extends EventEmitter {
  open = true;
  peer = 'guest';
  send = vi.fn();
  close = vi.fn();
}
class FakePeer extends EventEmitter {
  id = 'tfps-ABCD';
  destroyed = false;
  connection = new FakeConnection();
  connect = vi.fn(() => this.connection);
  reconnect = vi.fn();
  destroy = vi.fn(() => {
    this.destroyed = true;
  });
}

const fake = vi.hoisted(() => ({ peer: null as unknown }));
vi.mock('./transport.ts', () => ({
  createPeer: vi.fn(() => fake.peer),
  waitPeerOpen: vi.fn(async () => (fake.peer as FakePeer | null)?.id),
  waitConnOpen: vi.fn(async () => undefined),
  describePeerError: (e: unknown) => new Error(e instanceof Error ? e.message : 'error'),
  NET_TIMEOUT_MS: 10000,
  NetError: class NetError extends Error {
    constructor(
      message: string,
      readonly kind: string,
    ) {
      super(message);
    }
  },
}));

const config: RoomConfig = {
  name: 'Arena',
  mode: 'tdm',
  maxScore: 5,
  maxPlayers: 4,
  map: 'foundry',
  camera: 'free',
};

afterEach(() => {
  fake.peer = null;
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

function puts(fetcher: ReturnType<typeof vi.fn>): RoomListing[] {
  return fetcher.mock.calls
    .filter(([, init]) => (init as RequestInit | undefined)?.method === 'PUT')
    .map(([, init]) => JSON.parse((init as RequestInit).body as string) as RoomListing);
}

it('publishes public internet rooms with their net and visibility', async () => {
  vi.useFakeTimers();
  fake.peer = new FakePeer();
  const fetcher = vi.fn().mockResolvedValue({ ok: true });
  vi.stubGlobal('fetch', fetcher);
  const session = await createRoom('internet', 'Host', config);
  await vi.advanceTimersByTimeAsync(3000);
  const sent = puts(fetcher);
  expect(sent.length).toBeGreaterThanOrEqual(2);
  expect(sent[0]).toMatchObject({ code: session.code, net: 'internet', visibility: 'public' });
  session.leave();
  expect(fetcher).toHaveBeenCalledWith(`/lan/rooms/${session.code}`, {
    method: 'DELETE',
    keepalive: true,
  });
});

it('never publishes private rooms', async () => {
  vi.useFakeTimers();
  fake.peer = new FakePeer();
  const fetcher = vi.fn().mockResolvedValue({ ok: true });
  vi.stubGlobal('fetch', fetcher);
  const session = await createRoom('lan', 'Host', { ...config, visibility: 'private' });
  expect(session.lobby.config.visibility).toBe('private');
  session.setTeam(1);
  await vi.advanceTimersByTimeAsync(6000);
  session.leave();
  expect(fetcher).not.toHaveBeenCalled();
});

it('applies the host player ready state and loadout', async () => {
  fake.peer = new FakePeer();
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true }));
  const session = await createRoom('lan', 'Host', config);
  const lobbies: boolean[] = [];
  session.on('lobby', (l) => lobbies.push(l.players[0]?.ready === true));
  session.setReady(true);
  session.setLoadout({ kit: 'recon', primary: 'sniper', secondary: 'pistol' });
  expect(session.lobby.players[0]).toMatchObject({
    ready: true,
    loadout: { kit: 'recon', primary: 'sniper', secondary: 'pistol' },
  });
  expect(lobbies).toContain(true);
  session.setReady(false);
  expect(session.lobby.players[0]?.ready).toBe(false);
  session.leave();
});

it('lets the host return everyone to the lobby after a match', async () => {
  fake.peer = new FakePeer();
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true }));
  const session = await createRoom('lan', 'Host', config);
  session.addBot?.(1);
  session.startMatch();
  expect(session.lobby.phase).toBe('playing');
  session.returnToLobby?.();
  expect(session.lobby.phase).toBe('lobby');
  session.leave();
});

it('sends ready and loadout from clients', async () => {
  fake.peer = new FakePeer();
  const pending = joinRoom('internet', 'Guest', 'ABCD');
  const peer = fake.peer as FakePeer;
  await vi.waitFor(() => expect(peer.connection.send).toHaveBeenCalled());
  peer.connection.emit('data', {
    t: 'welcome',
    you: 'guest',
    lobby: { config, players: [], scores: [0, 0], phase: 'lobby' },
  });
  const session = await pending;
  session.setReady(true);
  session.setLoadout({ kit: 'assault', primary: 'ar', secondary: 'pistol' });
  peer.connection.emit('data', { t: 'start' });
  session.returnToLobby?.();
  expect(peer.connection.send).toHaveBeenCalledWith({ t: 'returnToLobby' });
  expect(peer.connection.send).toHaveBeenCalledWith({ t: 'ready', ready: true });
  expect(peer.connection.send).toHaveBeenCalledWith({
    t: 'loadout',
    loadout: { kit: 'assault', primary: 'ar', secondary: 'pistol' },
  });
  session.leave();
});
