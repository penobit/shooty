import { Host, type HostConn } from '../js/net/host.ts';
import { DEFAULT_MAP, MAPS, isMapKey } from '../js/maps/definitions.ts';
import { RoomGeometry } from './room-geometry.ts';
import {
  DEFAULT_GAME_MODE,
  MAX_PLAYERS,
  isCameraMode,
  isGameMode,
  type NetMode,
  type RoomConfig,
  type RoomListing,
} from '../js/net/protocol.ts';

export interface GameSocket {
  send(data: string): unknown;
  close(): unknown;
}
interface Room {
  code: string;
  net: NetMode;
  ownerId: string;
  host: Host;
  players: Map<string, GameSocket>;
}

function configOf(value: unknown): RoomConfig | null {
  if (!value || typeof value !== 'object') return null;
  const c = value as Record<string, unknown>;
  if (
    typeof c.name !== 'string' ||
    typeof c.maxScore !== 'number' ||
    !Number.isFinite(c.maxScore) ||
    typeof c.maxPlayers !== 'number' ||
    !Number.isFinite(c.maxPlayers)
  )
    return null;
  return {
    name: c.name,
    mode: isGameMode(c.mode) ? c.mode : DEFAULT_GAME_MODE,
    maxScore: Math.min(1000, Math.max(1, Math.floor(c.maxScore))),
    maxPlayers: Math.min(MAX_PLAYERS, Math.max(2, Math.floor(c.maxPlayers))),
    map: isMapKey(c.map) ? c.map : DEFAULT_MAP,
    camera: isCameraMode(c.camera) ? c.camera : 'free',
    visibility: c.visibility === 'private' ? 'private' : 'public',
  };
}

export class GameRooms {
  private readonly rooms = new Map<string, Room>();
  private readonly members = new Map<GameSocket, { room: Room; id: string }>();
  private readonly ids = new Set<string>();

  private send(socket: GameSocket, value: unknown): void {
    socket.send(JSON.stringify(value));
  }
  private error(socket: GameSocket, message: string): void {
    this.send(socket, { type: 'error', message });
  }
  private conn(socket: GameSocket, id: string): HostConn {
    return {
      id,
      send: (message) => this.send(socket, { type: 'game', message }),
      close: () => {
        socket.close();
      },
    };
  }
  message(socket: GameSocket, raw: unknown): void {
    if (typeof raw !== 'string' || raw.length > 65536) return this.error(socket, 'Invalid message');
    let value: unknown;
    try {
      value = JSON.parse(raw);
    } catch {
      return this.error(socket, 'Invalid JSON');
    }
    if (!value || typeof value !== 'object' || Array.isArray(value))
      return this.error(socket, 'Invalid message');
    const m = value as Record<string, unknown>;
    const member = this.members.get(socket);
    if (member) {
      const { room, id } = member;
      if (m.type === 'game') room.host.handleMessage(id, m.message);
      else if (m.type === 'command') {
        if (room.ownerId !== id) return this.error(socket, 'Owner only');
        if (m.command === 'startMatch') room.host.startMatch();
        else if (m.command === 'returnToLobby') room.host.returnToLobby();
        else if (
          (m.command === 'addBot' || m.command === 'removeBot') &&
          (m.team === 0 || m.team === 1)
        ) {
          if (m.command === 'addBot') room.host.addBot(m.team);
          else room.host.removeBot(m.team);
        } else this.error(socket, 'Invalid command');
      } else this.error(socket, 'Already joined');
      return;
    }
    if (
      (m.type !== 'create' && m.type !== 'join') ||
      (m.mode !== 'lan' && m.mode !== 'internet') ||
      typeof m.name !== 'string' ||
      typeof m.voiceId !== 'string' ||
      !/^[A-Za-z0-9_-]{1,128}$/.test(m.voiceId) ||
      m.voiceId.startsWith('bot-')
    )
      return this.error(socket, 'Invalid join request');
    const id = m.voiceId;
    if (this.ids.has(id)) return this.error(socket, 'Player ID already in use');
    if (m.type === 'create') {
      const config = configOf(m.config);
      if (!config) return this.error(socket, 'Invalid room configuration');
      let code: string;
      do {
        code = Math.random().toString(36).slice(2, 6).toUpperCase().padEnd(4, '0');
      } while (this.rooms.has(code));
      const host = new Host(id, m.name, config, {
        ...new RoomGeometry(MAPS[config.map]).options(),
        selfConn: this.conn(socket, id),
        ownerOnlyReturn: true,
      });
      const room: Room = { code, net: m.mode, ownerId: id, host, players: new Map([[id, socket]]) };
      this.rooms.set(code, room);
      this.members.set(socket, { room, id });
      this.ids.add(id);
      this.send(socket, { type: 'created', code, id, ownerId: id });
      this.send(socket, { type: 'game', message: { t: 'welcome', you: id, lobby: host.lobby } });
      return;
    }
    const room = typeof m.code === 'string' ? this.rooms.get(m.code.toUpperCase()) : undefined;
    if (!room || room.net !== m.mode) return this.error(socket, 'Room not found');
    if (room.host.lobby.phase !== 'lobby') return this.error(socket, 'Match already in progress');
    if (room.host.lobby.players.length >= room.host.lobby.config.maxPlayers)
      return this.error(socket, 'Room is full');
    room.players.set(id, socket);
    this.members.set(socket, { room, id });
    this.ids.add(id);
    this.send(socket, { type: 'joined', code: room.code, id, ownerId: room.ownerId });
    room.host.addConn(this.conn(socket, id));
    room.host.handleMessage(id, { t: 'join', name: m.name });
  }
  close(socket: GameSocket): void {
    const member = this.members.get(socket);
    if (!member) return;
    const { room, id } = member;
    this.members.delete(socket);
    this.ids.delete(id);
    room.players.delete(id);
    if (!room.players.size) {
      this.rooms.delete(room.code);
      room.host.stop();
      return;
    }
    if (room.ownerId === id) {
      const next = room.players.keys().next().value;
      if (next !== undefined) {
        room.ownerId = next;
        room.host.setOwner(next);
        for (const player of room.players.values())
          this.send(player, { type: 'owner', ownerId: next });
      }
    }
    room.host.removeConn(id);
  }
  has(code: string): boolean {
    return this.rooms.has(code);
  }
  listings(net: NetMode): RoomListing[] {
    return [...this.rooms.values()].flatMap((room) => {
      const lobby = room.host.lobby;
      if (room.net !== net || lobby.config.visibility === 'private') return [];
      return [
        {
          ...lobby.config,
          visibility: 'public' as const,
          code: room.code,
          players: lobby.players.length,
          phase: lobby.phase,
          net: room.net,
        },
      ];
    });
  }
  stop(): void {
    for (const room of this.rooms.values()) room.host.stop();
    this.rooms.clear();
    this.members.clear();
    this.ids.clear();
  }
}
