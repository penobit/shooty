// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import type { LobbyState, PoseState, RoomConfig, WeaponPose } from './protocol.ts';
import { joinRoom } from './session.ts';

vi.mock('./transport.ts', async (importOriginal) => {
  const original = await importOriginal<typeof import('./transport.ts')>();
  return { ...original, createPeer: vi.fn().mockRejectedValue(new Error('voice unavailable')) };
});

class FakeSocket {
  static OPEN = 1;
  static current: FakeSocket;
  readyState = FakeSocket.OPEN;
  onopen: (() => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  send = vi.fn();
  close = vi.fn(() => {
    this.readyState = 3;
  });
  constructor(_url: string) {
    FakeSocket.current = this;
  }
  receive(data: object): void {
    this.onmessage?.({ data: JSON.stringify(data) } as MessageEvent);
  }
  game(message: object): void {
    this.receive({ type: 'game', message });
  }
  messages(): unknown[] {
    return this.send.mock.calls.map(([data]) => JSON.parse(data as string));
  }
}
const config: RoomConfig = {
  name: 'Arena',
  mode: 'tdm',
  maxScore: 5,
  maxPlayers: 4,
  map: 'foundry',
  camera: 'free',
};
const lobby: LobbyState = { config, players: [], scores: [0, 0], phase: 'lobby' };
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

afterEach(() => vi.unstubAllGlobals());

it('gates gameplay actions on start, end, and lobby phase changes', async () => {
  vi.stubGlobal('WebSocket', FakeSocket);
  const pending = joinRoom('internet', 'Guest', 'ABCD');
  const socket = FakeSocket.current;
  socket.onopen?.();
  socket.receive({ type: 'joined', id: 'guest', ownerId: 'host', code: 'ABCD' });
  socket.game({ t: 'welcome', you: 'guest', lobby });
  const session = await pending;
  session.setTeam(1);
  session.setReady(true);
  session.sendPose(pose, weapons);
  session.sendPlate();
  expect(socket.messages().slice(1)).toEqual([
    { type: 'game', message: { t: 'setTeam', team: 1 } },
    { type: 'game', message: { t: 'ready', ready: true } },
  ]);
  socket.game({ t: 'start' });
  session.sendPose(pose, weapons);
  session.sendHit('host', 20, true);
  session.sendPing({ kind: 'place', x: 1, y: 0, z: 2 });
  session.sendActionStart('revive', 'mate');
  session.sendActionStart('plant');
  session.sendActionCancel();
  session.sendPlate();
  expect(socket.messages().slice(3)).toEqual([
    { type: 'game', message: { t: 'pose', s: pose, weapons } },
    { type: 'game', message: { t: 'hit', target: 'host', damage: 20, headshot: true } },
    { type: 'game', message: { t: 'ping', target: { kind: 'place', x: 1, y: 0, z: 2 } } },
    { type: 'game', message: { t: 'actionStart', kind: 'revive', target: 'mate' } },
    { type: 'game', message: { t: 'actionStart', kind: 'plant' } },
    { type: 'game', message: { t: 'actionCancel' } },
    { type: 'game', message: { t: 'plate' } },
  ]);
  socket.game({ t: 'end', winner: 0, scores: [5, 0] });
  const count = socket.messages().length;
  session.sendPose(pose, weapons);
  expect(socket.messages()).toHaveLength(count);
  socket.game({ t: 'lobby', lobby: { ...lobby, phase: 'playing' } });
  session.sendPose(pose, weapons);
  expect(socket.messages()).toHaveLength(count + 1);
  socket.game({ t: 'lobby', lobby });
  session.sendPose(pose, weapons);
  expect(socket.messages()).toHaveLength(count + 1);
  session.leave();
});

it('reports connection loss once and suppresses it after leaving', async () => {
  vi.stubGlobal('WebSocket', FakeSocket);
  const pending = joinRoom('lan', 'Guest', 'ABCD');
  const socket = FakeSocket.current;
  socket.onopen?.();
  socket.receive({ type: 'joined', id: 'guest', ownerId: 'host', code: 'ABCD' });
  socket.game({ t: 'welcome', you: 'guest', lobby });
  const session = await pending;
  const closed = vi.fn();
  session.on('closed', closed);
  socket.onclose?.();
  socket.onclose?.();
  expect(closed).toHaveBeenCalledOnce();
  expect(closed).toHaveBeenCalledWith('Connection to game server lost');
  session.leave();
  socket.onclose?.();
  expect(closed).toHaveBeenCalledOnce();
});
