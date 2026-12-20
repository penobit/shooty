// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import type { Session } from './protocol.ts';
import { VoiceChat } from './voice.ts';

const audio = vi.hoisted(() => ({
  unlock: vi.fn(async () => true),
  capture:
    vi.fn<
      (
        stream: MediaStream,
        active: () => boolean,
        send: (packet: Uint8Array<ArrayBuffer>) => void,
      ) => Promise<boolean>
    >(),
  stopCapture: vi.fn(),
  play: vi.fn(),
  removeSpeaker: vi.fn(),
  clearSpeakers: vi.fn(),
  keepSpeakers: vi.fn(),
  dispose: vi.fn(),
}));

vi.mock('./voice-audio.ts', () => ({
  VoiceAudio: class {
    constructor() {
      return audio;
    }
  },
  MAX_VOICE_PACKET: 256,
}));

class Socket {
  static OPEN = 1;
  static latest: Socket;
  readyState = Socket.OPEN;
  bufferedAmount = 0;
  onopen?: () => void;
  onmessage?: (event: { data: unknown }) => void;
  onclose?: (event: { code: number }) => void;
  send = vi.fn();
  close = vi.fn();
  constructor(readonly url: string) {
    Socket.latest = this;
  }
  handshake(): void {
    this.onopen?.();
    this.onmessage?.({ data: '{"type":"ready"}' });
  }
}

let current: VoiceChat;
function setup(): {
  voice: VoiceChat;
  stop: ReturnType<typeof vi.fn>;
  getUserMedia: ReturnType<typeof vi.fn>;
  notify: ReturnType<typeof vi.fn>;
} {
  vi.stubGlobal('WebSocket', Socket);
  const stop = vi.fn();
  const getUserMedia = vi.fn().mockResolvedValue({ getTracks: () => [{ stop }] });
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } });
  audio.capture.mockResolvedValue(true);
  const notify = vi.fn();
  current = new VoiceChat(
    {
      myId: 'a',
      voiceToken: 'credential',
      lobby: { players: [{ id: 'a' }, { id: 'b' }, { id: 'bot', bot: true }] },
      on: () => () => undefined,
    } as unknown as Session,
    notify,
  );
  return { voice: current, stop, getUserMedia, notify };
}

afterEach(() => {
  current.dispose();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  vi.useRealTimers();
});

it('authenticates, publishes voice modes and drops media when congested', async () => {
  const { voice } = setup();
  const socket = Socket.latest;
  expect(socket.url).toMatch(/\/net\/voice$/);
  socket.handshake();
  expect(socket.send).toHaveBeenNthCalledWith(1, '{"token":"credential"}');
  expect(socket.send).toHaveBeenNthCalledWith(2, '{"mode":"mute","muted":[]}');
  await voice.cycle();
  expect(socket.send).toHaveBeenLastCalledWith('{"mode":"team","muted":[]}');
  const send = audio.capture.mock.calls[0]![2];
  const packet = Uint8Array.of(42);
  send(packet);
  expect(socket.send).toHaveBeenLastCalledWith(packet);
  socket.bufferedAmount = 1024;
  send(packet);
  expect(socket.send).toHaveBeenCalledTimes(4);
  await voice.cycle();
  expect(socket.send).toHaveBeenLastCalledWith('{"mode":"all","muted":[]}');
  await voice.cycle();
  expect(socket.send).toHaveBeenLastCalledWith('{"mode":"mute","muted":[]}');
  expect(audio.stopCapture).toHaveBeenCalledOnce();
});

it('receives voice while the microphone is muted and immediately silences muted players', () => {
  const { voice, getUserMedia } = setup();
  const socket = Socket.latest;
  socket.handshake();
  const frame = Uint8Array.of(1, 98, 42).buffer;
  socket.onmessage?.({ data: frame });
  socket.onmessage?.({ data: Uint8Array.of(1, 120, 42).buffer }); // not in the roster
  socket.onmessage?.({ data: Uint8Array.of(55, 98, 42).buffer }); // invalid ID length
  expect(audio.play).toHaveBeenCalledExactlyOnceWith('b', Uint8Array.of(42));
  voice.setAllMuted(true);
  expect(socket.send).toHaveBeenLastCalledWith('{"mode":"mute","muted":["b"]}');
  expect(audio.clearSpeakers).toHaveBeenCalledOnce();
  socket.onmessage?.({ data: frame });
  expect(audio.play).toHaveBeenCalledOnce();
  expect(getUserMedia).not.toHaveBeenCalled();
});

it('expires activity and clears it immediately when a player is muted', () => {
  vi.useFakeTimers();
  const { voice } = setup();
  const listener = vi.fn();
  document.addEventListener('voice-activity', listener);
  const activity = (audio as typeof audio & { onActivity: (id: string | null) => void }).onActivity;
  activity('b');
  expect(listener.mock.lastCall?.[0].detail).toEqual(['b']);
  vi.advanceTimersByTime(200);
  activity('b');
  vi.advanceTimersByTime(200);
  expect(listener).toHaveBeenCalledTimes(1);
  voice.setMuted('b', true);
  expect(listener.mock.lastCall?.[0].detail).toEqual([]);
  document.removeEventListener('voice-activity', listener);
});

it('stops a late microphone permission result after canceling', async () => {
  const { voice, stop, getUserMedia } = setup();
  let resolve!: (stream: unknown) => void;
  getUserMedia.mockReturnValueOnce(
    new Promise((done) => {
      resolve = done;
    }),
  );
  const pending = voice.cycle();
  await voice.cycle();
  resolve({ getTracks: () => [{ stop }] });
  await pending;
  expect(stop).toHaveBeenCalledOnce();
  expect(audio.capture).not.toHaveBeenCalled();
  expect(voice.mode).toBe('mute');
});

it('remains muted when microphone permission is denied', async () => {
  const { voice, notify, getUserMedia } = setup();
  getUserMedia.mockRejectedValueOnce(new Error('denied'));
  await voice.cycle();
  expect(voice.mode).toBe('mute');
  expect(notify).toHaveBeenCalledWith('VOICE: MICROPHONE ACCESS FAILED');
});

it('resends mode and mutes on reconnect and stops retrying on dispose', async () => {
  vi.useFakeTimers();
  const { voice } = setup();
  const first = Socket.latest;
  first.handshake();
  voice.setMuted('b', true);
  await voice.cycle();
  first.onclose?.({ code: 1006 });
  vi.advanceTimersByTime(1000);
  const next = Socket.latest;
  expect(next).not.toBe(first);
  next.handshake();
  expect(next.send).toHaveBeenLastCalledWith('{"mode":"team","muted":["b"]}');
  next.onclose?.({ code: 1006 });
  voice.dispose();
  vi.advanceTimersByTime(10_000);
  expect(Socket.latest).toBe(next);
});
