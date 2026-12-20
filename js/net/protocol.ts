// Shared multiplayer gameplay contract. The server is authoritative.

import type { MapKey } from '../maps/definitions.ts';
import type { DroppedWeapon, FirearmLoadout, WeaponSlots } from '../weapons/inventory.ts';
import type { Loadout } from '../weapons/loadout.ts';
import type { FiringHand, WeaponKey } from '../weapons/types.ts';
import type { WeaponCustomization } from '../weapons/customization.ts';
import type { TraversalKind } from '../systems/traversal.ts';
import type { SkinKey } from '../skins/definitions.ts';
import type { GrenadeKind } from '../weapons/grenades.ts';

export interface GrenadeThrow {
  kind: GrenadeKind;
  ox: number;
  oy: number;
  oz: number;
  vx: number;
  vy: number;
  vz: number;
}

export type TeamId = 0 | 1; // 0 = RED, 1 = BLUE
export const TEAM_NAMES = ['RED', 'BLUE'] as const;
export const TEAM_COLORS = [0xe03a3a, 0x3a7be0] as const;

export const DEFAULT_MAX_SCORE = 30; // team kills needed to win
export const MAX_PLAYERS = 8;
export const ROOM_PREFIX = 'tfps-'; // Legacy compatibility constant; room owners no longer use this peer ID.
export const STATE_HZ = 20; // client -> host pose send rate
export const RESPAWN_SECONDS = 3;
export const LOADOUT_WINDOW_MS = 15_000;

export type NetMode = 'internet' | 'lan';

// 'free' lets each player switch FPP/TPP with Z; the other values lock the match view.
export type CameraMode = 'free' | 'tpp' | 'fpp';
export const CAMERA_MODES: readonly CameraMode[] = ['free', 'tpp', 'fpp'];

export function isCameraMode(value: unknown): value is CameraMode {
  return value === 'free' || value === 'tpp' || value === 'fpp';
}

// ---------------------------------------------------------------------------------------
// GAME MODES
// ---------------------------------------------------------------------------------------
// tdm  = team deathmatch (respawn, first team to maxScore kills)
// ffa  = free for all (respawn, first PLAYER to maxScore kills; teams ignored)
// bomb = search & destroy (2 teams, no respawn, best of BOMB_ROUNDS, knock-down + revive)
export type GameMode = 'tdm' | 'ffa' | 'bomb';
export const GAME_MODES: readonly GameMode[] = ['tdm', 'ffa', 'bomb'];
export const GAME_MODE_NAMES: Record<GameMode, string> = {
  tdm: 'Team Deathmatch',
  ffa: 'Free For All',
  bomb: 'Search & Destroy',
};
export const DEFAULT_GAME_MODE: GameMode = 'tdm';

export function isGameMode(value: unknown): value is GameMode {
  return value === 'tdm' || value === 'ffa' || value === 'bomb';
}

// ---------------------------------------------------------------------------------------
// VITALS (all modes, solo included). Armor absorbs damage before health.
// ---------------------------------------------------------------------------------------
export const MAX_HP = 100;
export const MAX_ARMOR_HP = 100; // armor points shown by the armor progress bar
export const PLATE_ARMOR = 50; // armor points restored by one plate (key 4)
export const START_PLATES = 2;
export const REGEN_DELAY_MS = 3000; // no damage for this long -> health regenerates
export const REGEN_PER_SEC = 12; // hp per second while regenerating
export const LOW_HEALTH_FRACTION = 0.2; // at/below this hp fraction the screen turns black & white

// ---------------------------------------------------------------------------------------
// BOMB MODE (search & destroy)
// ---------------------------------------------------------------------------------------
export const BOMB_ROUNDS = 5; // best of 5
export const BOMB_ROUNDS_TO_WIN = 3;
export const ROUND_PRE_MS = 5000; // freeze/buy countdown before the round goes live
export const ROUND_TIME_MS = 300_000; // 5 minutes to plant
export const BOMB_FUSE_MS = 90_000; // after plant the clock is set to 90 s
export const ROUND_POST_MS = 6000; // intermission after a round is decided
export const PLANT_TIME_MS = 4000;
export const DEFUSE_TIME_MS = 7000;
export const BOMB_SITE_RADIUS = 4; // default plant zone radius (m)
export const DEFUSE_RANGE = 2; // max distance from the planted bomb to defuse (m)
// Knock-down / revive (bomb mode only)
export const BLEED_OUT_MS = 30_000; // downed and not revived -> dies
export const REVIVE_TIME_MS = 5000; // hold time for a teammate to revive
export const REVIVE_RANGE = 2; // max reviver distance from the downed player (m)
export const REVIVE_HP = 50; // hp after being revived (armor stays 0)
export const DOWNED_HP = 100; // separate "bleed" pool; damage to a downed player drains it
export const DOWNED_MAX_HIT = 30; // per-hit cap while downed, so finishing takes several shots
export const DOWNED_SPEED_MUL = 0.18; // crawl speed multiplier relative to walk speed

export type BombSiteId = 'A' | 'B';
export interface BombSite {
  id: BombSiteId;
  x: number;
  z: number;
  radius: number;
}

export type RoundPhase = 'pre' | 'live' | 'planted' | 'post';
export type RoundEndReason = 'eliminated' | 'time' | 'detonated' | 'defused';
export type BombActionKind = 'plant' | 'defuse';

export interface RoundState {
  round: number; // 1-based
  attackers: TeamId; // team that carries the bomb this round (alternates every round)
  phase: RoundPhase;
  /** Time left in the current phase at send time: pre countdown, round clock, bomb fuse, or intermission. */
  remainingMs: number;
  wins: [number, number]; // rounds won per team
  sites: BombSite[];
  bomb: { site: BombSiteId; x: number; y: number; z: number } | null; // set once planted
  action: { kind: BombActionKind; player: string; remainingMs: number } | null; // plant/defuse in progress
  winner: TeamId | null; // set in 'post'
  reason: RoundEndReason | null; // set in 'post'
}

export type HoldActionKind = 'revive' | BombActionKind;

export interface RoomConfig {
  name: string; // display name of the room
  mode: GameMode;
  maxScore: number; // tdm: team kills to win; ffa: player kills to win; bomb: ignored (rounds)
  maxPlayers: number; // <= MAX_PLAYERS
  map: MapKey; // arena both teams play on
  camera: CameraMode; // camera rule chosen by the room creator
  /** public rooms are listed for quick match / server browser; private rooms join by code only. */
  visibility?: 'public' | 'private';
}

export interface PlayerInfo {
  id: string; // game player id
  name: string;
  team: TeamId;
  kills: number;
  deaths: number;
  alive: boolean;
  downed?: boolean; // bomb mode: knocked down (alive but crawling, can be revived)
  ready?: boolean; // lobby ready-up state
  loadout?: Loadout; // pre-match loadout, shown on lobby avatars
  skin?: SkinKey;
  bot?: boolean; // host-controlled player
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
  /** Active vault/climb/window move and its progress 0..1. */
  traversal?: { kind: TraversalKind; t: number };
  weapon: string; // WeaponKey
  customization?: WeaponCustomization;
  /** Cosmetic first-person state; never used to authorize gameplay. */
  view?: FirstPersonView;
  /** Knocked down (bomb mode). Host-authoritative; the client echoes it for animation. */
  downed?: boolean;
  /** Hold action being performed (revive animation / planting / defusing). */
  action?: HoldActionKind;
}

export interface FirstPersonView {
  position: [number, number, number];
  rotation: [number, number, number];
  cameraOffset: [number, number, number];
  cameraRotation: [number, number, number];
  fov: number;
  visible: boolean;
  ads: number;
  reload: number;
  bolt: number;
  reloadBolt: boolean;
  knifeSwing: number;
  hand: number;
  grenade?: { kind: 'explosive' | 'flash' | 'smoke'; t: number };
  grip?: { obstacleTopY: number; gripX: number; gripZ: number; dirX: number; dirZ: number };
}

export interface WeaponPose {
  revision: number;
  loadout: Loadout; // validated by the host (isValidLoadout)
  ammo: [number, number];
}

export type WeaponAction = { targetId: number | null; automatic: boolean };

export interface WeaponChange {
  slots: WeaponSlots;
  equipped: WeaponKey | null;
  pickedUp: Pick<DroppedWeapon, 'weapon' | 'ammo' | 'customization'> | null;
}

export type PingTarget =
  | { kind: 'place'; x: number; y: number; z: number }
  | { kind: 'enemy'; id: string };

export interface LobbyState {
  config: RoomConfig;
  players: PlayerInfo[];
  scores: [number, number]; // team kills (tdm) / rounds won (bomb) / unused (ffa)
  phase: 'lobby' | 'playing' | 'ended';
  round?: RoundState | null; // bomb mode only
  /** ms left on the auto-start countdown (everyone ready) at broadcast time; null/absent = none. */
  countdownMs?: number | null;
}

/** Auto-start countdown once every player in a startable lobby is ready. */
export const LOBBY_COUNTDOWN_MS = 10_000;

/** ffa: at least 2 players; team modes: at least 2 players with one on each team. */
export function canStartLobby(l: LobbyState): boolean {
  if (l.phase !== 'lobby' || l.players.length < 2) return false;
  if (l.config.mode === 'ffa') return true;
  return l.players.some((p) => p.team === 0) && l.players.some((p) => p.team === 1);
}

// client -> host
export interface GrenadeDrop {
  id: number;
  kind: GrenadeKind;
  count: number;
  x: number;
  y: number;
  z: number;
}

export type ExecutionKind = 'neck-snap' | 'kick-pistol' | 'knife';
export type ExecutionAnchor = Pick<PoseState, 'x' | 'y' | 'z' | 'yaw'>;

export type ClientMsg =
  | { t: 'join'; name: string; team?: TeamId }
  | { t: 'setTeam'; team: TeamId }
  | { t: 'ready'; ready: boolean }
  | { t: 'returnToLobby' }
  | { t: 'loadout'; loadout: Loadout }
  | { t: 'skin'; skin: SkinKey }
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
  | { t: 'hit'; target: string; damage: number; headshot?: boolean; grenade?: true }
  | { t: 'execute'; target: string; kind: ExecutionKind }
  | ({ t: 'grenade' } & GrenadeThrow)
  | { t: 'grenadePickup'; id: number; automatic: boolean }
  | { t: 'ping'; target: PingTarget }
  | { t: 'actionStart'; kind: HoldActionKind; target?: string } // revive needs target (downed teammate id)
  | { t: 'actionCancel' }
  | { t: 'plate' } // client finished applying an armor plate
  | { t: 'start' }; // host only (also callable locally)

// host -> client(s)
export type HostMsg =
  | {
      t: 'execution';
      attacker: string;
      target: string;
      kind: ExecutionKind;
      start?: { attacker: ExecutionAnchor; target: ExecutionAnchor };
    }
  | { t: 'welcome'; you: string; lobby: LobbyState }
  | { t: 'lobby'; lobby: LobbyState }
  | { t: 'readyNotice'; message: string }
  | { t: 'reject'; reason: string }
  | { t: 'start' } // match begins; clients spawn
  | { t: 'poses'; poses: Record<string, PoseState> } // everyone except the receiver
  | { t: 'weaponDrops'; drops: DroppedWeapon[] }
  | { t: 'grenadeDrops'; drops: GrenadeDrop[] }
  | { t: 'grenadeInventory'; explosive: number; secondary: number; kind: 'flash' | 'smoke' }
  | { t: 'weaponAction'; revision: number; change: WeaponChange | null }
  | { t: 'loadoutChange'; revision: number; loadout: Loadout }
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
  | {
      t: 'damage';
      target: string;
      attacker: string;
      hp: number; // target's hp after hit (bleed-out pool while downed)
      zoneKill: boolean;
      armor?: number; // target's armor after hit
      armorBroke?: boolean; // this hit cracked the target's armor (armor went from >0 to 0)
      downed?: boolean; // target is downed after this hit
    }
  | { t: 'vitals'; hp: number; armor: number; plates: number } // sent only to that player (regen, plates, revive)
  | { t: 'downed'; victim: string; attacker: string; bleedMs: number }
  | { t: 'revive'; target: string; reviver: string | null; remainingMs: number } // reviver null = cancelled
  | { t: 'revived'; target: string; reviver: string; hp: number }
  | { t: 'round'; round: RoundState }
  | {
      t: 'kill';
      victim: string;
      killer: string;
      scores: [number, number];
      weapon: WeaponKey | null;
      headshot: boolean;
    }
  | { t: 'ping'; player: string; target: PingTarget }
  | ({ t: 'grenade'; id: string } & GrenadeThrow)
  | {
      t: 'respawn';
      loadout?: FirearmLoadout;
      id: string;
      x: number;
      y: number;
      z: number;
      yaw: number;
      weaponRevision: number;
      loadoutWindowMs?: number;
    }
  | { t: 'end'; winner: TeamId; scores: [number, number]; winnerId?: string }; // ffa: winnerId = winning player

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
  code: string; // room code
  name: string;
  players: number;
  maxPlayers: number;
  maxScore: number;
  mode: GameMode;
  map: MapKey;
  camera: CameraMode;
  phase: LobbyState['phase'];
  /** Which network the room is reachable on (the server registry holds both). Defaults to 'lan'. */
  net?: NetMode;
  /** Only public rooms are listed; always 'public' in listRooms() results. */
  visibility?: 'public' | 'private';
}

export interface SessionEvents {
  execution: (m: Extract<HostMsg, { t: 'execution' }>) => void;
  lobby: (l: LobbyState) => void; // any lobby/roster change (also fired after join)
  readyNotice: (message: string) => void;
  start: () => void; // match begins -> gameplay must spawn local player + remote players
  poses: (poses: Record<string, PoseState>) => void;
  weaponDrops: (drops: DroppedWeapon[]) => void;
  grenadeDrops: (drops: GrenadeDrop[]) => void;
  grenadeInventory: (m: Extract<HostMsg, { t: 'grenadeInventory' }>) => void;
  weaponAction: (m: Extract<HostMsg, { t: 'weaponAction' }>) => void;
  loadoutChange: (m: Extract<HostMsg, { t: 'loadoutChange' }>) => void;
  shot: (m: Extract<HostMsg, { t: 'shot' }>) => void;
  damage: (m: Extract<HostMsg, { t: 'damage' }>) => void;
  kill: (m: Extract<HostMsg, { t: 'kill' }>) => void;
  grenade: (m: Extract<HostMsg, { t: 'grenade' }>) => void;
  ping: (m: Extract<HostMsg, { t: 'ping' }>) => void;
  respawn: (m: Extract<HostMsg, { t: 'respawn' }>) => void;
  vitals: (m: Extract<HostMsg, { t: 'vitals' }>) => void;
  downed: (m: Extract<HostMsg, { t: 'downed' }>) => void;
  revive: (m: Extract<HostMsg, { t: 'revive' }>) => void;
  revived: (m: Extract<HostMsg, { t: 'revived' }>) => void;
  round: (m: Extract<HostMsg, { t: 'round' }>) => void;
  end: (m: Extract<HostMsg, { t: 'end' }>) => void;
  closed: (reason: string) => void; // host left / connection lost / rejected
}

export interface Session {
  /** Latest application-level round-trip time to the game server, in milliseconds. */
  readonly latencyMs?: number | null;
  /** Credential for the room's separate WebSocket voice relay. */
  readonly voiceToken?: string | null;
  readonly mode: NetMode;
  readonly isHost: boolean;
  readonly ownerId?: string; // current room owner; may change when a player leaves
  readonly myId: string; // player id (valid after create/join resolves)
  readonly code: string;
  readonly lobby: LobbyState; // latest known
  on<K extends keyof SessionEvents>(ev: K, fn: SessionEvents[K]): () => void; // returns unsubscribe
  setTeam(team: TeamId): void;
  setReady(ready: boolean): void; // lobby ready-up
  setLoadout(loadout: Loadout): void; // lobby: announce the chosen loadout
  setSkin(skin: SkinKey): void;
  startMatch(): void; // host only
  /** host only: after the match ended, bring everyone back to the ready-up lobby. */
  returnToLobby?(): void;
  addBot?(team: TeamId): void;
  removeBot?(team: TeamId): void;
  configureLobby?(mode: GameMode, map: MapKey): void;
  kickPlayer?(playerId: string): void;
  sendPose(s: PoseState, weapons: WeaponPose): void; // call at STATE_HZ while playing
  sendWeaponAction(revision: number, action: WeaponAction): void;
  sendShot(m: Omit<Extract<ClientMsg, { t: 'shot' }>, 't'>): void;
  sendExecution?(target: string, kind: ExecutionKind): void;
  sendHit(target: string, damage: number, headshot?: boolean): void; // damage already includes headshot multiplier
  sendGrenade(g: GrenadeThrow): void;
  sendGrenadePickup?(id: number, automatic: boolean): void;
  sendGrenadeHit(target: string, damage: number): void;
  sendPing(target: PingTarget): void;
  sendActionStart(kind: HoldActionKind, target?: string): void; // hold F: revive / plant / defuse
  sendActionCancel(): void;
  sendPlate(): void; // armor plate applied locally; host validates plates/armor
  leave(): void; // disconnect; ownership transfers if other players remain
}

// Entry points (js/net/session.ts) — all async, throw Error with a user-readable message.
//   createRoom(mode, playerName, config)  -> Session (caller is initial owner)
//   joinRoom(mode, playerName, code)      -> Session
//   listRooms(mode)                       -> RoomListing[]   (public rooms: GET /lan/rooms?net=<mode>)
//   findMatch(...) (js/net/matchmaking.ts) -> quick match: join a listed public room or create one
// Multiplayer server contract (same origin; Vite proxies /net and /lan in development):
//   WebSocket /net/game carries room creation, joining, gameplay and owner commands.
//   The server hosts gameplay and transfers ownership when the current owner leaves.
//   WebSocket /net/voice relays voice within the authenticated player's room.
//   GET /lan/rooms?net=lan|internet lists public rooms; private rooms join by code only.
