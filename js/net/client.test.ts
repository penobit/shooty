import { EventEmitter } from 'node:events';
import { afterEach, expect, it, vi } from 'vitest';
import type { LobbyState } from './protocol.ts';
import { Client } from './client.ts';
import { createPeer, NET_TIMEOUT_MS, waitPeerOpen } from './transport.ts';

class FakeConnection extends EventEmitter {
  open = true;
  send = vi.fn();
  close = vi.fn(() => this.emit('close'));
}

class FakePeer extends EventEmitter {
  id = 'temporary-id';
  destroyed = false;
  connection = new FakeConnection();
  connect = vi.fn(() => this.connection);
  reconnect = vi.fn();
  destroy = vi.fn(() => {
    this.destroyed = true;
  });
}

const fake = vi.hoisted(() => ({ peer: null as FakePeer | null }));
vi.mock('./transport.ts', () => ({
  createPeer: vi.fn(() => fake.peer),
  waitPeerOpen: vi.fn(async () => 'temporary-id'),
  waitConnOpen: vi.fn(async () => undefined),
  describePeerError: (error: { message?: string }) => ({ message: error.message ?? 'Peer error' }),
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

const lobby: LobbyState = {
  config: {
    name: 'Arena',
    mode: 'tdm',
    maxScore: 5,
    maxPlayers: 4,
    map: 'foundry',
    camera: 'free',
  },
  players: [],
  scores: [0, 0],
  phase: 'lobby',
};

afterEach(() => {
  fake.peer = null;
  vi.useRealTimers();
  vi.clearAllMocks();
});

async function connectedClient(peer: FakePeer): Promise<Client> {
  fake.peer = peer;
  const client = new Client('internet', 'ABCD');
  const pending = client.connect('Alice');
  await vi.waitFor(() => expect(peer.connection.send).toHaveBeenCalled());
  peer.connection.emit('data', { t: 'welcome', you: 'alice-id', lobby });
  await pending;
  return client;
}

it('joins the host, emits lobby updates, and routes game events', async () => {
  const peer = new FakePeer();
  fake.peer = peer;
  const client = new Client('internet', 'ABCD');
  const onLobby = vi.fn();
  const onStart = vi.fn();
  const onPoses = vi.fn();
  client.events.on('lobby', onLobby);
  client.events.on('start', onStart);
  client.events.on('poses', onPoses);
  const pending = client.connect('Alice', 1);
  await vi.waitFor(() =>
    expect(peer.connection.send).toHaveBeenCalledWith({ t: 'join', name: 'Alice', team: 1 }),
  );
  expect(createPeer).toHaveBeenCalledWith('internet');
  expect(peer.connect).toHaveBeenCalledWith('tfps-ABCD', { serialization: 'json', reliable: true });
  peer.connection.emit('data', { t: 'welcome', you: 'alice-id', lobby });
  await pending;
  expect(client.myId).toBe('alice-id');
  expect(onLobby).toHaveBeenCalledWith(lobby);
  peer.connection.emit('data', { t: 'start' });
  expect(onStart).toHaveBeenCalledOnce();
  expect(client.lobby.phase).toBe('playing');
  peer.connection.emit('data', { t: 'poses', poses: {} });
  expect(onPoses).toHaveBeenCalledWith({});
  peer.connection.emit('data', { t: 'invalid' });
  client.send({ t: 'setTeam', team: 0 });
  expect(peer.connection.send).toHaveBeenCalledWith({ t: 'setTeam', team: 0 });
  client.leave();
  expect(peer.destroy).toHaveBeenCalledOnce();
});

it('rejects a host refusal and destroys the peer', async () => {
  const peer = new FakePeer();
  fake.peer = peer;
  const client = new Client('lan', 'ABCD');
  const pending = client.connect('Alice');
  await vi.waitFor(() =>
    expect(peer.connection.send).toHaveBeenCalledWith({ t: 'join', name: 'Alice' }),
  );
  peer.connection.emit('data', { t: 'reject', reason: 'Room full' });
  await expect(pending).rejects.toThrow('Room full');
  expect(peer.destroy).toHaveBeenCalledOnce();
});

it('emits closed once when an active connection fails', async () => {
  const peer = new FakePeer();
  fake.peer = peer;
  const client = new Client('internet', 'ABCD');
  const closed = vi.fn();
  client.events.on('closed', closed);
  const pending = client.connect('Alice');
  await vi.waitFor(() => expect(peer.connection.send).toHaveBeenCalled());
  peer.connection.emit('data', { t: 'welcome', you: 'alice-id', lobby });
  await pending;
  peer.connection.emit('close');
  peer.emit('error', { message: 'Network failed' });
  expect(closed).toHaveBeenCalledOnce();
  expect(closed).toHaveBeenCalledWith('Host left the room');
});

it('forwards validated match messages to matching listeners', async () => {
  const peer = new FakePeer();
  fake.peer = peer;
  const client = new Client('internet', 'ABCD');
  const events = {
    damage: vi.fn(),
    kill: vi.fn(),
    ping: vi.fn(),
    end: vi.fn(),
    respawn: vi.fn(),
    weaponDrops: vi.fn(),
    weaponAction: vi.fn(),
    shot: vi.fn(),
  };
  for (const key of Object.keys(events) as Array<keyof typeof events>)
    client.events.on(key, events[key]);
  const pending = client.connect('Alice');
  await vi.waitFor(() => expect(peer.connection.send).toHaveBeenCalled());
  peer.connection.emit('data', { t: 'welcome', you: 'alice-id', lobby });
  await pending;
  const messages = [
    { t: 'damage', target: 'alice-id', attacker: 'bob', hp: 50, zoneKill: false },
    { t: 'kill', victim: 'bob', killer: 'alice-id', scores: [1, 0] },
    { t: 'ping', player: 'bob', target: { kind: 'place', x: 1, y: 0, z: 2 } },
    { t: 'end', winner: 0, scores: [5, 0] },
    { t: 'respawn', id: 'bob', x: 1, y: 0, z: 2, yaw: 0, weaponRevision: 0 },
    { t: 'weaponDrops', drops: [] },
    { t: 'weaponAction', revision: 1, change: null },
    { t: 'shot', id: 'bob', weapon: 'pistol', ox: 0, oy: 0, oz: 0, dx: 0, dy: 0, dz: -1 },
  ];
  for (const message of messages) peer.connection.emit('data', message);
  for (const listener of Object.values(events)) expect(listener).toHaveBeenCalledOnce();
});

it('reconnects the signalling channel while active and closes once on failures', async () => {
  const peer = new FakePeer();
  const client = await connectedClient(peer);
  const closed = vi.fn();
  client.events.on('closed', closed);

  peer.emit('disconnected');
  expect(peer.reconnect).toHaveBeenCalledOnce();
  peer.destroyed = true;
  peer.emit('disconnected');
  expect(peer.reconnect).toHaveBeenCalledOnce();

  peer.emit('error', { message: 'Network failed' });
  expect(closed).toHaveBeenCalledWith('Network failed');
  expect(peer.destroy).toHaveBeenCalled();
});

it('reports connection errors and late rejections as closed', async () => {
  const peer = new FakePeer();
  const client = await connectedClient(peer);
  const closed = vi.fn();
  client.events.on('closed', closed);

  peer.connection.emit('error', new Error('Data channel broke'));
  expect(closed).toHaveBeenCalledWith('Data channel broke');
});

it('ignores peer errors when the data connection is already closed', async () => {
  const peer = new FakePeer();
  const client = await connectedClient(peer);
  const closed = vi.fn();
  client.events.on('closed', closed);
  peer.connection.open = false;
  peer.emit('error', { message: 'late error' });
  expect(closed).not.toHaveBeenCalled();
});

it('closes on a rejection that arrives after joining', async () => {
  const peer = new FakePeer();
  const client = await connectedClient(peer);
  const closed = vi.fn();
  client.events.on('closed', closed);
  peer.connection.emit('data', { t: 'reject', reason: 'Room closed' });
  expect(closed).toHaveBeenCalledWith('Room closed');
});

it('keeps the lobby in sync from late lobby messages', async () => {
  const peer = new FakePeer();
  const client = await connectedClient(peer);
  const onLobby = vi.fn();
  client.events.on('lobby', onLobby);
  const playing = { ...lobby, phase: 'playing' as const };
  peer.connection.emit('data', { t: 'lobby', lobby: playing });
  expect(client.lobby).toEqual(playing);
  expect(onLobby).toHaveBeenCalledWith(playing);
});

it('ignores sends without an open connection and logs transport failures', async () => {
  const offline = new Client('internet', 'ABCD');
  offline.send({ t: 'setTeam', team: 0 });

  const peer = new FakePeer();
  const client = await connectedClient(peer);
  peer.connection.open = false;
  client.send({ t: 'setTeam', team: 1 });
  expect(peer.connection.send).toHaveBeenCalledTimes(1);

  peer.connection.open = true;
  const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  peer.connection.send.mockImplementation(() => {
    throw new Error('broken');
  });
  client.send({ t: 'setTeam', team: 1 });
  expect(error).toHaveBeenCalledWith('[client] send failed', expect.any(Error));
  error.mockRestore();
});

it('times out waiting for the host welcome and destroys the peer', async () => {
  vi.useFakeTimers();
  const peer = new FakePeer();
  fake.peer = peer;
  const client = new Client('internet', 'ABCD');
  const pending = client.connect('Alice');
  const assertion = expect(pending).rejects.toThrow('Host did not respond');
  await vi.advanceTimersByTimeAsync(0);
  expect(peer.connection.send).toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(NET_TIMEOUT_MS);
  await assertion;
  expect(peer.destroy).toHaveBeenCalled();
});

it('wraps non-error connection failures', async () => {
  const peer = new FakePeer();
  fake.peer = peer;
  vi.mocked(waitPeerOpen).mockRejectedValueOnce('offline');
  const client = new Client('internet', 'ABCD');
  await expect(client.connect('Alice')).rejects.toThrow('Connection failed');
  expect(peer.destroy).toHaveBeenCalled();
});

it('forwards vitals, knock-down, revive, and round messages', async () => {
  const peer = new FakePeer();
  const client = await connectedClient(peer);
  const events = {
    vitals: vi.fn(),
    downed: vi.fn(),
    revive: vi.fn(),
    revived: vi.fn(),
    round: vi.fn(),
  };
  client.events.on('vitals', events.vitals);
  client.events.on('downed', events.downed);
  client.events.on('revive', events.revive);
  client.events.on('revived', events.revived);
  client.events.on('round', events.round);
  const round = {
    round: 2,
    attackers: 1,
    phase: 'live',
    remainingMs: 1000,
    wins: [1, 0],
    sites: [{ id: 'A', x: 1, z: 2, radius: 4 }],
    bomb: null,
    action: null,
    winner: null,
    reason: null,
  };
  peer.connection.emit('data', { t: 'vitals', hp: 50, armor: 20, plates: 1 });
  peer.connection.emit('data', { t: 'downed', victim: 'a', attacker: 'b', bleedMs: 30000 });
  peer.connection.emit('data', { t: 'revive', target: 'a', reviver: null, remainingMs: 2000 });
  peer.connection.emit('data', { t: 'revived', target: 'a', reviver: 'c', hp: 50 });
  peer.connection.emit('data', { t: 'round', round });
  expect(events.vitals).toHaveBeenCalledWith({ t: 'vitals', hp: 50, armor: 20, plates: 1 });
  expect(events.downed).toHaveBeenCalledWith({
    t: 'downed',
    victim: 'a',
    attacker: 'b',
    bleedMs: 30000,
  });
  expect(events.revive).toHaveBeenCalledWith({
    t: 'revive',
    target: 'a',
    reviver: null,
    remainingMs: 2000,
  });
  expect(events.revived).toHaveBeenCalledWith({ t: 'revived', target: 'a', reviver: 'c', hp: 50 });
  expect(events.round).toHaveBeenCalledWith({ t: 'round', round });
  expect(client.lobby.round).toEqual(round);
  client.leave();
});
