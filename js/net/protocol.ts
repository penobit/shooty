// SHARED CONTRACT for both multiplayer modes (internet + LAN). Do not change shapes
// without updating every consumer. Topology: STAR. The room creator is the HOST; every other
// player has ONE PeerJS DataConnection to the host. The host is authoritative for teams, hp,
// kills, score, respawns and match end, and relays player states to everyone.

import type { MapKey } from '../maps/definitions.ts';
import type { DroppedWeapon, FirearmLoadout, WeaponSlots } from '../weapons/inventory.ts';
import type { KitKey } from '../weapons/kits.ts';
import type { FirearmKey, FiringHand, WeaponKey } from '../weapons/types.ts';
import type { GrenadeKind } from '../weapons/grenades.ts';

export type TeamId = 0 | 1; // 0 = RED, 1 = BLUE
export const TEAM_NAMES = ['RED', 'BLUE'] as const;
export const TEAM_COLORS = [0xe03a3a, 0x3a7be0] as const;

export const DEFAULT_MAX_SCORE = 30; // team kills needed to win
export const MAX_PLAYERS = 8;
export const ROOM_PREFIX = 'tfps-'; // PeerJS id of a host = ROOM_PREFIX + roomCode
export const STATE_HZ = 20; // client -> host pose send rate
export const RESPAWN_SECONDS = 3;

export type NetMode = 'internet' | 'lan';

// 'free' lets each player switch FPP/TPP with Z; the other values lock the match view.
export type CameraMode = 'free' | 'tpp' | 'fpp';
export const CAMERA_MODES: readonly CameraMode[] = ['free', 'tpp', 'fpp'];

export function isCameraMode(value: unknown): value is CameraMode {
  return value === 'free' || value === 'tpp' || value === 'fpp';
}

export interface RoomConfig {
  name: string; // display name of the room
  maxScore: number; // default DEFAULT_MAX_SCORE
  maxPlayers: number; // <= MAX_PLAYERS
  map: MapKey; // arena both teams play on
  camera: CameraMode; // camera rule chosen by the room creator
}

export interface PlayerInfo {
  id: string; // PeerJS peer id (host's id = ROOM_PREFIX+code)
  name: string;
  team: TeamId;
  kills: number;
  deaths: number;
  alive: boolean;
}

// Pose of one player, sent client->host at STATE_HZ and relayed host->others.
export interface PoseState {
  x: number;
  y: number; // feet Y (NOT eye height)
  eyeHeight?: number;
  z: number;
  yaw: number;
  pitch: number;
  moving: boolean;
  sprinting: boolean;
  crouched: boolean;
  prone: boolean;
  sliding: boolean;
  weapon: string; // WeaponKey
}

export interface WeaponPose {
  revision: number;
  kit: KitKey;
  ammo: [number, number];
}

export type WeaponAction =
  | { targetId: number | null; automatic: boolean }
  | { purchase: FirearmKey };

export interface WeaponChange {
  slots: WeaponSlots;
  equipped: WeaponKey | null;
  pickedUp: Pick<DroppedWeapon, 'weapon' | 'ammo'> | null;
}

// A thrown grenade: release point and velocity. Every client simulates the same flight.
export interface GrenadeThrow {
  kind: GrenadeKind;
  ox: number;
  oy: number;
  oz: number;
  vx: number;
  vy: number;
  vz: number;
}

export type PingTarget =
  | { kind: 'place'; x: number; y: number; z: number }
  | { kind: 'enemy'; id: string };

export interface LobbyState {
  config: RoomConfig;
  players: PlayerInfo[];
  scores: [number, number]; // team kills
  phase: 'lobby' | 'playing' | 'ended';
}

// client -> host
export type ClientMsg =
  | { t: 'join'; name: string; team?: TeamId }
  | { t: 'setTeam'; team: TeamId }
  | { t: 'pose'; s: PoseState; weapons?: WeaponPose }
  | ({ t: 'weaponAction'; revision: number } & WeaponAction)
  | {
      t: 'shot';
      weapon: string;
      hand?: FiringHand;
      ox: number;
      oy: number;
      oz: number;
      dx: number;
      dy: number;
      dz: number;
    } // cosmetic fire event
  | { t: 'hit'; target: string; damage: number; headshot?: boolean; grenade?: true } // shooter-reported damage, host validates (alive, different team, sane damage, rate); grenade = HE blast
  | ({ t: 'grenade' } & GrenadeThrow) // host checks the per-life count, then relays it
  | { t: 'ping'; target: PingTarget }
  | { t: 'start' }; // host only (also callable locally)

// host -> client(s)
export type HostMsg =
  | { t: 'welcome'; you: string; lobby: LobbyState }
  | { t: 'lobby'; lobby: LobbyState }
  | { t: 'reject'; reason: string }
  | { t: 'start' } // match begins; clients spawn
  | { t: 'poses'; poses: Record<string, PoseState> } // everyone except the receiver
  | { t: 'weaponDrops'; drops: DroppedWeapon[] }
  | { t: 'weaponAction'; revision: number; change: WeaponChange | null }
  | {
      t: 'shot';
      id: string;
      weapon: string;
      hand?: FiringHand;
      ox: number;
      oy: number;
      oz: number;
      dx: number;
      dy: number;
      dz: number;
    }
  | { t: 'damage'; target: string; attacker: string; hp: number; zoneKill: boolean } // hp = target's hp after hit
  | {
      t: 'kill';
      victim: string;
      killer: string;
      scores: [number, number];
      weapon: WeaponKey | null;
      headshot: boolean;
      grenade?: true; // killed by an HE grenade
    }
  | ({ t: 'grenade'; id: string } & GrenadeThrow) // relayed to everyone except the thrower
  | { t: 'ping'; player: string; target: PingTarget }
  | {
      t: 'respawn';
      loadout?: FirearmLoadout;
      id: string;
      x: number;
      y: number;
      z: number;
      yaw: number;
      weaponRevision: number;
    }
  | { t: 'end'; winner: TeamId; scores: [number, number] };

// Spawn points per team (feet-level x,z,y). Opposite map ends; verify against world/map.ts walls.
export const TEAM_SPAWNS: Record<TeamId, { x: number; y: number; z: number; yaw: number }[]> = {
  0: [
    { x: -18, y: 0, z: 18, yaw: 0 },
    { x: -10, y: 0, z: 20, yaw: 0 },
    { x: -20, y: 0, z: 10, yaw: 0 },
    { x: -14, y: 0, z: 14, yaw: 0 },
  ],
  1: [
    { x: 18, y: 0, z: -18, yaw: Math.PI },
    { x: 10, y: 0, z: -20, yaw: Math.PI },
    { x: 20, y: 0, z: -10, yaw: Math.PI },
    { x: 14, y: 0, z: -14, yaw: Math.PI },
  ],
};

// ---------------------------------------------------------------------------------------
// SESSION API  (implemented in js/net/session.ts, consumed by UI + gameplay code)
// ---------------------------------------------------------------------------------------
export interface RoomListing {
  code: string; // room code; host peer id = ROOM_PREFIX + code
  name: string;
  players: number;
  maxPlayers: number;
  maxScore: number;
  map: MapKey;
  camera: CameraMode;
  phase: LobbyState['phase'];
}

export interface SessionEvents {
  lobby: (l: LobbyState) => void; // any lobby/roster change (also fired after join)
  start: () => void; // match begins -> gameplay must spawn local player + remote players
  poses: (poses: Record<string, PoseState>) => void;
  weaponDrops: (drops: DroppedWeapon[]) => void;
  weaponAction: (m: Extract<HostMsg, { t: 'weaponAction' }>) => void;
  shot: (m: Extract<HostMsg, { t: 'shot' }>) => void;
  damage: (m: Extract<HostMsg, { t: 'damage' }>) => void;
  kill: (m: Extract<HostMsg, { t: 'kill' }>) => void;
  grenade: (m: Extract<HostMsg, { t: 'grenade' }>) => void;
  ping: (m: Extract<HostMsg, { t: 'ping' }>) => void;
  respawn: (m: Extract<HostMsg, { t: 'respawn' }>) => void;
  end: (m: Extract<HostMsg, { t: 'end' }>) => void;
  closed: (reason: string) => void; // host left / connection lost / rejected
}

export interface Session {
  readonly mode: NetMode;
  readonly isHost: boolean;
  readonly myId: string; // PeerJS id (valid after create/join resolves)
  readonly code: string;
  readonly lobby: LobbyState; // latest known
  on<K extends keyof SessionEvents>(ev: K, fn: SessionEvents[K]): () => void; // returns unsubscribe
  setTeam(team: TeamId): void;
  startMatch(): void; // host only
  sendPose(s: PoseState, weapons: WeaponPose): void; // call at STATE_HZ while playing
  sendWeaponAction(revision: number, action: WeaponAction): void;
  sendShot(m: Omit<Extract<ClientMsg, { t: 'shot' }>, 't'>): void;
  sendHit(target: string, damage: number, headshot?: boolean): void; // damage already includes headshot multiplier
  sendGrenade(g: GrenadeThrow): void;
  sendGrenadeHit(target: string, damage: number): void; // HE blast damage at the target
  sendPing(target: PingTarget): void;
  leave(): void; // close everything; host leaving ends the room
}

// Entry points (js/net/session.ts) — all async, throw Error with a user-readable message.
//   createRoom(mode, playerName, config)  -> Session (caller is host, auto-joined to a team)
//   joinRoom(mode, playerName, code)      -> Session
//   listRooms(mode)                       -> RoomListing[]   ('lan': GET /lan/rooms; 'internet': returns [], codes are shared out-of-band)
// Multiplayer server contract (implemented in server/lan-server.ts; Vite proxies /net and /lan in development):
//   Both modes use PeerJS signalling at path '/net' on the SAME origin/port as the page
//   (client: {host: location.hostname, port: Number(location.port)||80/443, path:'/net', secure: location.protocol==='https:', config:{iceServers:[]}}).
//   Internet room codes only work for players connected to that same server. Without
//   STUN/TURN, peers must be directly reachable for WebRTC to connect across networks.
//   GET    /lan/rooms            -> RoomListing[]  (entries expire 8s after last heartbeat)
//   PUT    /lan/rooms/:code      body RoomListing JSON -> heartbeat/upsert (host calls every 3s)
//   DELETE /lan/rooms/:code      -> remove
