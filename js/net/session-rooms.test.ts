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

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it.each(['public', 'private'] as const)(
  'sends %s room configuration to the server without browser directory publishing',
  async (visibility) => {
    vi.stubGlobal('WebSocket', FakeSocket);
    const fetcher = vi.fn();
    vi.stubGlobal('fetch', fetcher);
    const roomConfig = { ...config, visibility };
    const pending = createRoom('internet', 'Host', roomConfig);
    const socket = FakeSocket.current;
    socket.onopen?.();
    expect(socket.messages()[0]).toEqual({
      type: 'create',
      mode: 'internet',
      name: 'Host',
      config: roomConfig,
      voiceId: expect.any(String),
    });
    socket.receive({ type: 'created', id: 'host', ownerId: 'host', code: 'ABCD' });
    socket.game({ t: 'welcome', you: 'host', lobby: { ...lobby, config: roomConfig } });
    const session = await pending;
    expect(session.lobby.config.visibility).toBe(visibility);
    session.setTeam(1);
    session.leave();
    expect(fetcher).not.toHaveBeenCalled();
  },
);

it('sends host readiness and loadout changes and accepts authoritative lobby updates', async () => {
  vi.stubGlobal('WebSocket', FakeSocket);
  const pending = createRoom('lan', 'Host', config);
  const socket = FakeSocket.current;
  socket.onopen?.();
  socket.receive({ type: 'created', id: 'host', ownerId: 'host', code: 'ABCD' });
  socket.game({ t: 'welcome', you: 'host', lobby });
  const session = await pending;
  const updates = vi.fn();
  session.on('lobby', updates);
  const loadout = { kit: 'recon', primary: 'sniper', secondary: 'pistol' } as const;
  session.setReady(true);
  session.setLoadout(loadout);
  session.setReady(false);
  expect(socket.messages().slice(1)).toEqual([
    { type: 'game', message: { t: 'ready', ready: true } },
    { type: 'game', message: { t: 'loadout', loadout } },
    { type: 'game', message: { t: 'ready', ready: false } },
  ]);
  expect(session.lobby).toEqual(lobby);
  const playingLobby: LobbyState = { ...lobby, phase: 'playing' };
  socket.game({ t: 'lobby', lobby: playingLobby });
  expect(session.lobby).toEqual(playingLobby);
  expect(updates).toHaveBeenCalledWith(playingLobby);
  session.returnToLobby!();
  expect(socket.messages().at(-1)).toEqual({ type: 'command', command: 'returnToLobby' });
  socket.game({ t: 'lobby', lobby });
  expect(session.lobby.phase).toBe('lobby');
  session.leave();
});

it('sends guest readiness and loadout but does not send owner commands', async () => {
  vi.stubGlobal('WebSocket', FakeSocket);
  const pending = joinRoom('internet', 'Guest', 'ABCD');
  const socket = FakeSocket.current;
  socket.onopen?.();
  socket.receive({ type: 'joined', id: 'guest', ownerId: 'host', code: 'ABCD' });
  socket.game({ t: 'welcome', you: 'guest', lobby });
  const session = await pending;
  const loadout = { kit: 'assault', primary: 'ar', secondary: 'pistol' } as const;
  session.setReady(true);
  session.setLoadout(loadout);
  session.returnToLobby!();
  expect(socket.messages().slice(1)).toEqual([
    { type: 'game', message: { t: 'ready', ready: true } },
    { type: 'game', message: { t: 'loadout', loadout } },
  ]);
  session.leave();
});
