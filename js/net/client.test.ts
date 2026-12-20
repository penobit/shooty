import { afterEach, expect, it, vi } from 'vitest';
import { Client } from './client.ts';
import { createPeer, waitPeerOpen } from './transport.ts';
import type Peer from 'peerjs';

vi.mock('./transport.ts', () => ({
  createPeer: vi.fn(async () => {
    throw new Error('voice unavailable');
  }),
  waitPeerOpen: vi.fn(),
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

it('joins over WebSocket despite voice failure and handles ownership and gameplay', async () => {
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
    voiceId: '550e8400-e29b-41d4-a716-446655440000',
  });
  socket.receive({
    type: 'joined',
    code: 'ABCD',
    id: '550e8400-e29b-41d4-a716-446655440000',
    ownerId: 'other',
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

it('exposes voice only after opening and destroys pending voice on leave', async () => {
  setupSocket();
  let finishOpen: (value: string) => void = () => undefined;
  const peer = { on: vi.fn(), destroy: vi.fn(), destroyed: false, reconnect: vi.fn() };
  vi.mocked(createPeer).mockResolvedValueOnce(peer as unknown as Peer);
  vi.mocked(waitPeerOpen).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finishOpen = resolve;
      }),
  );
  const client = new Client('lan', 'ABCD');
  const pending = client.connect('Alice');
  welcome(FakeSocket.latest);
  await pending;
  expect(client.voicePeer).toBeNull();
  finishOpen('alice');
  await vi.waitFor(() => expect(client.voicePeer).toBe(peer));
  client.leave();
  expect(peer.destroy).toHaveBeenCalledOnce();

  const pendingPeer = { on: vi.fn(), destroy: vi.fn(), destroyed: false, reconnect: vi.fn() };
  vi.mocked(createPeer).mockResolvedValueOnce(pendingPeer as unknown as Peer);
  vi.mocked(waitPeerOpen).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finishOpen = resolve;
      }),
  );
  const second = new Client('lan', 'ABCD');
  const joining = second.connect('Alice');
  welcome(FakeSocket.latest);
  await joining;
  second.leave();
  expect(pendingPeer.destroy).toHaveBeenCalledOnce();
  finishOpen('alice');
  await Promise.resolve();
  expect(second.voicePeer).toBeNull();
});

it('creates a safe player id on HTTP LAN without randomUUID', async () => {
  setupSocket();
  vi.stubGlobal('crypto', { getRandomValues: (bytes: Uint8Array) => bytes.fill(171) });
  const client = new Client('lan', 'ABCD');
  const pending = client.connect('Alice');
  const socket = FakeSocket.latest;
  socket.onopen?.();
  expect(JSON.parse(socket.send.mock.calls[0]![0] as string).voiceId).toBe('ab'.repeat(16));
  welcome(socket);
  await pending;
  client.leave();
});
