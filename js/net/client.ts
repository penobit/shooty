// Client side of a room: one DataConnection to the host.
import type Peer from 'peerjs';
import type { DataConnection } from 'peerjs';
import { Emitter } from './emitter.ts';
import {
  createPeer,
  describePeerError,
  NET_TIMEOUT_MS,
  NetError,
  waitConnOpen,
  waitPeerOpen,
} from './transport.ts';
import { parseHostMsg } from './validate.ts';
import { ROOM_PREFIX } from './protocol.ts';
import type { ClientMsg, HostMsg, LobbyState, NetMode, SessionEvents, TeamId } from './protocol.ts';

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
  get voicePeer(): Peer | null {
    return this.peer;
  }
  private conn: DataConnection | null = null;
  private leaving = false;
  private closedEmitted = false;
  private onWelcome: ((m: Extract<HostMsg, { t: 'welcome' }>) => void) | null = null;
  private onReject: ((reason: string) => void) | null = null;

  constructor(
    readonly mode: NetMode,
    readonly code: string,
  ) {}

  /** Connects, joins and resolves after the host's welcome. Throws readable errors. */
  async connect(name: string, team?: TeamId): Promise<void> {
    try {
      const peer = await createPeer(this.mode);
      this.peer = peer;
      peer.on('error', (e: unknown) => {
        // A voice peer may be unavailable while they are loading into the match;
        // that must not disconnect the game from its host.
        if (
          typeof e === 'object' &&
          e !== null &&
          'type' in e &&
          e.type === 'peer-unavailable' &&
          this.conn?.open
        )
          return;
        if (this.conn?.open) this.emitClosed(describePeerError(e).message);
      });
      peer.on('disconnected', () => {
        // signalling lost; the data connection can survive
        if (!this.leaving && !peer.destroyed) peer.reconnect();
      });
      await waitPeerOpen(peer);
      this.myId = peer.id;
      const conn = peer.connect(ROOM_PREFIX + this.code, { serialization: 'json', reliable: true });
      this.conn = conn;
      conn.on('data', (d: unknown) => this.onData(d));
      conn.on('close', () => this.emitClosed('Host left the room'));
      conn.on('error', (e: unknown) => this.emitClosed(describePeerError(e).message));
      await waitConnOpen(peer, conn);

      const welcome = new Promise<Extract<HostMsg, { t: 'welcome' }>>((resolve, reject) => {
        const timer = setTimeout(
          () => reject(new NetError('Host did not respond', 'timeout')),
          NET_TIMEOUT_MS,
        );
        this.onWelcome = (m) => {
          clearTimeout(timer);
          resolve(m);
        };
        this.onReject = (r) => {
          clearTimeout(timer);
          reject(new NetError(r, 'rejected'));
        };
        conn.on('close', () => {
          clearTimeout(timer);
          reject(new NetError('Connection closed', 'closed'));
        });
      });
      const join: ClientMsg = team === undefined ? { t: 'join', name } : { t: 'join', name, team };
      void conn.send(join);
      const w = await welcome;
      this.onWelcome = null;
      this.onReject = null;
      this.myId = w.you;
      this.lobby = w.lobby;
      this.events.emit('lobby', w.lobby);
    } catch (e) {
      this.leaving = true;
      this.destroy();
      throw e instanceof Error ? e : new Error('Connection failed');
    }
  }

  send(m: ClientMsg): void {
    const c = this.conn;
    if (!c || !c.open) return;
    try {
      void c.send(m);
    } catch (e) {
      console.error('[client] send failed', e);
    }
  }

  leave(): void {
    this.leaving = true;
    this.destroy();
    this.events.clear();
  }

  private destroy(): void {
    try {
      this.conn?.close();
    } catch {
      /* ignore */
    }
    try {
      this.peer?.destroy();
    } catch {
      /* ignore */
    }
  }

  private emitClosed(reason: string): void {
    if (this.leaving || this.closedEmitted) return;
    this.closedEmitted = true;
    this.events.emit('closed', reason);
    this.destroy();
  }

  private onData(raw: unknown): void {
    const m = parseHostMsg(raw);
    if (!m) return;
    switch (m.t) {
      case 'welcome':
        this.onWelcome?.(m);
        break;
      case 'reject': {
        if (this.onReject) this.onReject(m.reason);
        else this.emitClosed(m.reason);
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
