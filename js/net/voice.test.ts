// @vitest-environment jsdom
import { EventEmitter } from 'node:events';
import { afterEach, expect, it, vi } from 'vitest';
import type Peer from 'peerjs';
import type { Session } from './protocol.ts';
import { VoiceChat } from './voice.ts';

class Connection extends EventEmitter {
  open = true;
  metadata = { kind: 'voice-control' };
  send = vi.fn();
  close = vi.fn(() => this.emit('close'));
  constructor(readonly peer: string) {
    super();
  }
}
class Call extends EventEmitter {
  close = vi.fn(() => this.emit('close'));
  answer = vi.fn();
  constructor(readonly peer: string) {
    super();
  }
}
class FakePeer extends EventEmitter {
  controls: Connection[] = [];
  calls: Call[] = [];
  connect(id: string): Connection {
    const c = new Connection(id);
    this.controls.push(c);
    return c;
  }
  call(id: string): Call {
    const c = new Call(id);
    this.calls.push(c);
    return c;
  }
}
function setup(): {
  voice: VoiceChat;
  peer: FakePeer;
  stop: ReturnType<typeof vi.fn>;
  notify: ReturnType<typeof vi.fn>;
  getUserMedia: ReturnType<typeof vi.fn>;
} {
  const peer = new FakePeer();
  const stop = vi.fn();
  const getUserMedia = vi.fn().mockResolvedValue({ getTracks: () => [{ stop }] });
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } });
  const session = {
    myId: 'a',
    voicePeer: peer as unknown as Peer,
    lobby: {
      config: { mode: 'tdm' },
      players: [
        { id: 'a', team: 0 },
        { id: 'b', team: 0 },
        { id: 'c', team: 1 },
      ],
    },
    on: () => () => undefined,
  } as unknown as Session;
  const notify = vi.fn();
  return { voice: new VoiceChat(session, notify), peer, stop, notify, getUserMedia };
}
afterEach(() => {
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

it('routes team and all voice only to consenting recipients and stops the mic on mute', async () => {
  const { voice, peer, stop } = setup();
  peer.controls.forEach((c) => c.emit('data', { muted: false }));
  await voice.cycle();
  expect(peer.calls.map((c) => c.peer)).toEqual(['b']);
  await voice.cycle();
  expect(peer.calls.map((c) => c.peer)).toEqual(['b', 'c']);
  voice.setMuted('b', true);
  expect(peer.calls[0]?.close).not.toHaveBeenCalled();
  peer.controls[1]?.emit('data', { muted: true });
  expect(peer.calls[1]?.close).toHaveBeenCalled();
  expect(stop).not.toHaveBeenCalled();
  await voice.cycle();
  expect(stop).toHaveBeenCalled();
  voice.dispose();
});

it('allows mic activation when all players are muted and rejects muted audio', async () => {
  const { voice, peer, notify, getUserMedia } = setup();
  voice.setAllMuted(true);
  await voice.cycle();
  expect(voice.mode).toBe('team');
  expect(notify).toHaveBeenCalledWith('VOICE: TEAM ONLY');
  const call = new Call('b');
  peer.emit('call', call);
  expect(call.close).toHaveBeenCalled();
  expect(getUserMedia).toHaveBeenCalledOnce();
  voice.dispose();
});

it('creates and removes hidden audio elements for incoming streams', () => {
  const { voice, peer } = setup();
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
  const call = new Call('b');
  peer.emit('call', call);
  const stream = {};
  call.emit('stream', stream);
  const audio = document.querySelector('audio');
  expect(audio?.hidden).toBe(true);
  expect(audio?.srcObject).toBe(stream);
  voice.setMuted('b', true);
  expect(document.querySelector('audio')).toBeNull();
  voice.dispose();
  vi.restoreAllMocks();
});

it('stops a microphone permission result that arrives after muting', async () => {
  const { voice, peer, stop, getUserMedia } = setup();
  let resolve: (stream: MediaStream) => void = () => undefined;
  getUserMedia.mockReturnValueOnce(
    new Promise((done) => {
      resolve = done;
    }),
  );
  peer.controls.forEach((c) => c.emit('data', { muted: false }));
  void voice.cycle();
  void voice.cycle();
  resolve({ getTracks: () => [{ stop }] } as unknown as MediaStream);
  await Promise.resolve();
  expect(stop).toHaveBeenCalledOnce();
  expect(peer.calls).toHaveLength(0);
  voice.dispose();
});

it('remains muted when microphone permission is denied', async () => {
  const { voice, notify, getUserMedia } = setup();
  getUserMedia.mockRejectedValueOnce(new Error('denied'));
  await voice.cycle();
  expect(voice.mode).toBe('mute');
  expect(notify).toHaveBeenCalledWith('VOICE: MICROPHONE ACCESS FAILED');
  voice.dispose();
});

it('attaches a voice peer that becomes available after the session starts', () => {
  vi.useFakeTimers();
  const peer = new FakePeer();
  const session = {
    myId: 'a',
    voicePeer: null as Peer | null,
    lobby: {
      config: { mode: 'tdm' },
      players: [
        { id: 'a', team: 0 },
        { id: 'b', team: 0 },
      ],
    },
    on: () => () => undefined,
  };
  const voice = new VoiceChat(session as unknown as Session, vi.fn());
  session.voicePeer = peer as unknown as Peer;
  vi.advanceTimersByTime(5000);
  expect(peer.controls.map((control) => control.peer)).toEqual(['b']);
  expect(peer.listenerCount('call')).toBe(1);
  voice.dispose();
  expect(peer.listenerCount('call')).toBe(0);
  vi.useRealTimers();
});
