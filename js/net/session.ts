// Session implementations + entry points (createRoom / joinRoom / listRooms).
import type { Loadout } from '../weapons/loadout.ts';
import type { SkinKey } from '../skins/definitions.ts';
import type Peer from 'peerjs';
import type { DataConnection } from 'peerjs';
import { Client } from './client.ts';
import { getPoseEyeY, Host } from './host.ts';
import type { HostConn } from './host.ts';
import { createPeer, describePeerError, NetError, waitPeerOpen } from './transport.ts';
import { DEFAULT_GAME_MODE, isCameraMode, isGameMode, ROOM_PREFIX } from './protocol.ts';
import { DEFAULT_MAP, MAPS, isMapKey } from '../maps/definitions.ts';
import { getBombSites } from '../maps/bomb-sites.ts';
import { findRandomSpawn, findTeamSpawn, botMoveBlocked, botGroundHeight } from '../world/spawn.ts';
import {
  getWeaponDropPositionAt,
  hasWeaponDropLineOfSight,
  pointsAtWeaponDrop,
} from '../systems/weapon-drops.ts';
import { WEAPON_INTERACT_RANGE } from '../weapons/inventory.ts';
import type { GrenadeThrow } from './protocol.ts';
import type {
  ClientMsg,
  HoldActionKind,
  HostMsg,
  LobbyState,
  NetMode,
  PoseState,
  PingTarget,
  RoomConfig,
  RoomListing,
  Session,
  SessionEvents,
  TeamId,
  WeaponAction,
  WeaponPose,
} from './protocol.ts';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ROOM_HEARTBEAT_MS = 3000;

function randomCode(): string {
  let s = '';
  for (let i = 0; i < 4; i++) s += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)] ?? 'A';
  return s;
}

function normalizeCode(code: string): string {
  return code.trim().toUpperCase();
}

class HostSession implements Session {
  readonly isHost = true;
  private left = false;
  private hb: ReturnType<typeof setInterval> | null = null;
  private readonly offLobby: () => void;

  constructor(
    readonly mode: NetMode,
    private readonly peer: Peer,
    private readonly host: Host,
    readonly code: string,
  ) {
    peer.on('connection', (c: DataConnection) => this.accept(c));
    peer.on('disconnected', () => {
      if (!this.left && !peer.destroyed) peer.reconnect();
    });
    peer.on('error', (e: unknown) =>
      console.warn('[host] peer error', describePeerError(e).message),
    );
    peer.on('close', () => {
      if (!this.left) this.host.events.emit('closed', 'Connection lost');
    });
    if (this.listed) {
      this.offLobby = host.events.on('lobby', () => void this.publish());
      this.hb = setInterval(() => void this.publish(), ROOM_HEARTBEAT_MS);
      void this.publish();
    } else {
      this.offLobby = () => undefined;
    }
  }

  /** Public rooms (both modes) are registered with the server's room directory. */
  private get listed(): boolean {
    return this.host.lobby.config.visibility !== 'private';
  }
  get myId(): string {
    return this.host.selfId;
  }
  get voicePeer(): Peer {
    return this.peer;
  }
  get lobby(): LobbyState {
    return this.host.lobby;
  }
  private get playing(): boolean {
    return this.host.lobby.phase === 'playing';
  }

  on<K extends keyof SessionEvents>(ev: K, fn: SessionEvents[K]): () => void {
    return this.host.events.on(ev, fn);
  }
  setTeam(team: TeamId): void {
    this.host.setTeam(this.myId, team);
  }
  setReady(ready: boolean): void {
    this.host.setReady(this.myId, ready);
  }
  setLoadout(loadout: Loadout): void {
    this.host.setLoadout(this.myId, loadout);
  }
  setSkin(skin: SkinKey): void {
    this.host.setSkin(this.myId, skin);
  }
  /** Force start (UI gates the button on canStartLobby; also used for solo testing). */
  startMatch(): void {
    this.host.startMatch();
  }
  returnToLobby(): void {
    this.host.returnToLobby();
  }
  addBot(team: TeamId): void {
    this.host.addBot(team);
  }
  removeBot(team: TeamId): void {
    this.host.removeBot(team);
  }
  sendPose(s: PoseState, weapons: WeaponPose): void {
    if (this.playing) this.host.pose(this.myId, s, weapons);
  }
  sendWeaponAction(revision: number, action: WeaponAction): void {
    if (this.playing) this.host.weaponAction(this.myId, revision, action);
  }
  sendShot(m: Omit<Extract<ClientMsg, { t: 'shot' }>, 't'>): void {
    if (this.playing) this.host.shot(this.myId, m);
  }
  sendHit(target: string, damage: number, headshot = false): void {
    if (this.playing) this.host.hit(this.myId, target, damage, headshot);
  }
  sendGrenade(g: GrenadeThrow): void {
    if (this.playing) this.host.grenade(this.myId, g);
  }
  sendGrenadePickup(id: number, automatic: boolean): void {
    if (this.playing) this.host.pickupGrenade(this.myId, id, automatic);
  }
  sendGrenadeHit(target: string, damage: number): void {
    if (this.playing) this.host.hit(this.myId, target, damage, false, true);
  }
  sendPing(target: PingTarget): void {
    if (this.playing) this.host.ping(this.myId, target);
  }
  sendActionStart(kind: HoldActionKind, target?: string): void {
    if (this.playing) this.host.actionStart(this.myId, kind, target);
  }
  sendActionCancel(): void {
    if (this.playing) this.host.actionCancel(this.myId);
  }
  sendPlate(): void {
    if (this.playing) this.host.plate(this.myId);
  }

  leave(): void {
    if (this.left) return;
    this.left = true;
    this.offLobby();
    if (this.hb) clearInterval(this.hb);
    if (this.listed) {
      fetch(`/lan/rooms/${encodeURIComponent(this.code)}`, {
        method: 'DELETE',
        keepalive: true,
      }).catch(() => undefined);
    }
    this.host.stop();
    try {
      this.peer.destroy();
    } catch {
      /* ignore */
    }
  }

  private accept(c: DataConnection): void {
    if (c.metadata?.kind === 'voice-control') return;
    let registered = false;
    const adapter: HostConn = {
      id: c.peer,
      send: (m: HostMsg) => {
        if (c.open) void c.send(m);
      },
      close: () => {
        try {
          c.close();
        } catch {
          /* ignore */
        }
      },
    };
    const register = (): void => {
      if (registered) return;
      registered = true;
      this.host.addConn(adapter);
    };
    c.on('data', (d: unknown) => {
      if (registered) this.host.handleMessage(c.peer, d);
    });
    c.on('close', () => {
      if (registered) this.host.removeConn(c.peer);
    });
    c.on('error', () => {
      if (registered) this.host.removeConn(c.peer);
    });
    if (c.open) register();
    else c.on('open', register);
  }

  private async publish(): Promise<void> {
    if (this.left) return;
    const l = this.host.lobby;
    const body: RoomListing = {
      code: this.code,
      name: l.config.name,
      players: l.players.length,
      maxPlayers: l.config.maxPlayers,
      maxScore: l.config.maxScore,
      mode: l.config.mode,
      map: l.config.map,
      camera: l.config.camera,
      phase: l.phase,
      net: this.mode,
      visibility: 'public',
    };
    try {
      await fetch(`/lan/rooms/${encodeURIComponent(this.code)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        keepalive: true,
      });
    } catch {
      /* room directory unreachable; retry on next heartbeat */
    }
  }
}

class ClientSession implements Session {
  readonly isHost = false;
  private playing = false;

  constructor(
    readonly mode: NetMode,
    private readonly client: Client,
  ) {
    client.events.on('start', () => {
      this.playing = true;
    });
    client.events.on('end', () => {
      this.playing = false;
    });
    client.events.on('lobby', (lobby) => {
      this.playing = lobby.phase === 'playing';
    });
  }

  get myId(): string {
    return this.client.myId;
  }
  get voicePeer(): Peer | null {
    return this.client.voicePeer;
  }
  get code(): string {
    return this.client.code;
  }
  get lobby(): LobbyState {
    return this.client.lobby;
  }

  on<K extends keyof SessionEvents>(ev: K, fn: SessionEvents[K]): () => void {
    return this.client.events.on(ev, fn);
  }
  setTeam(team: TeamId): void {
    this.client.send({ t: 'setTeam', team });
  }
  setReady(ready: boolean): void {
    this.client.send({ t: 'ready', ready });
  }
  setLoadout(loadout: Loadout): void {
    this.client.send({ t: 'loadout', loadout });
  }
  setSkin(skin: SkinKey): void {
    this.client.send({ t: 'skin', skin });
  }
  startMatch(): void {
    /* host only */
  }
  returnToLobby(): void {
    if (this.playing) this.client.send({ t: 'returnToLobby' });
  }
  sendPose(s: PoseState, weapons: WeaponPose): void {
    if (this.playing) this.client.send({ t: 'pose', s, weapons });
  }
  sendWeaponAction(revision: number, action: WeaponAction): void {
    if (this.playing) this.client.send({ t: 'weaponAction', revision, ...action });
  }
  sendShot(m: Omit<Extract<ClientMsg, { t: 'shot' }>, 't'>): void {
    if (this.playing) this.client.send({ t: 'shot', ...m });
  }
  sendHit(target: string, damage: number, headshot = false): void {
    if (this.playing)
      this.client.send({ t: 'hit', target, damage, ...(headshot ? { headshot } : {}) });
  }
  sendGrenade(g: GrenadeThrow): void {
    if (this.playing) this.client.send({ t: 'grenade', ...g });
  }
  sendGrenadePickup(id: number, automatic: boolean): void {
    if (this.playing) this.client.send({ t: 'grenadePickup', id, automatic });
  }
  sendGrenadeHit(target: string, damage: number): void {
    if (this.playing) this.client.send({ t: 'hit', target, damage, grenade: true });
  }
  sendPing(target: PingTarget): void {
    if (this.playing) this.client.send({ t: 'ping', target });
  }
  sendActionStart(kind: HoldActionKind, target?: string): void {
    if (this.playing)
      this.client.send({ t: 'actionStart', kind, ...(target === undefined ? {} : { target }) });
  }
  sendActionCancel(): void {
    if (this.playing) this.client.send({ t: 'actionCancel' });
  }
  sendPlate(): void {
    if (this.playing) this.client.send({ t: 'plate' });
  }
  leave(): void {
    this.client.leave();
  }
}

export async function createRoom(
  mode: NetMode,
  playerName: string,
  config: RoomConfig,
): Promise<Session> {
  let lastErr: Error = new NetError('Could not create room', 'unknown');
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = randomCode();
    let peer: Peer | null = null;
    try {
      peer = await createPeer(mode, ROOM_PREFIX + code);
      await waitPeerOpen(peer);
    } catch (e) {
      try {
        peer?.destroy();
      } catch {
        /* ignore */
      }
      lastErr = e instanceof Error ? e : lastErr;
      if (e instanceof NetError && e.kind === 'unavailable-id') continue;
      throw lastErr;
    }
    if (!peer) throw lastErr;
    const map = MAPS[isMapKey(config.map) ? config.map : DEFAULT_MAP];
    const bomb = config.mode === 'bomb';
    const host = new Host(peer.id, playerName, config, {
      spawnFinder: findRandomSpawn,
      botBlocked: (x, y, z) => botMoveBlocked(x, y, z),
      botGround: (x, z, y) => botGroundHeight(x, z, y),
      // map team spawns in tdm/bomb; bomb falls back to the protocol spawns (never random)
      teamSpawnFinder: (team, rand, index) => findTeamSpawn(team, rand, index, bomb),
      bombSites: getBombSites(map),
      placeWeaponDrop: (pose, forward) =>
        getWeaponDropPositionAt(pose.x, pose.y, pose.z, pose.yaw, forward),
      isWeaponDropVisible: (pose, drop) =>
        hasWeaponDropLineOfSight(pose.x, getPoseEyeY(pose), pose.z, drop),
      isWeaponDropTargeted: (pose, drop) => {
        const eyeY = getPoseEyeY(pose);
        const distance = Math.hypot(pose.x - drop.x, eyeY - drop.y, pose.z - drop.z);
        const horizontal = Math.cos(pose.pitch);
        return (
          distance <= WEAPON_INTERACT_RANGE &&
          pointsAtWeaponDrop(
            pose.x,
            eyeY,
            pose.z,
            -Math.sin(pose.yaw) * horizontal,
            Math.sin(pose.pitch),
            -Math.cos(pose.yaw) * horizontal,
            drop,
          )
        );
      },
    });
    return new HostSession(mode, peer, host, code);
  }
  throw lastErr;
}

export async function joinRoom(mode: NetMode, playerName: string, code: string): Promise<Session> {
  const c = normalizeCode(code);
  if (!/^[A-Z0-9]{4}$/.test(c)) throw new Error('Room code must be 4 letters/digits');
  const client = new Client(mode, c);
  await client.connect(playerName);
  return new ClientSession(mode, client);
}

/** Shape-checks a room directory response; keeps only public rooms of `mode`. */
export function parseRoomListings(data: unknown, mode: NetMode): RoomListing[] {
  if (!Array.isArray(data)) return [];
  const out: RoomListing[] = [];
  for (const d of data) {
    if (typeof d !== 'object' || d === null) continue;
    const o = d as Record<string, unknown>;
    if (typeof o.code !== 'string' || typeof o.name !== 'string') continue;
    const net =
      o.net === 'internet' ? 'internet' : o.net === undefined || o.net === 'lan' ? 'lan' : null;
    if (net !== mode || (o.visibility !== undefined && o.visibility !== 'public')) continue;
    const phase = o.phase === 'playing' || o.phase === 'ended' ? o.phase : 'lobby';
    out.push({
      code: o.code,
      name: o.name,
      players: Number(o.players) || 0,
      maxPlayers: Number(o.maxPlayers) || 0,
      maxScore: Number(o.maxScore) || 0,
      mode: isGameMode(o.mode) ? o.mode : DEFAULT_GAME_MODE,
      map: isMapKey(o.map) ? o.map : DEFAULT_MAP,
      camera: isCameraMode(o.camera) ? o.camera : 'free',
      phase,
      net,
      visibility: 'public',
    });
  }
  return out;
}

/** Public rooms on this server for `mode` (LAN or internet). */
export async function listRooms(mode: NetMode): Promise<RoomListing[]> {
  try {
    const r = await fetch(`/lan/rooms?net=${mode}`);
    if (!r.ok) return [];
    return parseRoomListings(await r.json(), mode);
  } catch {
    return [];
  }
}
