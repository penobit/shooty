import { afterEach, expect, it, vi } from 'vitest';
import { Client } from './client.ts';

class FakeSocket {
  static OPEN = 1;
  static latest: FakeSocket;
  readyState = 1;
  bufferedAmount = 0;
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  onclose: (() => void) | null = null;
  send = vi.fn();
  close = vi.fn();
  constructor(readonly url: string) {
    FakeSocket.latest = this;
  }
  receive(value: object): void {
    this.onmessage?.({ data: JSON.stringify(value) });
  }
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it.each(['lan', 'internet'] as const)(
  'measures server latency for %s and stops on leave',
  async (mode) => {
    vi.useFakeTimers();
    setupSocket();
    const client = new Client(mode, 'ABCD');
    const pending = client.connect('Alice');
    const socket = FakeSocket.latest;
    socket.onopen?.();
    welcome(socket);
    await pending;
    vi.advanceTimersByTime(2000);
    const probe = JSON.parse(socket.send.mock.calls.at(-1)![0] as string) as {
      id: number;
      type: string;
    };
    expect(probe.type).toBe('latencyProbe');
    vi.advanceTimersByTime(75);
    socket.receive({ type: 'latencyReply', id: probe.id });
    expect(client.latencyMs).toBe(75);
    vi.advanceTimersByTime(4000);
    expect(client.latencyMs).toBeNull();
    client.leave();
    const count = socket.send.mock.calls.length;
    vi.advanceTimersByTime(4000);
    expect(socket.send).toHaveBeenCalledTimes(count);
  },
);

it('joins over WebSocket and handles ownership and gameplay', async () => {
  vi.stubGlobal('WebSocket', FakeSocket);
  vi.stubGlobal('location', { protocol: 'https:', host: 'game.example' });
  vi.stubGlobal('crypto', { randomUUID: () => '550e8400-e29b-41d4-a716-446655440000' });
  const client = new Client('internet', 'ABCD');
  const pending = client.connect('Alice');
  const socket = FakeSocket.latest;
  expect(socket.url).toBe('wss://game.example/net/game');
  socket.onopen?.();
  expect(JSON.parse(socket.send.mock.calls[0]![0] as string)).toEqual({
    type: 'join',
    mode: 'internet',
    name: 'Alice',
    code: 'ABCD',
    playerId: '550e8400-e29b-41d4-a716-446655440000',
  });
  socket.receive({
    type: 'joined',
    code: 'ABCD',
    id: '550e8400-e29b-41d4-a716-446655440000',
    ownerId: 'other',
    voiceToken: 'voice-credential',
  });
  socket.receive({
    type: 'game',
    message: {
      t: 'welcome',
      you: '550e8400-e29b-41d4-a716-446655440000',
      lobby: {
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
      },
    },
  });
  await pending;
  expect(client.voiceToken).toBe('voice-credential');
  expect(client.isHost).toBe(false);
  const start = vi.fn();
  client.events.on('start', start);
  socket.receive({ type: 'game', message: { t: 'start' } });
  expect(start).toHaveBeenCalledOnce();
  client.send({ t: 'ready', ready: true });
  expect(JSON.parse(socket.send.mock.calls.at(-1)![0] as string)).toEqual({
    type: 'game',
    message: { t: 'ready', ready: true },
  });
  socket.receive({ type: 'owner', ownerId: client.myId });
  expect(client.isHost).toBe(true);
  client.command('addBot', 1);
  expect(JSON.parse(socket.send.mock.calls.at(-1)![0] as string)).toEqual({
    type: 'command',
    command: 'addBot',
    team: 1,
  });
  client.leave();
  expect(client.voiceToken).toBeNull();
});

it('rejects a server error during creation', async () => {
  vi.stubGlobal('WebSocket', FakeSocket);
  vi.stubGlobal('location', { protocol: 'http:', host: 'localhost' });
  const client = new Client('lan', '');
  const pending = client.create('Alice', {
    name: 'Arena',
    mode: 'tdm',
    maxScore: 5,
    maxPlayers: 4,
    map: 'foundry',
    camera: 'free',
  });
  FakeSocket.latest.onopen?.();
  FakeSocket.latest.receive({ type: 'error', message: 'Room full' });
  await expect(pending).rejects.toThrow('Room full');
});

function setupSocket(): void {
  vi.stubGlobal('WebSocket', FakeSocket);
  vi.stubGlobal('location', { protocol: 'http:', host: 'localhost' });
}

function welcome(socket: FakeSocket): void {
  socket.receive({ type: 'joined', code: 'ABCD', id: 'alice', ownerId: 'alice' });
  socket.receive({
    type: 'game',
    message: {
      t: 'welcome',
      you: 'alice',
      lobby: {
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
      },
    },
  });
}

it('rejects wrapped host refusals immediately during handshake', async () => {
  setupSocket();
  const client = new Client('lan', 'ABCD');
  const pending = client.connect('Alice');
  const socket = FakeSocket.latest;
  socket.receive({ type: 'joined', code: 'ABCD', id: 'alice', ownerId: 'alice' });
  socket.receive({ type: 'game', message: { t: 'reject', reason: 'Room full' } });
  await expect(pending).rejects.toThrow('Room full');
  expect(socket.close).toHaveBeenCalledOnce();
});

it('closes once when a connected socket errors', async () => {
  setupSocket();
  const client = new Client('lan', 'ABCD');
  const pending = client.connect('Alice');
  const socket = FakeSocket.latest;
  welcome(socket);
  await pending;
  const closed = vi.fn();
  client.events.on('closed', closed);
  socket.onerror?.();
  socket.onclose?.();
  expect(closed).toHaveBeenCalledOnce();
  expect(socket.close).toHaveBeenCalledOnce();
});

it('drops stale poses under backpressure but preserves game actions', async () => {
  setupSocket();
  const client = new Client('lan', 'ABCD');
  const pending = client.connect('Alice');
  const socket = FakeSocket.latest;
  welcome(socket);
  await pending;
  const pose = {
    t: 'pose' as const,
    s: {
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
    },
  };
  socket.bufferedAmount = 65536;
  client.send(pose);
  expect(socket.send).not.toHaveBeenCalled();
  client.send({ t: 'ready', ready: true });
  expect(socket.send).toHaveBeenCalledOnce();
  socket.bufferedAmount = 0;
  client.send(pose);
  expect(socket.send).toHaveBeenCalledTimes(2);
  client.leave();
});

it('creates a safe player id on HTTP LAN without randomUUID', async () => {
  setupSocket();
  vi.stubGlobal('crypto', { getRandomValues: (bytes: Uint8Array) => bytes.fill(171) });
  const client = new Client('lan', 'ABCD');
  const pending = client.connect('Alice');
  const socket = FakeSocket.latest;
  socket.onopen?.();
  expect(JSON.parse(socket.send.mock.calls[0]![0] as string).playerId).toBe('ab'.repeat(16));
  welcome(socket);
  await pending;
  client.leave();
});
