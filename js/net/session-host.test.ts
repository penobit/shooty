// @vitest-environment jsdom
import { EventEmitter } from 'node:events';
import { afterEach, expect, it, vi } from 'vitest';
import type { LobbyState, PoseState, RoomConfig, WeaponPose } from './protocol.ts';
import { createRoom, joinRoom } from './session.ts';
import type { Host } from './host.ts';
import { NetError } from './transport.ts';
import { findRandomSpawn } from '../world/spawn.ts';
import {
  getWeaponDropPositionAt,
  hasWeaponDropLineOfSight,
  pointsAtWeaponDrop,
} from '../systems/weapon-drops.ts';

vi.mock('../world/spawn.ts', () => ({
  findRandomSpawn: vi.fn(() => ({ x: 1, y: 0, z: 2, yaw: 0 })),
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

const fake = vi.hoisted(() => ({
  peer: null as unknown,
  errors: [] as unknown[],
}));

vi.mock('./transport.ts', () => ({
  createPeer: vi.fn(() => fake.peer),
  waitPeerOpen: vi.fn(async () => {
    if (fake.errors.length) throw fake.errors.shift();
    return (fake.peer as FakePeer | null)?.id;
  }),
  waitConnOpen: vi.fn(async () => undefined),
  describePeerError: (e: unknown) => new Error(e instanceof Error ? e.message : 'Connection error'),
  NET_TIMEOUT_MS: 10000,
  NetError: class NetError extends Error {
    readonly kind: string;
    constructor(message: string, kind: string) {
      super(message);
      this.name = 'NetError';
      this.kind = kind;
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
const pose: PoseState = {
  x: 0,
  y: 0,
  z: 0,
  yaw: 0,
  pitch: 0,
  moving: false,
  sprinting: false,
  crouched: false,
  prone: false,
  sliding: false,
  weapon: 'pistol',
};
const weapons: WeaponPose = {
  revision: 0,
  loadout: { kit: 'assault', primary: 'ar', secondary: 'pistol' },
  ammo: [12, 35],
};
const lobby: LobbyState = { config, players: [], scores: [0, 0], phase: 'lobby' };

const peer = (): FakePeer => fake.peer as FakePeer;

afterEach(() => {
  fake.peer = null;
  fake.errors = [];
  vi.useRealTimers();
  vi.clearAllMocks();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('publishes LAN rooms on creation, lobby changes, and heartbeats, then deletes on leave', async () => {
  vi.useFakeTimers();
  fake.peer = new FakePeer();
  const fetcher = vi.fn().mockResolvedValue({ ok: true });
  vi.stubGlobal('fetch', fetcher);

  const session = await createRoom('lan', 'Host', config);
  expect(fetcher).toHaveBeenCalledWith(
    `/lan/rooms/${session.code}`,
    expect.objectContaining({ method: 'PUT', keepalive: true }),
  );

  session.setTeam(1);
  await vi.advanceTimersByTimeAsync(0);
  const puts = fetcher.mock.calls.filter(([, init]) => init?.method === 'PUT').length;
  expect(puts).toBeGreaterThanOrEqual(2);

  fetcher.mockRejectedValueOnce(new Error('offline'));
  await vi.advanceTimersByTimeAsync(3000);

  fetcher.mockRejectedValueOnce(new Error('offline'));
  expect(session.lobby.phase).toBe('lobby');
  session.leave();
  expect(fetcher).toHaveBeenCalledWith(`/lan/rooms/${session.code}`, {
    method: 'DELETE',
    keepalive: true,
  });
  const calls = fetcher.mock.calls.length;
  await vi.advanceTimersByTimeAsync(6000);
  expect(fetcher.mock.calls.length).toBe(calls);
  await (session as unknown as { publish(): Promise<void> }).publish();
  expect(fetcher.mock.calls.length).toBe(calls);
  session.leave();
  expect(peer().destroy).toHaveBeenCalledOnce();
});

it('wires peer lifecycle events and accepts, registers, and removes connections', async () => {
  fake.peer = new FakePeer();
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  const session = await createRoom('internet', 'Host', config);
  const closed = vi.fn();
  session.on('closed', closed);

  const early = new FakeConnection();
  early.open = false;
  peer().emit('connection', early);
  early.emit('data', { t: 'join', name: 'Early' });
  early.emit('close');
  early.emit('error');
  early.open = true;
  early.emit('open');
  early.emit('data', { t: 'join', name: 'Early', team: 1 });
  expect(early.send).toHaveBeenCalled();
  early.emit('open');

  const throwing = new FakeConnection();
  throwing.open = true;
  throwing.close = vi.fn(() => {
    throw new Error('close failed');
  });
  peer().emit('connection', throwing);
  throwing.emit('data', { t: 'join', name: 'Throwing' });

  const normal = new FakeConnection();
  normal.open = true;
  peer().emit('connection', normal);
  normal.emit('data', { t: 'join', name: 'Normal' });

  early.open = false;
  session.startMatch();
  expect(early.send).not.toHaveBeenCalledWith(expect.objectContaining({ t: 'start' }));
  early.open = true;
  (session as unknown as { host: { broadcastLobby(): void } }).host.broadcastLobby();
  expect(early.send).toHaveBeenCalledWith(expect.objectContaining({ t: 'lobby' }));

  early.emit('data', { t: 'pose', s: pose, weapons });
  early.emit('data', { t: 'weaponAction', revision: 0, targetId: null, automatic: false });
  early.emit('data', { t: 'shot', weapon: 'pistol', ox: 0, oy: 0, oz: 0, dx: 0, dy: 0, dz: 1 });
  early.emit('data', { t: 'hit', target: 'guest', damage: 5 });
  early.emit('data', { t: 'ping', target: { kind: 'place', x: 1, y: 0, z: 1 } });
  early.emit('data', { t: 'join', name: 'Duplicate' });
  early.emit('data', { t: 'start' });
  early.emit('data', null);

  normal.emit('close');
  normal.emit('error');

  peer().emit('disconnected');
  expect(peer().reconnect).toHaveBeenCalledOnce();
  peer().destroyed = true;
  peer().emit('disconnected');
  expect(peer().reconnect).toHaveBeenCalledOnce();

  peer().emit('error', new Error('peer failed'));
  expect(warn).toHaveBeenCalledWith('[host] peer error', 'peer failed');

  peer().emit('close');
  expect(closed).toHaveBeenCalledWith('Connection lost');

  session.leave();
  peer().emit('close');
  peer().emit('disconnected');
  expect(closed).toHaveBeenCalledOnce();
  expect(peer().destroy).toHaveBeenCalledOnce();
  warn.mockRestore();
});

it('falls back to A when random room code characters are out of range', async () => {
  fake.peer = new FakePeer();
  vi.spyOn(Math, 'random').mockReturnValue(1);
  const session = await createRoom('internet', 'Host', config);
  expect(session.code).toBe('AAAA');
  session.leave();
});

it('retries unavailable room codes and surfaces other create failures', async () => {
  fake.peer = new FakePeer();
  fake.errors = [
    new NetError('in use', 'unavailable-id'),
    new NetError('in use', 'unavailable-id'),
  ];
  const session = await createRoom('internet', 'Host', config);
  expect(session.isHost).toBe(true);
  expect(peer().destroy).toHaveBeenCalledTimes(2);
  session.leave();

  fake.errors = [new NetError('timed out', 'timeout')];
  await expect(createRoom('internet', 'Host', config)).rejects.toThrow('timed out');

  fake.errors = ['not an error'];
  await expect(createRoom('internet', 'Host', config)).rejects.toThrow('Could not create room');

  fake.errors = Array.from({ length: 5 }, () => new NetError('in use', 'unavailable-id'));
  await expect(createRoom('internet', 'Host', config)).rejects.toThrow('in use');
});

it('drives host callbacks for spawns, weapon drops, visibility, and targeting', async () => {
  fake.peer = new FakePeer();
  const session = await createRoom('internet', 'Host', config);
  const host = (session as unknown as { host: Host }).host;
  host.addBot(1);

  session.sendWeaponAction(0, { targetId: null, automatic: false });
  session.sendShot({ weapon: 'pistol', ox: 0, oy: 0, oz: 0, dx: 0, dy: 0, dz: 1 });
  session.sendHit(session.myId, 10);
  session.sendPing({ kind: 'place', x: 0, y: 0, z: 0 });
  session.startMatch();
  session.sendPose(pose, weapons);
  session.sendWeaponAction(0, { targetId: null, automatic: false });
  session.sendShot({ weapon: 'pistol', ox: 0, oy: 0, oz: 0, dx: 0, dy: 0, dz: 1 });
  session.sendHit(session.myId, 10);
  session.sendPing({ kind: 'place', x: 0, y: 0, z: 0 });

  expect(findRandomSpawn).toHaveBeenCalled();
  expect(getWeaponDropPositionAt).toHaveBeenCalled();

  const drop = (host as unknown as { weaponDrops: Map<number, { id: number }> }).weaponDrops;
  const dropId = [...drop.keys()][0];
  expect(dropId).toBeDefined();

  vi.mocked(pointsAtWeaponDrop).mockReturnValueOnce(false);
  session.sendWeaponAction(1, { targetId: dropId!, automatic: false });
  expect(hasWeaponDropLineOfSight).toHaveBeenCalled();

  session.sendWeaponAction(1, { targetId: dropId!, automatic: false });
  expect(pointsAtWeaponDrop).toHaveBeenCalled();
  session.leave();
});

it('joins a room and gates client actions on the match lifecycle', async () => {
  const peerInstance = new FakePeer();
  fake.peer = peerInstance;
  const pending = joinRoom('internet', 'Guest', 'abcd');
  await vi.waitFor(() =>
    expect(peerInstance.connection.send).toHaveBeenCalledWith({ t: 'join', name: 'Guest' }),
  );
  peerInstance.connection.emit('data', { t: 'welcome', you: 'guest', lobby });
  const session = await pending;

  const updates = vi.fn();
  session.on('lobby', updates);
  expect(session.myId).toBe('guest');
  expect(session.code).toBe('ABCD');
  expect(session.lobby).toEqual(lobby);
  session.setTeam(0);
  session.startMatch();
  session.sendPose(pose, weapons);
  session.sendWeaponAction(0, { targetId: null, automatic: false });
  session.sendShot({ weapon: 'pistol', ox: 0, oy: 0, oz: 0, dx: 0, dy: 0, dz: 1 });
  session.sendHit('host', 10);
  session.sendPing({ kind: 'enemy', id: 'host' });

  peerInstance.connection.emit('data', { t: 'lobby', lobby: { ...lobby, phase: 'playing' } });
  expect(updates).toHaveBeenCalled();
  peerInstance.connection.emit('data', { t: 'start' });

  session.sendPose(pose, weapons);
  session.sendWeaponAction(1, { targetId: null, automatic: false });
  session.sendShot({ weapon: 'pistol', ox: 0, oy: 0, oz: 0, dx: 0, dy: 0, dz: 1 });
  session.sendHit('host', 10);
  session.sendPing({ kind: 'enemy', id: 'host' });
  expect(peerInstance.connection.send).toHaveBeenCalledWith({ t: 'pose', s: pose, weapons });

  peerInstance.connection.emit('data', { t: 'end', winner: 0, scores: [5, 0] });
  const sent = peerInstance.connection.send.mock.calls.length;
  session.sendPose(pose, weapons);
  expect(peerInstance.connection.send).toHaveBeenCalledTimes(sent);

  session.leave();
  expect(peerInstance.destroy).toHaveBeenCalled();
});
