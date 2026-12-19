import type { DataConnection, MediaConnection, default as Peer } from 'peerjs';
import type { PlayerInfo, Session } from './protocol.ts';

export type VoiceMode = 'mute' | 'team' | 'all';

/** Voice media flows directly between players; control channels exchange mutual mute state. */
export class VoiceChat {
  mode: VoiceMode = 'mute';
  private readonly muted = new Set<string>();
  private readonly controls = new Map<string, DataConnection>();
  private readonly remoteMuted = new Map<string, boolean>();
  private readonly outgoing = new Map<string, MediaConnection>();
  private readonly incoming = new Map<string, MediaConnection>();
  private readonly audio = new Map<string, HTMLAudioElement>();
  private stream: MediaStream | null = null;
  private requesting = false;
  private readonly retry: ReturnType<typeof setInterval>;
  private generation = 0;
  private disposed = false;
  private peer: Peer | null = null;
  private readonly offLobby: () => void;

  constructor(
    private readonly session: Session,
    private readonly notify: (message: string) => void,
  ) {
    this.offLobby = session.on('lobby', () => this.sync());
    this.sync();
    this.retry = setInterval(() => {
      for (const [id, control] of this.controls) {
        if (!this.remoteMuted.has(id)) {
          this.controls.delete(id);
          control.close();
        }
      }
      this.sync();
    }, 5000);
  }

  players(): PlayerInfo[] {
    return this.session.lobby.players.filter((p) => p.id !== this.session.myId && !p.bot);
  }

  isMuted(id: string): boolean {
    return this.muted.has(id);
  }

  setMuted(id: string, muted: boolean): void {
    if (muted) this.muted.add(id);
    else this.muted.delete(id);
    this.sync();
  }

  setAllMuted(muted: boolean): void {
    for (const player of this.players()) {
      if (muted) this.muted.add(player.id);
      else this.muted.delete(player.id);
    }
    this.sync();
  }

  cycle(): void {
    const next = this.mode === 'mute' ? 'team' : this.mode === 'team' ? 'all' : 'mute';
    if (next !== 'mute' && !this.players().some((p) => !this.muted.has(p.id))) {
      this.notify('VOICE: UNMUTE A PLAYER FIRST');
      return;
    }
    this.mode = next;
    this.notify(`VOICE: ${next === 'team' ? 'TEAM ONLY' : next.toUpperCase()}`);
    this.sync();
  }

  private eligible(id: string): boolean {
    const player = this.players().find((p) => p.id === id);
    const me = this.session.lobby.players.find((p) => p.id === this.session.myId);
    return (
      !!player &&
      !this.muted.has(id) &&
      this.remoteMuted.get(id) === false &&
      (this.mode === 'all' ||
        (this.mode === 'team' &&
          this.session.lobby.config.mode !== 'ffa' &&
          player.team === me?.team))
    );
  }

  private onConnection = (connection: DataConnection): void => {
    if (connection.metadata?.kind !== 'voice-control') return;
    if (
      !this.players().some((p) => p.id === connection.peer) ||
      this.controls.has(connection.peer)
    ) {
      connection.close();
      return;
    }
    this.attach(connection);
  };

  private attach(connection: DataConnection): void {
    const id = connection.peer;
    this.controls.set(id, connection);
    connection.on('open', () => this.sendMute(connection));
    connection.on('data', (data: unknown) => {
      if (
        typeof data !== 'object' ||
        data === null ||
        !('muted' in data) ||
        typeof data.muted !== 'boolean'
      )
        return;
      this.remoteMuted.set(id, data.muted);
      this.syncMedia();
    });
    const close = (): void => {
      if (this.controls.get(id) !== connection) return;
      this.controls.delete(id);
      this.remoteMuted.delete(id);
      this.syncMedia();
    };
    connection.on('close', close);
    connection.on('error', close);
    if (connection.open) this.sendMute(connection);
  }

  private sendMute(connection: DataConnection): void {
    if (connection.open) void connection.send({ muted: this.muted.has(connection.peer) });
  }

  private onCall = (call: MediaConnection): void => {
    const id = call.peer;
    if (!this.players().some((p) => p.id === id) || this.muted.has(id) || !this.controls.has(id)) {
      call.close();
      return;
    }
    this.incoming.get(id)?.close();
    this.incoming.set(id, call);
    call.on('stream', (stream: MediaStream) => {
      if (this.disposed || this.incoming.get(id) !== call || this.muted.has(id)) return;
      this.removeAudio(id);
      const audio = document.createElement('audio');
      audio.autoplay = true;
      audio.hidden = true;
      audio.srcObject = stream;
      document.body.appendChild(audio);
      this.audio.set(id, audio);
      void audio.play().catch(() => undefined);
    });
    call.on('close', () => {
      if (this.incoming.get(id) !== call) return;
      this.incoming.delete(id);
      this.removeAudio(id);
    });
    call.on('error', () => call.close());
    call.answer();
  };

  private removeAudio(id: string): void {
    const audio = this.audio.get(id);
    if (audio) {
      audio.srcObject = null;
      audio.remove();
      this.audio.delete(id);
    }
  }

  private sync(): void {
    if (this.disposed) return;
    const peer = this.session.voicePeer ?? null;
    if (peer !== this.peer) {
      this.peer?.off('connection', this.onConnection);
      this.peer?.off('call', this.onCall);
      this.peer = peer;
      this.peer?.on('connection', this.onConnection);
      this.peer?.on('call', this.onCall);
    }
    const ids = new Set(this.players().map((p) => p.id));
    for (const [id, control] of this.controls) {
      if (!ids.has(id)) {
        this.controls.delete(id);
        this.remoteMuted.delete(id);
        control.close();
      } else this.sendMute(control);
    }
    for (const [id, call] of this.incoming) {
      if (!ids.has(id) || this.muted.has(id)) {
        this.incoming.delete(id);
        call.close();
        this.removeAudio(id);
      }
    }
    for (const id of ids) {
      if (this.peer && this.session.myId < id && !this.controls.has(id)) {
        this.attach(
          this.peer.connect(id, {
            metadata: { kind: 'voice-control' },
            serialization: 'json',
            reliable: true,
          }),
        );
      }
    }
    if (this.mode !== 'mute' && !this.players().some((p) => !this.muted.has(p.id))) {
      this.mode = 'mute';
      this.notify('VOICE: MUTE');
    }
    this.syncMedia();
  }

  private syncMedia(): void {
    const targets = this.players().filter((p) => this.eligible(p.id));
    for (const [id, call] of this.outgoing) {
      if (!targets.some((p) => p.id === id)) {
        this.outgoing.delete(id);
        call.close();
      }
    }
    if (!targets.length) {
      this.generation++;
      this.requesting = false;
      this.stream?.getTracks().forEach((track) => track.stop());
      this.stream = null;
      return;
    }
    if (!this.stream) {
      if (this.requesting) return;
      const generation = ++this.generation;
      if (!navigator.mediaDevices?.getUserMedia) {
        this.mode = 'mute';
        this.notify('VOICE: MICROPHONE UNAVAILABLE');
        return;
      }
      this.requesting = true;
      void navigator.mediaDevices
        .getUserMedia({ audio: true })
        .then((stream) => {
          if (this.disposed || generation !== this.generation) {
            stream.getTracks().forEach((track) => track.stop());
            return;
          }
          this.requesting = false;
          this.stream = stream;
          this.syncMedia();
        })
        .catch(() => {
          if (generation !== this.generation || this.disposed) return;
          this.requesting = false;
          this.mode = 'mute';
          this.notify('VOICE: MICROPHONE ACCESS FAILED');
        });
      return;
    }
    for (const target of targets) {
      if (!this.outgoing.has(target.id) && this.peer) {
        const call = this.peer.call(target.id, this.stream);
        if (!call) continue;
        this.outgoing.set(target.id, call);
        call.on('close', () => {
          if (this.outgoing.get(target.id) === call) this.outgoing.delete(target.id);
        });
        call.on('error', () => call.close());
      }
    }
  }

  dispose(): void {
    this.disposed = true;
    clearInterval(this.retry);
    this.generation++;
    this.offLobby();
    this.peer?.off('connection', this.onConnection);
    this.peer?.off('call', this.onCall);
    for (const call of this.outgoing.values()) call.close();
    for (const call of this.incoming.values()) call.close();
    for (const control of this.controls.values()) control.close();
    for (const id of this.audio.keys()) this.removeAudio(id);
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = null;
  }
}
