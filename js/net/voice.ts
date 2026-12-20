import type { PlayerInfo, Session } from './protocol.ts';
import { websocketUrl } from './transport.ts';
import { VoiceAudio, MAX_VOICE_PACKET } from './voice-audio.ts';

export type VoiceMode = 'mute' | 'team' | 'all';

// The mic is muted by default; listening is independent of the send mode.
export class VoiceChat {
  mode: VoiceMode = 'mute';
  private readonly muted = new Set<string>();
  private readonly audio = new VoiceAudio();
  private socket: WebSocket | null = null;
  private ready = false;
  private retry: ReturnType<typeof setTimeout> | null = null;
  private retryDelay = 1000;
  private requesting = false;
  private generation = 0;
  private disposed = false;
  private readonly offLobby: () => void;
  private readonly offClosed: () => void;

  constructor(
    private readonly session: Session,
    private readonly notify: (message: string) => void,
  ) {
    this.offLobby = session.on('lobby', () => this.syncRoster());
    this.offClosed = session.on('closed', () => this.dispose());
    if (session.voiceToken) {
      window.addEventListener('pointerdown', this.unlockAudio, true);
      window.addEventListener('keydown', this.unlockAudio, true);
      this.connect();
    }
  }

  players(): PlayerInfo[] {
    return this.session.lobby.players.filter((p) => p.id !== this.session.myId && !p.bot);
  }

  isMuted(id: string): boolean {
    return this.muted.has(id);
  }

  setMuted(id: string, muted: boolean): void {
    if (muted && this.players().some((p) => p.id === id)) {
      this.muted.add(id);
      this.audio.removeSpeaker(id);
    } else this.muted.delete(id);
    this.sendState();
  }

  setAllMuted(muted: boolean): void {
    this.muted.clear();
    if (muted) {
      for (const player of this.players()) this.muted.add(player.id);
      this.audio.clearSpeakers();
    }
    this.sendState();
  }

  async cycle(): Promise<void> {
    if (this.disposed) return;
    if (this.requesting) {
      this.stopMic();
      return;
    }
    if (this.mode !== 'mute') {
      if (this.mode === 'team') this.mode = 'all';
      else this.stopMic();
      this.sendState();
      this.notify(`VOICE: ${this.mode.toUpperCase()}`);
      return;
    }
    if (!this.session.voiceToken) {
      this.notify('VOICE: SERVER UNAVAILABLE');
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      this.notify('VOICE: MICROPHONE UNAVAILABLE (HTTPS REQUIRED)');
      return;
    }

    this.unlockAudio();
    const generation = ++this.generation;
    this.requesting = true;
    const active = (): boolean => !this.disposed && this.generation === generation;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      if (!active()) {
        for (const track of stream.getTracks()) track.stop();
        return;
      }
      try {
        if (!(await this.audio.capture(stream, active, this.sendPacket, () => this.failMic())))
          return;
      } catch {
        if (active()) {
          this.stopMic();
          this.notify('VOICE: AUDIO CAPTURE UNAVAILABLE');
        }
        return;
      }
      if (!active()) return;
      this.mode = 'team';
      this.sendState();
      this.notify('VOICE: TEAM ONLY');
    } catch {
      if (active()) this.notify('VOICE: MICROPHONE ACCESS FAILED');
    } finally {
      if (active()) this.requesting = false;
    }
  }

  private stopMic(): void {
    this.generation++;
    this.requesting = false;
    this.mode = 'mute';
    this.audio.stopCapture();
  }

  private failMic(): void {
    this.stopMic();
    this.sendState();
    this.notify('VOICE: MICROPHONE DISCONNECTED');
  }

  private unlockAudio = (): void => {
    void this.audio.unlock().then((unlocked) => {
      if (unlocked) this.removeUnlockListeners();
    });
  };

  private removeUnlockListeners(): void {
    window.removeEventListener('pointerdown', this.unlockAudio, true);
    window.removeEventListener('keydown', this.unlockAudio, true);
  }

  private connect(): void {
    const token = this.session.voiceToken;
    if (this.disposed || !token) return;
    let socket: WebSocket;
    try {
      socket = new WebSocket(websocketUrl('/net/voice'));
    } catch {
      this.scheduleReconnect();
      return;
    }
    this.socket = socket;
    socket.binaryType = 'arraybuffer';
    socket.onopen = () => {
      if (this.socket === socket) this.sendControl({ token });
    };
    socket.onmessage = ({ data }: MessageEvent<unknown>) => {
      if (this.socket !== socket) return;
      if (typeof data === 'string') {
        let control: unknown;
        try {
          control = JSON.parse(data);
        } catch {
          return;
        }
        if (
          control &&
          typeof control === 'object' &&
          'type' in control &&
          control.type === 'ready'
        ) {
          this.ready = true;
          this.retryDelay = 1000;
          this.sendState();
        }
      } else if (this.ready && data instanceof ArrayBuffer) this.receive(data);
    };
    socket.onclose = ({ code }) => {
      if (this.socket !== socket) return;
      this.socket = null;
      this.ready = false;
      this.audio.clearSpeakers();
      if (code !== 1008) this.scheduleReconnect();
      else {
        this.stopMic();
        this.notify('VOICE: SERVER UNAVAILABLE');
      }
    };
  }

  private scheduleReconnect(): void {
    this.retry = setTimeout(() => {
      this.retry = null;
      this.connect();
    }, this.retryDelay);
    this.retryDelay = Math.min(this.retryDelay * 2, 10_000);
  }

  private sendControl(message: object): void {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(message));
  }

  private sendState(): void {
    if (this.ready) this.sendControl({ mode: this.mode, muted: [...this.muted] });
  }

  private sendPacket = (packet: Uint8Array<ArrayBuffer>): void => {
    if (
      this.ready &&
      this.mode !== 'mute' &&
      this.socket?.readyState === WebSocket.OPEN &&
      this.socket.bufferedAmount < 1024
    )
      this.socket.send(packet);
  };

  private receive(data: ArrayBuffer): void {
    const frame = new Uint8Array(data);
    const idLength = frame[0] ?? 0;
    const packetOffset = 1 + idLength;
    if (
      !idLength ||
      idLength > 128 ||
      frame.length <= packetOffset ||
      frame.length - packetOffset > MAX_VOICE_PACKET
    )
      return;
    const id = String.fromCharCode(...frame.subarray(1, packetOffset));
    if (!this.muted.has(id) && this.players().some((p) => p.id === id)) {
      this.audio.play(id, frame.subarray(packetOffset));
    }
  }

  private syncRoster(): void {
    const ids = new Set(this.players().map((p) => p.id));
    for (const id of this.muted) if (!ids.has(id)) this.muted.delete(id);
    this.audio.keepSpeakers(ids);
    this.sendState();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.offLobby();
    this.offClosed();
    this.removeUnlockListeners();
    if (this.retry !== null) clearTimeout(this.retry);
    const socket = this.socket;
    this.socket = null;
    socket?.close();
    this.stopMic();
    this.audio.dispose();
  }
}
