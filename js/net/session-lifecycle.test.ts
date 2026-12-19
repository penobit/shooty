// @vitest-environment jsdom
import { EventEmitter } from 'node:events';
import { afterEach, expect, it, vi } from 'vitest';
import type { LobbyState, PoseState, WeaponPose } from './protocol.ts';
import { createRoom, joinRoom } from './session.ts';

vi.mock('../world/spawn.ts', () => ({
  findRandomSpawn: vi.fn(() => ({ x: 0, y: 0, z: 0, yaw: 0 })),
  findTeamSpawn: vi.fn(() => null),
}));
vi.mock('../systems/weapon-drops.ts', () => ({
  getWeaponDropPositionAt: vi.fn(),
  hasWeaponDropLineOfSight: vi.fn(),
  pointsAtWeaponDrop: vi.fn(),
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

const fake = vi.hoisted(() => ({ peer: null as FakePeer | null }));
vi.mock('./transport.ts', () => ({
  createPeer: vi.fn(() => fake.peer),
  waitPeerOpen: vi.fn(async () => fake.peer?.id),
  waitConnOpen: vi.fn(async () => undefined),
  describePeerError: (error: Error) => error,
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

const config = {
  name: 'Arena',
  mode: 'tdm' as const,
  maxScore: 5,
  maxPlayers: 4,
  map: 'foundry' as const,
  camera: 'free' as const,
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
  ammo: [12, 24],
};

afterEach(() => {
  fake.peer = null;
  vi.clearAllMocks();
});

it('creates a host room and applies host actions only while playing', async () => {
  fake.peer = new FakePeer();
  const session = await createRoom('internet', 'Host', config);
  expect(session.isHost).toBe(true);
  expect(session.code).toHaveLength(4);
  expect(session.myId).toBe('tfps-ABCD');
  session.addBot?.(1);
  session.setTeam(0);
  session.sendPose(pose, weapons);
  session.startMatch();
  expect(session.lobby.phase).toBe('playing');
  session.sendPose(pose, weapons);
  session.sendPing({ kind: 'place', x: 1, y: 0, z: 1 });
  session.leave();
  session.leave();
  expect(fake.peer.destroy).toHaveBeenCalledOnce();
});

it('joins a normalized room and sends actions only during a match', async () => {
  fake.peer = new FakePeer();
  const pending = joinRoom('internet', 'Guest', ' abcd ');
  await vi.waitFor(() =>
    expect(fake.peer?.connection.send).toHaveBeenCalledWith({ t: 'join', name: 'Guest' }),
  );
  const lobby: LobbyState = { config, players: [], scores: [0, 0], phase: 'lobby' };
  fake.peer.connection.emit('data', { t: 'welcome', you: 'guest', lobby });
  const session = await pending;
  expect(session.isHost).toBe(false);
  expect(session.code).toBe('ABCD');
  session.setTeam(1);
  session.sendPose(pose, weapons);
  expect(fake.peer.connection.send).toHaveBeenCalledTimes(2);
  fake.peer.connection.emit('data', { t: 'start' });
  session.sendPose(pose, weapons);
  session.sendHit('host', 20);
  session.sendPing({ kind: 'place', x: 1, y: 0, z: 2 });
  expect(fake.peer.connection.send).toHaveBeenCalledWith({ t: 'pose', s: pose, weapons });
  expect(fake.peer.connection.send).toHaveBeenCalledWith({ t: 'hit', target: 'host', damage: 20 });
  fake.peer.connection.emit('data', { t: 'end', winner: 0, scores: [5, 0] });
  const count = fake.peer.connection.send.mock.calls.length;
  session.sendPose(pose, weapons);
  expect(fake.peer.connection.send).toHaveBeenCalledTimes(count);
  session.leave();
});

it('routes hold actions and plates through the host and client sessions', async () => {
  fake.peer = new FakePeer();
  const host = await createRoom('internet', 'Host', { ...config, mode: 'bomb', map: 'downtown' });
  host.addBot?.(1);
  expect(host.lobby.config.mode).toBe('bomb');
  const vitals = vi.fn();
  host.on('vitals', vitals);
  host.sendPlate(); // lobby: ignored
  host.sendActionStart('plant');
  expect(vitals).not.toHaveBeenCalled();
  host.startMatch();
  expect(host.lobby.round?.sites.map((s) => s.id)).toEqual(['A', 'B']);
  expect(host.lobby.round?.sites[0]).toMatchObject({ x: 15, z: 13 });
  vitals.mockClear();
  host.sendPlate();
  expect(vitals).toHaveBeenCalledWith({ t: 'vitals', hp: 100, armor: 100, plates: 2 });
  host.sendActionStart('revive', 'nobody');
  host.sendActionCancel();
  host.leave();

  fake.peer = new FakePeer();
  const pending = joinRoom('internet', 'Guest', 'ABCD');
  await vi.waitFor(() => expect(fake.peer?.connection.send).toHaveBeenCalled());
  const lobby: LobbyState = { config, players: [], scores: [0, 0], phase: 'lobby' };
  fake.peer.connection.emit('data', { t: 'welcome', you: 'guest', lobby });
  const session = await pending;
  session.sendPlate();
  expect(fake.peer.connection.send).toHaveBeenCalledTimes(1);
  fake.peer.connection.emit('data', { t: 'start' });
  session.sendActionStart('revive', 'mate');
  session.sendActionStart('plant');
  session.sendActionCancel();
  session.sendPlate();
  const sent = fake.peer.connection.send.mock.calls.map((call: unknown[]) => call[0]);
  expect(sent.slice(1)).toEqual([
    { t: 'actionStart', kind: 'revive', target: 'mate' },
    { t: 'actionStart', kind: 'plant' },
    { t: 'actionCancel' },
    { t: 'plate' },
  ]);
  session.leave();
});
