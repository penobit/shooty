// Session implementations + entry points (createRoom / joinRoom / listRooms).
import type { Loadout } from '../weapons/loadout.ts';
import type { SkinKey } from '../skins/definitions.ts';
import { Client } from './client.ts';
import { DEFAULT_GAME_MODE, isCameraMode, isGameMode } from './protocol.ts';
import { DEFAULT_MAP, isMapKey } from '../maps/definitions.ts';
import type {
  GrenadeThrow,
  ClientMsg,
  HoldActionKind,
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

function normalizeCode(code: string): string {
  return code.trim().toUpperCase();
}

class ClientSession implements Session {
  get latencyMs(): number | null {
    return this.client.latencyMs;
  }
  get isHost(): boolean {
    return this.client.isHost;
  }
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
  get ownerId(): string {
    return this.client.ownerId;
  }
  get voiceToken(): string | null {
    return this.client.voiceToken;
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
    this.client.command('startMatch');
  }
  returnToLobby(): void {
    this.client.command('returnToLobby');
  }
  addBot(team: TeamId): void {
    this.client.command('addBot', team);
  }
  removeBot(team: TeamId): void {
    this.client.command('removeBot', team);
  }
  configureLobby(mode: RoomConfig['mode'], map: RoomConfig['map']): void {
    this.client.lobbyCommand('configure', { mode, map });
  }
  kickPlayer(playerId: string): void {
    this.client.lobbyCommand('kick', { playerId });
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
  sendExecution(target: string, kind: import('./protocol.ts').ExecutionKind): void {
    if (this.playing) this.client.send({ t: 'execute', target, kind });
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
  const client = new Client(mode, '');
  await client.create(playerName, config);
  return new ClientSession(mode, client);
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
    const r = await fetch(`/lan/rooms?net=${mode}`, { cache: 'no-store' });
    if (!r.ok) return [];
    return parseRoomListings(await r.json(), mode);
  } catch {
    return [];
  }
}
