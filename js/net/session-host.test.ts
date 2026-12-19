// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import type { LobbyState, RoomConfig } from './protocol.ts';
import { createRoom, joinRoom } from './session.ts';

vi.mock('./transport.ts', async (importOriginal) => {
  const original = await importOriginal<typeof import('./transport.ts')>();
  return { ...original, createPeer: vi.fn().mockRejectedValue(new Error('voice unavailable')) };
});

class FakeSocket {
  static OPEN = 1;
  static instances: FakeSocket[] = [];
  readyState = FakeSocket.OPEN;
  onopen: (() => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  send = vi.fn();
  close = vi.fn(() => {
    this.readyState = 3;
  });
  constructor(readonly url: string) {
    FakeSocket.instances.push(this);
  }
  receive(data: object): void {
    this.onmessage?.({ data: JSON.stringify(data) } as MessageEvent);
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

afterEach(() => {
  FakeSocket.instances = [];
  vi.unstubAllGlobals();
});

it('creates a room over WebSocket and routes owner commands to the server', async () => {
  vi.stubGlobal('WebSocket', FakeSocket);
  const pending = createRoom('lan', 'Host', config);
  const socket = FakeSocket.instances[0]!;
  expect(socket.url).toMatch(/\/net\/game$/);
  socket.onopen?.();
  expect(socket.messages()[0]).toEqual({
    type: 'create',
    mode: 'lan',
    name: 'Host',
    config,
    voiceId: expect.any(String),
  });
  socket.receive({ type: 'created', id: 'host', ownerId: 'host', code: 'ABCD' });
  socket.receive({ type: 'game', message: { t: 'welcome', you: 'host', lobby } });
  const session = await pending;
  expect(session.isHost).toBe(true);
  expect(session.ownerId).toBe('host');
  expect(session.code).toBe('ABCD');
  session.startMatch();
  session.addBot!(1);
  session.removeBot!(0);
  session.returnToLobby!();
  expect(socket.messages().slice(1)).toEqual([
    { type: 'command', command: 'startMatch' },
    { type: 'command', command: 'addBot', team: 1 },
    { type: 'command', command: 'removeBot', team: 0 },
    { type: 'command', command: 'returnToLobby' },
  ]);
  session.leave();
  expect(socket.close).toHaveBeenCalled();
});

it('updates ownership and command permissions when the server transfers ownership', async () => {
  vi.stubGlobal('WebSocket', FakeSocket);
  const pending = joinRoom('internet', 'Guest', ' abcd ');
  const socket = FakeSocket.instances[0]!;
  socket.onopen?.();
  expect(socket.messages()[0]).toEqual({
    type: 'join',
    mode: 'internet',
    name: 'Guest',
    code: 'ABCD',
    voiceId: expect.any(String),
  });
  socket.receive({ type: 'joined', id: 'guest', ownerId: 'host', code: 'ABCD' });
  socket.receive({ type: 'game', message: { t: 'welcome', you: 'guest', lobby } });
  const session = await pending;
  const updates = vi.fn();
  session.on('lobby', updates);
  session.startMatch();
  expect(socket.messages()).toHaveLength(1);
  socket.receive({ type: 'owner', ownerId: 'guest' });
  expect(session.isHost).toBe(true);
  expect(session.ownerId).toBe('guest');
  expect(updates).toHaveBeenCalledWith(lobby);
  session.addBot!(1);
  expect(socket.messages().at(-1)).toEqual({ type: 'command', command: 'addBot', team: 1 });
  socket.receive({ type: 'owner', ownerId: 'other' });
  session.returnToLobby!();
  expect(socket.messages()).toHaveLength(2);
  session.leave();
});
