// Browser gameplay uses WebSocket; PeerJS is used only for voice.
import type Peer from 'peerjs';
import { Emitter } from './emitter.ts';
import { createPeer, NET_TIMEOUT_MS, NetError, waitPeerOpen } from './transport.ts';
import { parseHostMsg } from './validate.ts';
import type {
  ClientMsg,
  LobbyState,
  NetMode,
  RoomConfig,
  SessionEvents,
  TeamId,
} from './protocol.ts';

// Pose snapshots are superseded by newer snapshots; reliable game actions are not.
const MAX_POSE_BUFFERED_BYTES = 64 * 1024;

function newPlayerId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export class Client {
  readonly events = new Emitter<SessionEvents>();
  myId = '';
  lobby: LobbyState = {
    config: { name: '', mode: 'tdm', maxScore: 0, maxPlayers: 0, map: 'foundry', camera: 'free' },
    players: [],
    scores: [0, 0],
    phase: 'lobby',
  };
  private peer: Peer | null = null;
  private pendingPeer: Peer | null = null;
  get voicePeer(): Peer | null {
    return this.peer;
  }
  private socket: WebSocket | null = null;
  latencyMs: number | null = null;
  private probeTimer: ReturnType<typeof setInterval> | null = null;
  private probeId = 0;
  private probeSentAt = 0;
  private leaving = false;
  private closedEmitted = false;
  ownerId = '';

  constructor(
    readonly mode: NetMode,
    public code: string,
  ) {}

  get isHost(): boolean {
    return !!this.myId && this.myId === this.ownerId;
  }

  async connect(name: string, _team?: TeamId): Promise<void> {
    await this.open({ type: 'join', mode: this.mode, name, code: this.code });
  }

  async create(name: string, config: RoomConfig): Promise<void> {
    await this.open({ type: 'create', mode: this.mode, name, config });
  }

  private async open(
    request:
      | { type: 'join'; mode: NetMode; name: string; code: string }
      | { type: 'create'; mode: NetMode; name: string; config: RoomConfig },
  ): Promise<void> {
    const voiceId = newPlayerId();
    // Do not wait for signalling: voice is optional and must not delay gameplay.
    void this.openVoice(voiceId);
    try {
      await new Promise<void>((resolve, reject) => {
        const scheme = location.protocol === 'https:' ? 'wss:' : 'ws:';
        const socket = new WebSocket(`${scheme}//${location.host}/net/game`);
        this.socket = socket;
        let settled = false;
        let acknowledged = false;
        let welcomed = false;
        const finish = (): void => {
          if (!acknowledged || !welcomed || settled) return;
          settled = true;
          clearTimeout(timer);
          this.startLatencyProbes();
          resolve();
        };
        const timer = setTimeout(
          () => fail(new NetError('Server did not respond', 'timeout')),
          NET_TIMEOUT_MS,
        );
        const fail = (error: Error): void => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          reject(error);
        };
        socket.onopen = () => socket.send(JSON.stringify({ ...request, voiceId }));
        socket.onerror = () => {
          if (!settled) fail(new NetError('Cannot reach the game server', 'network'));
          else this.emitClosed('Connection to game server lost');
        };
        socket.onclose = () => {
          if (!settled) fail(new NetError('Connection closed', 'closed'));
          else this.emitClosed('Connection to game server lost');
        };
        socket.onmessage = (event: MessageEvent) => {
          let data: unknown;
          try {
            data = JSON.parse(String(event.data));
          } catch {
            return;
          }
          if (typeof data !== 'object' || data === null || !('type' in data)) return;
          const msg = data as Record<string, unknown>;
          if (msg.type === 'latencyReply' && msg.id === this.probeId && this.probeSentAt) {
            this.latencyMs = Math.round(performance.now() - this.probeSentAt);
            this.probeSentAt = 0;
          } else if (
            (msg.type === 'created' || msg.type === 'joined') &&
            typeof msg.id === 'string' &&
            typeof msg.code === 'string' &&
            typeof msg.ownerId === 'string'
          ) {
            this.myId = msg.id;
            this.code = msg.code;
            this.ownerId = msg.ownerId;
            acknowledged = true;
            finish();
          } else if (msg.type === 'owner' && typeof msg.ownerId === 'string') {
            this.ownerId = msg.ownerId;
            this.events.emit('lobby', this.lobby);
          } else if (msg.type === 'game') {
            const game = parseHostMsg(msg.message);
            if (game?.t === 'reject' && !settled) {
              fail(new NetError(game.reason, 'rejected'));
            } else {
              this.onData(msg.message);
              if (game?.t === 'welcome') {
                welcomed = true;
                finish();
              }
            }
          } else if (msg.type === 'error' && typeof msg.message === 'string') {
            if (!settled) fail(new NetError(msg.message, 'rejected'));
            else this.events.emit('readyNotice', msg.message);
          }
        };
      });
    } catch (error) {
      this.leaving = true;
      this.destroy();
      throw error instanceof Error ? error : new Error('Connection failed');
    }
  }

  private startLatencyProbes(): void {
    const probe = (): void => {
      if (this.probeSentAt) this.latencyMs = null;
      this.probeId++;
      this.probeSentAt = performance.now() || Number.EPSILON;
      this.sendEnvelope({ type: 'latencyProbe', id: this.probeId });
    };
    this.probeTimer = setInterval(probe, 2000);
  }

  private async openVoice(id: string): Promise<void> {
    let peer: Peer | null = null;
    try {
      peer = await createPeer(this.mode, id);
      if (this.leaving) {
        peer.destroy();
        return;
      }
      this.pendingPeer = peer;
      peer.on('error', () => {
        /* Voice errors never terminate gameplay. */
      });
      peer.on('disconnected', () => {
        if (!this.leaving && peer && !peer.destroyed) peer.reconnect();
      });
      await waitPeerOpen(peer);
      if (!this.leaving) this.peer = peer;
    } catch {
      peer?.destroy();
    } finally {
      if (this.pendingPeer === peer) this.pendingPeer = null;
    }
  }

  send(message: ClientMsg): void {
    if (message.t === 'pose' && (this.socket?.bufferedAmount ?? 0) >= MAX_POSE_BUFFERED_BYTES)
      return;
    this.sendEnvelope({ type: 'game', message });
  }

  command(command: 'startMatch' | 'returnToLobby' | 'addBot' | 'removeBot', team?: TeamId): void {
    if (!this.isHost) return;
    this.sendEnvelope({ type: 'command', command, ...(team === undefined ? {} : { team }) });
  }

  private sendEnvelope(message: object): void {
    if (this.socket?.readyState !== WebSocket.OPEN) return;
    try {
      this.socket.send(JSON.stringify(message));
    } catch (error) {
      console.error('[client] send failed', error);
    }
  }

  leave(): void {
    this.leaving = true;
    this.destroy();
    this.events.clear();
  }

  private destroy(): void {
    if (this.probeTimer !== null) clearInterval(this.probeTimer);
    this.probeTimer = null;
    this.latencyMs = null;
    try {
      this.socket?.close();
    } catch {
      /* ignore */
    }
    try {
      this.peer?.destroy();
    } catch {
      /* ignore */
    }
    try {
      this.pendingPeer?.destroy();
    } catch {
      /* ignore */
    }
  }

  private emitClosed(reason: string): void {
    if (this.leaving || this.closedEmitted) return;
    this.closedEmitted = true;
    this.leaving = true;
    this.events.emit('closed', reason);
    this.destroy();
  }

  private onData(raw: unknown): void {
    const m = parseHostMsg(raw);
    if (!m) return;
    switch (m.t) {
      case 'welcome':
        this.lobby = m.lobby;
        this.events.emit('lobby', m.lobby);
        break;
      case 'reject': {
        this.emitClosed(m.reason);
        break;
      }
      case 'lobby':
        this.lobby = m.lobby;
        this.events.emit('lobby', m.lobby);
        break;
      case 'start':
        this.lobby = { ...this.lobby, phase: 'playing' };
        this.events.emit('start');
        break;
      case 'readyNotice':
        this.events.emit('readyNotice', m.message);
        break;
      case 'poses':
        this.events.emit('poses', m.poses);
        break;
      case 'weaponDrops':
        this.events.emit('weaponDrops', m.drops);
        break;
      case 'grenadeDrops':
        this.events.emit('grenadeDrops', m.drops);
        break;
      case 'grenadeInventory':
        this.events.emit('grenadeInventory', m);
        break;
      case 'weaponAction':
        this.events.emit('weaponAction', m);
        break;
      case 'loadoutChange':
        this.events.emit('loadoutChange', m);
        break;
      case 'shot':
        this.events.emit('shot', m);
        break;
      case 'execution':
        this.events.emit('execution', m);
        break;
      case 'damage':
        this.events.emit('damage', m);
        break;
      case 'kill':
        this.events.emit('kill', m);
        break;
      case 'grenade':
        this.events.emit('grenade', m);
        break;
      case 'ping':
        this.events.emit('ping', m);
        break;
      case 'respawn':
        this.events.emit('respawn', m);
        break;
      case 'vitals':
        this.events.emit('vitals', m);
        break;
      case 'downed':
        this.events.emit('downed', m);
        break;
      case 'revive':
        this.events.emit('revive', m);
        break;
      case 'revived':
        this.events.emit('revived', m);
        break;
      case 'round':
        this.lobby = { ...this.lobby, round: m.round };
        this.events.emit('round', m);
        break;
      case 'end':
        this.events.emit('end', m);
        break;
    }
  }
}
