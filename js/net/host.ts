// Authoritative room logic. Transport-agnostic: connections are injected via HostConn so the
// rules can be tested without WebRTC.
import { Emitter } from './emitter.ts';
import {
  parseClientMsg,
  cleanName,
  isVisibility,
  isWeaponKey,
  parseLoadout,
  sanitizeLoadout,
} from './validate.ts';
import { DEFAULT_MAP, MAPS, isMapKey } from '../maps/definitions.ts';
import { getBombSites } from '../maps/bomb-sites.ts';
import { applyDamage, applyDownedDamage, applyPlate, regenerate } from '../systems/vitals.ts';
import { executionPositionValid } from '../systems/execution-geometry.ts';
import { loadoutWeapons, sameLoadout, type Loadout } from '../weapons/loadout.ts';
import { isSkinKey, type SkinKey } from '../skins/definitions.ts';
import { WEAPON_MAG_SIZE, type WeaponKey } from '../weapons/types.ts';
import { type WeaponCustomization } from '../weapons/customization.ts';
import { KNIFE_SLASH, KNIFE_STAB } from '../weapons/melee.ts';
import { GRENADE_MAX_SPEED, HE_MAX_DAMAGE } from '../weapons/grenades.ts';
import type { GrenadeDrop, GrenadeThrow } from './protocol.ts';
import {
  getWeaponSlot,
  type DroppedWeapon,
  type FirearmLoadout,
  type WeaponSlots,
} from '../weapons/inventory.ts';
import {
  canTargetDrop,
  defaultDropPosition,
  getPoseEyeY,
  isWalkingOverDrop,
} from './host-drop-geometry.ts';
export { getPoseEyeY } from './host-drop-geometry.ts';
import {
  BLEED_OUT_MS,
  BOMB_FUSE_MS,
  BOMB_ROUNDS,
  BOMB_ROUNDS_TO_WIN,
  canStartLobby,
  DEFUSE_RANGE,
  DEFUSE_TIME_MS,
  DEFAULT_GAME_MODE,
  DOWNED_HP,
  isCameraMode,
  isGameMode,
  MAX_ARMOR_HP,
  MAX_HP,
  MAX_PLAYERS,
  PLANT_TIME_MS,
  RESPAWN_SECONDS,
  LOADOUT_WINDOW_MS,
  REVIVE_HP,
  REVIVE_RANGE,
  REVIVE_TIME_MS,
  ROUND_POST_MS,
  ROUND_PRE_MS,
  ROUND_TIME_MS,
  START_PLATES,
  STATE_HZ,
  TEAM_SPAWNS,
} from './protocol.ts';
import type {
  BombSite,
  ClientMsg,
  HoldActionKind,
  HostMsg,
  LobbyState,
  PlayerInfo,
  PoseState,
  PingTarget,
  RoomConfig,
  RoundEndReason,
  RoundPhase,
  RoundState,
  SessionEvents,
  TeamId,
  WeaponAction,
  WeaponChange,
  WeaponPose,
} from './protocol.ts';

export interface HostConn {
  readonly id: string; // remote peer id
  send(m: HostMsg): void;
  close(): void;
}

export interface SpawnSpot {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export interface HostOptions {
  /** Attach the initial player to a transport instead of treating them as local. */
  selfConn?: HostConn;
  /** Restrict return-to-lobby messages to the current owner. */
  ownerOnlyReturn?: boolean;
  spawnLoadout?: (random: () => number) => FirearmLoadout;
  random?: () => number;
  now?: () => number; // ms
  /** Disable the pose-relay/tick interval (tests call flushPoses() and tick()). */
  manualPoseFlush?: boolean;
  /** Returns a random wall-free spawn, or null if none was found (falls back to TEAM_SPAWNS). */
  spawnFinder?: (rand: () => number) => SpawnSpot | null;
  /**
   * Returns a wall-free spawn from the map's spawns for `team`, or null when the map has none.
   * `index` is the player's slot within the team so teammates spread over the spawn points.
   * Used in tdm and bomb mode (ffa always spawns randomly).
   */
  teamSpawnFinder?: (team: TeamId, rand: () => number, index: number) => SpawnSpot | null;
  /** Bomb mode plant zones. Defaults to getBombSites() of the room's map. */
  bombSites?: BombSite[];
  placeWeaponDrop?: (
    pose: PoseState,
    forward: boolean,
  ) => Pick<DroppedWeapon, 'x' | 'y' | 'z' | 'yaw'>;
  isWeaponDropVisible?: (pose: PoseState, drop: DroppedWeapon) => boolean;
  isWeaponDropTargeted?: (pose: PoseState, drop: DroppedWeapon) => boolean;
  botBlocked?: (x: number, y: number, z: number) => boolean;
  botGround?: (x: number, z: number, y: number) => number;
}

interface HoldAction {
  kind: HoldActionKind;
  target: string; // revive: downed teammate id; '' for plant/defuse
  endsAt: number;
}

interface Player {
  info: PlayerInfo;
  hp: number;
  armor: number;
  plates: number;
  lastDamageAt: number;
  lastVitalsAt: number;
  pose: PoseState | null;
  poseDirty: boolean;
  conn: HostConn | null; // null = host's own local player
  hitTimes: number[];
  lastHitHeadshot: boolean;
  grenadeCount: { explosive: number; secondary: number };
  grenadeKind: 'flash' | 'smoke';
  lastHeAt: number;
  respawnTimer: ReturnType<typeof setTimeout> | null;
  loadoutWindowEndsAt: number;
  weaponRevision: number;
  inventory: {
    slots: WeaponSlots;
    ammo: [number, number];
    equipped: WeaponKey | null;
    customization?: [WeaponCustomization | undefined, WeaponCustomization | undefined];
  } | null;
  loadout?: FirearmLoadout;
  // knock-down state (bomb mode)
  bleedHp: number;
  bleedUntil: number;
  bleedPausedMs: number | null; // bleed-out time left while a revive is in progress
  downedBy: string | null;
  action: HoldAction | null;
}

interface Round {
  round: number;
  attackers: TeamId;
  phase: RoundPhase;
  endsAt: number;
  bomb: RoundState['bomb'];
  winner: TeamId | null;
  reason: RoundEndReason | null;
}

const MAX_HITS_PER_SEC = 20;
const MAX_DAMAGE = 120;
const JOIN_TIMEOUT_MS = 10000;
const MAX_WEAPON_DROPS = 128;
const VITALS_INTERVAL_MS = 200; // regen vitals updates are throttled to ~5 Hz
const ACTION_RANGE_SLACK = 0.75; // tolerance while a hold action is in progress

function otherTeam(team: TeamId): TeamId {
  return team === 0 ? 1 : 0;
}

function poseDistance(a: PoseState, b: { x: number; y: number; z: number }): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

export class Host {
  readonly events = new Emitter<SessionEvents>();
  private readonly players = new Map<string, Player>();
  private readonly pending = new Map<
    string,
    { conn: HostConn; timer: ReturnType<typeof setTimeout> }
  >();
  private readonly config: RoomConfig;
  private scores: [number, number] = [0, 0];
  private phase: LobbyState['phase'] = 'lobby';
  private poseTimer: ReturnType<typeof setInterval> | null = null;
  private stopped = false;
  private readonly rand: () => number;
  private readonly spawnFinder: HostOptions['spawnFinder'] | null;
  private readonly teamSpawnFinder: HostOptions['teamSpawnFinder'] | null;
  private readonly now: () => number;
  private readonly spawnLoadout: HostOptions['spawnLoadout'];
  /** Auto-start deadline while everyone in the lobby is ready (null = no countdown). */
  private countdownEndsAt: number | null = null;
  private countdownSecond = -1; // last whole second the countdown was broadcast at
  private readonly placeWeaponDrop: NonNullable<HostOptions['placeWeaponDrop']>;
  private readonly isWeaponDropVisible: NonNullable<HostOptions['isWeaponDropVisible']>;
  private readonly isWeaponDropTargeted: NonNullable<HostOptions['isWeaponDropTargeted']>;
  private readonly weaponDrops = new Map<number, DroppedWeapon>();
  private readonly grenadeDrops = new Map<number, GrenadeDrop>();
  private nextGrenadeDropId = 0;
  private readonly weaponDropOwners = new Map<number, string>();
  private nextWeaponDropId = 1;
  private readonly sites: BombSite[];
  private round: Round | null = null;
  private lastTickAt: number | null = null;
  private nextBotId = 1;
  private readonly botShotAt = new Map<string, number>();
  private readonly botBlocked: NonNullable<HostOptions['botBlocked']>;
  private readonly botGround: NonNullable<HostOptions['botGround']>;
  private ownerId: string;
  private readonly ownerOnlyReturn: boolean;

  constructor(
    readonly selfId: string,
    selfName: string,
    config: RoomConfig,
    opts: HostOptions = {},
  ) {
    this.ownerId = selfId;
    this.ownerOnlyReturn = opts.ownerOnlyReturn ?? false;
    this.rand = opts.random ?? Math.random;
    this.botBlocked = opts.botBlocked ?? (() => false);
    this.botGround = opts.botGround ?? ((_x, _z, y) => y);
    this.spawnFinder = opts.spawnFinder ?? null;
    this.teamSpawnFinder = opts.teamSpawnFinder ?? null;
    this.now = opts.now ?? Date.now;
    this.spawnLoadout = opts.spawnLoadout;
    this.placeWeaponDrop = opts.placeWeaponDrop ?? defaultDropPosition;
    this.isWeaponDropVisible = opts.isWeaponDropVisible ?? (() => true);
    this.isWeaponDropTargeted = opts.isWeaponDropTargeted ?? canTargetDrop;
    this.config = {
      name: String(config.name).slice(0, 32) || 'Room',
      mode: isGameMode(config.mode) ? config.mode : DEFAULT_GAME_MODE,
      maxScore: Math.max(1, Math.floor(config.maxScore) || 1),
      maxPlayers: Math.max(2, Math.min(MAX_PLAYERS, Math.floor(config.maxPlayers) || MAX_PLAYERS)),
      map: isMapKey(config.map) ? config.map : DEFAULT_MAP,
      camera: isCameraMode(config.camera) ? config.camera : 'free',
      visibility: isVisibility(config.visibility) ? config.visibility : 'public',
    };
    this.sites = (opts.bombSites ?? getBombSites(MAPS[this.config.map])).map((s) => ({ ...s }));
    this.addPlayer(selfId, cleanName(selfName), 0, opts.selfConn ?? null);
    if (!opts.manualPoseFlush)
      this.poseTimer = setInterval(() => {
        this.tick();
        this.flushPoses();
      }, 1000 / STATE_HZ);
  }

  // ---------------------------------------------------------------- state access
  get lobby(): LobbyState {
    const lobby: LobbyState = {
      config: { ...this.config },
      players: [...this.players.values()].map((p) => ({ ...p.info })),
      scores: [this.scores[0], this.scores[1]],
      phase: this.phase,
      countdownMs:
        this.countdownEndsAt === null ? null : Math.max(0, this.countdownEndsAt - this.now()),
    };
    if (this.config.mode === 'bomb') lobby.round = this.roundState();
    return lobby;
  }

  hpOf(id: string): number | undefined {
    return this.players.get(id)?.hp;
  }

  armorOf(id: string): number | undefined {
    return this.players.get(id)?.armor;
  }

  platesOf(id: string): number | undefined {
    return this.players.get(id)?.plates;
  }

  /** Bleed-out pool of a downed player (undefined when not downed). */
  bleedOf(id: string): number | undefined {
    const p = this.players.get(id);
    return p?.info.downed ? p.bleedHp : undefined;
  }

  /** Bomb mode round snapshot (null in other modes or before the match starts). */
  roundState(now: number = this.now()): RoundState | null {
    const r = this.round;
    if (!r) return null;
    const actor = this.bombActor();
    const action = actor?.action;
    return {
      round: r.round,
      attackers: r.attackers,
      phase: r.phase,
      remainingMs: Math.max(0, r.endsAt - now),
      wins: [this.scores[0], this.scores[1]],
      sites: this.sites.map((s) => ({ ...s })),
      bomb: r.bomb ? { ...r.bomb } : null,
      action:
        actor && action && action.kind !== 'revive'
          ? {
              kind: action.kind,
              player: actor.info.id,
              remainingMs: Math.max(0, action.endsAt - now),
            }
          : null,
      winner: r.winner,
      reason: r.reason,
    };
  }

  // ---------------------------------------------------------------- connections
  setOwner(id: string): void {
    if (this.players.has(id)) this.ownerId = id;
  }

  addConn(conn: HostConn): void {
    if (this.stopped || this.pending.has(conn.id) || this.players.has(conn.id)) {
      conn.close();
      return;
    }
    const timer = setTimeout(() => {
      this.pending.delete(conn.id);
      conn.close();
    }, JOIN_TIMEOUT_MS);
    this.pending.set(conn.id, { conn, timer });
  }

  removeConn(id: string): void {
    const pend = this.pending.get(id);
    if (pend) {
      clearTimeout(pend.timer);
      this.pending.delete(id);
    }
    const p = this.players.get(id);
    if (p && p.conn) {
      this.dropPlayer(p);
      this.broadcastLobby();
      this.checkElimination(this.now());
    }
  }

  /** Entry point for raw network data from connection `connId`. */
  handleMessage(connId: string, raw: unknown): void {
    if (this.stopped) return;
    const msg = parseClientMsg(raw);
    if (!msg) return;
    const player = this.players.get(connId);
    if (player && player.conn) {
      this.handlePlayerMsg(player, msg);
      return;
    }
    const pend = this.pending.get(connId);
    if (pend && msg.t === 'join') this.handleJoin(pend.conn, msg);
    // anything else from unknown conns is ignored
  }

  private handleJoin(conn: HostConn, msg: Extract<ClientMsg, { t: 'join' }>): void {
    const pend = this.pending.get(conn.id);
    if (pend) clearTimeout(pend.timer);
    this.pending.delete(conn.id);
    if (this.phase !== 'lobby') {
      conn.send({ t: 'reject', reason: 'Match already in progress' });
      this.closeLater(conn);
      return;
    }
    if (this.players.size >= this.config.maxPlayers) {
      conn.send({ t: 'reject', reason: 'Room is full' });
      this.closeLater(conn);
      return;
    }
    const team = this.pickTeam(msg.team);
    this.addPlayer(conn.id, msg.name, team, conn);
    conn.send({ t: 'welcome', you: conn.id, lobby: this.lobby });
    this.broadcastLobby();
  }

  private closeLater(conn: HostConn): void {
    // give the reject message a moment to flush
    setTimeout(() => conn.close(), 200);
  }

  private handlePlayerMsg(p: Player, msg: ClientMsg): void {
    const id = p.info.id;
    switch (msg.t) {
      case 'setTeam':
        this.setTeam(id, msg.team);
        break;
      case 'ready':
        this.setReady(id, msg.ready);
        break;
      case 'returnToLobby':
        if (this.phase === 'playing' && (!this.ownerOnlyReturn || id === this.ownerId))
          this.returnToLobby();
        break;
      case 'loadout':
        this.setLoadout(id, msg.loadout);
        break;
      case 'skin':
        this.setSkin(id, msg.skin);
        break;
      case 'pose':
        this.pose(id, msg.s, msg.weapons);
        break;
      case 'weaponAction':
        this.weaponAction(id, msg.revision, msg);
        break;
      case 'shot':
        this.shot(id, msg);
        break;
      case 'hit':
        this.hit(id, msg.target, msg.damage, msg.headshot === true, msg.grenade === true);
        break;
      case 'execute':
        this.execute(id, msg.target, msg.kind);
        break;
      case 'grenade':
        this.grenade(id, msg);
        break;
      case 'grenadePickup':
        this.pickupGrenade(id, msg.id, msg.automatic);
        break;
      case 'ping':
        this.ping(id, msg.target);
        break;
      case 'actionStart':
        this.actionStart(id, msg.kind, msg.target);
        break;
      case 'actionCancel':
        this.actionCancel(id);
        break;
      case 'plate':
        this.plate(id);
        break;
      default:
        break; // join (dup) / start (host only) ignored
    }
  }

  // ---------------------------------------------------------------- local (host player) API
  addBot(team: TeamId): void {
    if (this.stopped || this.phase !== 'lobby' || this.players.size >= this.config.maxPlayers)
      return;
    if (team !== 0 && team !== 1) return;
    if (
      this.config.mode !== 'ffa' &&
      this.teamCounts()[team] >= Math.ceil(this.config.maxPlayers / 2)
    )
      return;
    let id: string;
    do id = `bot-${this.nextBotId++}`;
    while (this.players.has(id) || this.pending.has(id));
    this.addPlayer(id, `Bot ${this.nextBotId - 1}`, team, null);
    const bot = this.players.get(id);
    if (bot) {
      bot.info.bot = true;
      bot.info.ready = true;
    }
    this.broadcastLobby();
  }

  removeBot(team: TeamId): void {
    if (this.stopped || this.phase !== 'lobby') return;
    const bot = [...this.players.values()]
      .reverse()
      .find((p) => p.info.bot && p.info.team === team);
    if (!bot) return;
    this.dropPlayer(bot);
    this.botShotAt.delete(bot.info.id);
    this.broadcastLobby();
  }

  setTeam(id: string, team: TeamId): void {
    const p = this.players.get(id);
    if (!p || this.phase !== 'lobby' || p.info.team === team || this.config.mode === 'ffa') return;
    const counts = this.teamCounts();
    counts[p.info.team]--;
    counts[team]++;
    if (Math.abs(counts[0] - counts[1]) > 1) return;
    p.info.team = team;
    this.broadcastLobby();
  }

  /** Lobby ready-up. Everyone ready in a startable lobby starts the auto-start countdown. */
  setReady(id: string, ready: boolean): void {
    const p = this.players.get(id);
    if (!p || this.phase !== 'lobby' || (p.info.ready === true) === ready) return;
    p.info.ready = ready;
    this.broadcastLobby();
  }

  /**
   * The player's chosen loadout (invalid loadouts are ignored). Accepted in any phase; during a
   * match it takes effect on the player's next spawn, never mid-life.
   */
  setLoadout(id: string, loadout: Loadout): void {
    const p = this.players.get(id);
    const clean = parseLoadout(loadout);
    if (!p || !clean) return;
    if (p.info.loadout && sameLoadout(p.info.loadout, clean)) return;
    p.info.loadout = clean;
    if (
      this.phase === 'playing' &&
      p.info.alive &&
      !p.info.downed &&
      this.now() < p.loadoutWindowEndsAt
    ) {
      const counts = p.grenadeCount;
      this.resetInventory(p);
      p.grenadeCount = counts;
      p.weaponRevision++;
      this.sendTo(p, { t: 'loadoutChange', revision: p.weaponRevision, loadout: clean });
    }
    this.broadcastLobby();
  }

  setSkin(id: string, skin: SkinKey): void {
    const p = this.players.get(id);
    if (!p || this.phase !== 'lobby' || !isSkinKey(skin) || p.info.skin === skin) return;
    p.info.skin = skin;
    this.broadcastLobby();
  }

  /** Whether the host may start the match now (enough players / both teams populated). */
  get canStart(): boolean {
    return this.phase === 'lobby' && canStartLobby(this.lobby);
  }

  /** Return everyone to the lobby, preserving the room and its players. */
  returnToLobby(): void {
    if (this.phase === 'lobby') return;
    this.phase = 'lobby';
    this.round = null;
    this.scores = [0, 0];
    this.clearRespawns();
    this.weaponDrops.clear();
    this.grenadeDrops.clear();
    this.weaponDropOwners.clear();
    for (const p of this.players.values()) {
      p.info.kills = 0;
      p.info.deaths = 0;
      p.info.ready = p.info.bot === true;
      this.resetVitals(p);
      p.pose = null;
      p.poseDirty = false;
      p.inventory = null;
      p.loadout = undefined;
    }
    this.broadcastLobby();
  }

  startMatch(): void {
    if (this.phase !== 'lobby') return;
    const unready = [...this.players.values()].filter(
      (p) => p.info.id !== this.ownerId && !p.info.bot && p.info.ready !== true,
    );
    if (unready.length > 0) {
      const host = this.players.get(this.ownerId);
      if (host)
        this.sendTo(host, {
          t: 'readyNotice',
          message: 'Waiting for players to ready up: ' + unready.map((p) => p.info.name).join(', '),
        });
      for (const p of unready)
        this.sendTo(p, {
          t: 'readyNotice',
          message: 'The host wants to start the match. Please ready up.',
        });
      return;
    }
    if (!canStartLobby(this.lobby)) {
      const host = this.players.get(this.ownerId);
      if (host)
        this.sendTo(host, { t: 'readyNotice', message: 'Not enough players to start the match.' });
      return;
    }
    const now = this.now();
    this.phase = 'playing';
    this.countdownEndsAt = null;
    this.scores = [0, 0];
    this.lastTickAt = now;
    this.weaponDrops.clear();
    this.grenadeDrops.clear();
    this.weaponDropOwners.clear();
    for (const p of this.players.values()) {
      p.info.kills = 0;
      p.info.deaths = 0;
      this.resetVitals(p);
      p.pose = null;
      p.poseDirty = false;
      p.loadout = this.spawnLoadout?.(this.rand); // replaced by the lobby loadout, if any
      this.resetInventory(p);
    }
    this.broadcast({ t: 'start' });
    if (this.config.mode === 'bomb') {
      this.startRound(1, 0, now);
      return;
    }
    this.broadcastLobby();
    this.spawnAll();
  }

  pose(id: string, s: PoseState, weapons?: WeaponPose): void {
    const p = this.players.get(id);
    if (!p || this.phase !== 'playing' || !p.info.alive) return;
    // downed/action are host-authoritative: never trust the client's copy
    const clean: PoseState = { ...s };
    delete clean.customization;
    delete clean.downed;
    delete clean.action;
    for (const [dropId, owner] of this.weaponDropOwners) {
      const drop = this.weaponDrops.get(dropId);
      if (drop && owner === id && !isWalkingOverDrop(clean, drop))
        this.weaponDropOwners.delete(dropId);
    }
    if (weapons?.revision === p.weaponRevision) {
      p.loadout ??= loadoutWeapons(sanitizeLoadout(weapons.loadout));
      p.inventory ??= { slots: [...p.loadout], ammo: [0, 0], equipped: null };
      const inventory = p.inventory;
      inventory.equipped =
        clean.weapon === 'knife'
          ? 'knife'
          : (inventory.slots.find((weapon) => weapon === clean.weapon) ?? null);
      for (const slot of [0, 1] as const) {
        const weapon = inventory.slots[slot];
        inventory.ammo[slot] = weapon
          ? Math.min(
              Math.ceil(
                WEAPON_MAG_SIZE[weapon] *
                  (inventory.customization?.[slot]?.magazine === 'extended' ? 1.5 : 1),
              ),
              weapons.ammo[slot],
            )
          : 0;
      }
    }
    const active = p.inventory?.equipped;
    const build =
      active && active !== 'knife'
        ? p.inventory?.customization?.[getWeaponSlot(active)]
        : undefined;
    p.pose = p.inventory
      ? { ...clean, weapon: active ?? 'unarmed', ...(build ? { customization: build } : {}) }
      : clean;
    p.poseDirty = true;
  }

  weaponAction(id: string, revision: number, action: WeaponAction): void {
    const player = this.players.get(id);
    if (!player) return;
    const change =
      player.weaponRevision === revision &&
      this.phase === 'playing' &&
      player.info.alive &&
      !player.info.downed
        ? this.applyWeaponAction(player, action)
        : null;
    if (change) {
      player.weaponRevision++;
      this.broadcastWeaponDrops();
    }
    this.sendTo(player, { t: 'weaponAction', revision: player.weaponRevision, change });
  }

  private applyWeaponAction(p: Player, action: WeaponAction): WeaponChange | null {
    const { pose, inventory } = p;
    if (!pose || !inventory) return null;
    let pickedUp: WeaponChange['pickedUp'] = null;
    if (action.targetId !== null) {
      const target = this.weaponDrops.get(action.targetId);
      if (!target || !this.isWeaponDropVisible(pose, target)) return null;
      const slot = getWeaponSlot(target.weapon);
      const automatic = action.automatic;
      if (automatic) {
        if (
          inventory.slots[slot] ||
          this.weaponDropOwners.get(target.id) === p.info.id ||
          !isWalkingOverDrop(pose, target)
        )
          return null;
      } else if (!this.isWeaponDropTargeted(pose, target)) return null;

      this.removeWeaponDrop(target.id);
      this.dropPlayerWeapon(p, inventory.slots[slot], false, target);
      inventory.slots[slot] = target.weapon;
      inventory.ammo[slot] = target.ammo;
      inventory.customization ??= [undefined, undefined];
      inventory.customization[slot] = target.customization;
      inventory.equipped = target.weapon;
      pickedUp = {
        weapon: target.weapon,
        ammo: target.ammo,
        ...(target.customization ? { customization: target.customization } : {}),
      };
    } else {
      const old = inventory.equipped;
      if (!old || old === 'knife' || action.automatic) return null;
      const slot = getWeaponSlot(old);
      this.dropPlayerWeapon(p, old, true);
      inventory.slots[slot] = null;
      inventory.ammo[slot] = 0;
      if (inventory.customization) inventory.customization[slot] = undefined;
      inventory.equipped = inventory.slots[1] ?? inventory.slots[0] ?? 'knife';
    }
    const active = inventory.equipped;
    const build =
      active && active !== 'knife' ? inventory.customization?.[getWeaponSlot(active)] : undefined;
    p.pose = { ...pose, weapon: active ?? 'unarmed' };
    delete p.pose.customization;
    if (build) p.pose.customization = build;
    p.poseDirty = true;
    return { slots: [...inventory.slots], equipped: inventory.equipped, pickedUp };
  }

  private dropPlayerWeapon(
    p: Player,
    weapon: WeaponKey | null,
    forward: boolean,
    position?: Pick<DroppedWeapon, 'x' | 'y' | 'z' | 'yaw'>,
  ): boolean {
    const { pose, inventory } = p;
    if (!pose || !inventory || !weapon || weapon === 'knife') return false;
    const { x, y, z, yaw } = position ?? this.placeWeaponDrop(pose, forward);
    const drop: DroppedWeapon = {
      id: this.nextWeaponDropId++,
      weapon,
      ammo: inventory.ammo[getWeaponSlot(weapon)],
      ...(inventory.customization?.[getWeaponSlot(weapon)]
        ? { customization: inventory.customization[getWeaponSlot(weapon)] }
        : {}),
      x,
      y,
      z,
      yaw,
    };
    if (this.weaponDrops.size >= MAX_WEAPON_DROPS) {
      const oldest = this.weaponDrops.keys().next();
      if (!oldest.done) this.removeWeaponDrop(oldest.value);
    }
    this.weaponDrops.set(drop.id, drop);
    if (forward && isWalkingOverDrop(pose, drop)) this.weaponDropOwners.set(drop.id, p.info.id);
    return true;
  }

  private removeWeaponDrop(id: number): void {
    this.weaponDrops.delete(id);
    this.weaponDropOwners.delete(id);
  }

  private broadcastWeaponDrops(): void {
    this.broadcast({ t: 'weaponDrops', drops: [...this.weaponDrops.values()] });
  }

  private addGrenadeDrop(
    kind: GrenadeDrop['kind'],
    count: number,
    x: number,
    y: number,
    z: number,
  ): void {
    if (count <= 0) return;
    if (this.grenadeDrops.size >= 128) {
      const oldest = this.grenadeDrops.keys().next().value;
      if (oldest !== undefined) this.grenadeDrops.delete(oldest);
    }
    const id = this.nextGrenadeDropId++;
    this.grenadeDrops.set(id, { id, kind, count, x, y, z });
  }

  private broadcastGrenadeDrops(): void {
    this.broadcast({ t: 'grenadeDrops', drops: [...this.grenadeDrops.values()] });
  }

  pickupGrenade(id: string, dropId: number, automatic: boolean): void {
    const p = this.players.get(id);
    const drop = this.grenadeDrops.get(dropId);
    const pose = p?.pose;
    if (
      !p ||
      !pose ||
      !drop ||
      this.phase !== 'playing' ||
      !p.info.alive ||
      p.info.downed ||
      this.round?.phase === 'pre' ||
      Math.hypot(pose.x - drop.x, pose.z - drop.z) >= 1.5 ||
      Math.abs(pose.y - drop.y) >= 1.5
    )
      return;
    const secondary = drop.kind !== 'explosive';
    const matches = !secondary || drop.kind === p.grenadeKind;
    if (!matches && automatic) return;
    const slot = secondary ? 'secondary' : 'explosive';
    if (matches && p.grenadeCount[slot] >= 2) return;
    if (!matches && secondary) {
      this.addGrenadeDrop(p.grenadeKind, p.grenadeCount.secondary, drop.x, drop.y, drop.z);
      p.grenadeKind = drop.kind as 'flash' | 'smoke';
      p.grenadeCount.secondary = 0;
    }
    const taken = Math.min(2 - p.grenadeCount[slot], drop.count);
    p.grenadeCount[slot] += taken;
    drop.count -= taken;
    if (drop.count === 0) this.grenadeDrops.delete(drop.id);
    this.sendTo(p, {
      t: 'grenadeInventory',
      explosive: p.grenadeCount.explosive,
      secondary: p.grenadeCount.secondary,
      kind: p.grenadeKind,
    });
    this.broadcastGrenadeDrops();
  }

  shot(id: string, m: Omit<Extract<ClientMsg, { t: 'shot' }>, 't'>): void {
    const p = this.players.get(id);
    if (!p || this.phase !== 'playing' || !p.info.alive || p.info.downed) return;
    const out: HostMsg = {
      t: 'shot',
      id,
      weapon: m.weapon,
      ...(m.hand ? { hand: m.hand } : {}),
      ox: m.ox,
      oy: m.oy,
      oz: m.oz,
      dx: m.dx,
      dy: m.dy,
      dz: m.dz,
    };
    for (const o of this.players.values()) if (o !== p) this.sendTo(o, out);
  }

  grenade(id: string, g: GrenadeThrow): void {
    const p = this.players.get(id);
    if (
      !p ||
      this.phase !== 'playing' ||
      !p.info.alive ||
      p.info.downed ||
      this.round?.phase === 'pre'
    )
      return;
    const slot = g.kind === 'explosive' ? 'explosive' : 'secondary';
    if (p.grenadeCount[slot] <= 0 || (g.kind !== 'explosive' && g.kind !== p.grenadeKind)) return;
    if (Math.hypot(g.vx, g.vy, g.vz) > GRENADE_MAX_SPEED) return;
    if (p.pose && Math.hypot(g.ox - p.pose.x, g.oy - getPoseEyeY(p.pose), g.oz - p.pose.z) > 3)
      return;
    p.grenadeCount[slot]--;
    if (g.kind === 'explosive') p.lastHeAt = this.now();
    const out: HostMsg = {
      t: 'grenade',
      id,
      kind: g.kind,
      ox: g.ox,
      oy: g.oy,
      oz: g.oz,
      vx: g.vx,
      vy: g.vy,
      vz: g.vz,
    };
    for (const other of this.players.values()) if (other !== p) this.sendTo(other, out);
  }

  execute(id: string, targetId: string, kind: import('./protocol.ts').ExecutionKind): void {
    const attacker = this.players.get(id);
    const target = this.players.get(targetId);
    if (
      this.phase !== 'playing' ||
      this.round?.phase === 'pre' ||
      !attacker ||
      !target ||
      attacker === target ||
      !attacker.info.alive ||
      attacker.info.downed ||
      attacker.action ||
      !target.info.alive ||
      target.info.downed ||
      (this.config.mode !== 'ffa' && attacker.info.team === target.info.team) ||
      !attacker.pose ||
      !target.pose
    )
      return;
    if (!executionPositionValid(attacker.pose, target.pose)) return;
    const anchor = ({ x, y, z, yaw }: import('./protocol.ts').ExecutionAnchor) => ({
      x,
      y,
      z,
      yaw,
    });
    this.broadcast({
      t: 'execution',
      attacker: id,
      target: targetId,
      kind,
      start: { attacker: anchor(attacker.pose), target: anchor(target.pose) },
    });
    this.die(target, id, this.now());
    this.checkElimination(this.now());
  }

  hit(
    shooterId: string,
    targetId: string,
    damage: number,
    headshot = false,
    grenade = false,
  ): void {
    if (this.phase !== 'playing') return;
    const shooter = this.players.get(shooterId);
    const target = this.players.get(targetId);
    if (!shooter || !target || (!grenade && shooter === target)) return;
    if ((!grenade && (!shooter.info.alive || shooter.info.downed)) || !target.info.alive) return;
    if (!grenade && this.config.mode !== 'ffa' && shooter.info.team === target.info.team) return;
    if (this.round?.phase === 'pre') return;
    if (!Number.isFinite(damage) || damage < 1) return;
    if (grenade && (damage > HE_MAX_DAMAGE || this.now() - shooter.lastHeAt > 5000)) return;
    if (!grenade && shooter.inventory?.equipped === 'knife') {
      const from = shooter.pose;
      const to = target.pose;
      const range = damage === KNIFE_SLASH.damage ? KNIFE_SLASH.range : KNIFE_STAB.range;
      // Character geometry extends past the pose origin, and peers interpolate movement.
      if (
        !from ||
        !to ||
        damage > KNIFE_STAB.damage ||
        Math.abs(from.y - to.y) > 1.5 ||
        Math.hypot(from.x - to.x, from.z - to.z) > range + 0.7
      )
        return;
    }
    const t = this.now();
    shooter.hitTimes = shooter.hitTimes.filter((x) => t - x < 1000);
    if (shooter.hitTimes.length >= MAX_HITS_PER_SEC) return;
    shooter.hitTimes.push(t);
    target.lastHitHeadshot = headshot;
    const amount = Math.min(grenade ? HE_MAX_DAMAGE : MAX_DAMAGE, damage);

    if (target.info.downed) {
      target.bleedHp = applyDownedDamage(target.bleedHp, amount);
      this.broadcast({
        t: 'damage',
        target: targetId,
        attacker: shooterId,
        hp: target.bleedHp,
        zoneKill: false,
        armor: 0,
        downed: true,
      });
      if (target.bleedHp > 0) return;
      this.die(target, shooterId, t);
      this.checkElimination(t);
      return;
    }

    const result = applyDamage({ hp: target.hp, armor: target.armor }, amount);
    target.hp = result.hp;
    target.armor = result.armor;
    target.lastDamageAt = t;
    const knockDown = target.hp <= 0 && this.config.mode === 'bomb';
    this.broadcast({
      t: 'damage',
      target: targetId,
      attacker: shooterId,
      hp: knockDown ? DOWNED_HP : target.hp,
      zoneKill: false,
      armor: target.armor,
      ...(result.armorBroke ? { armorBroke: true } : {}),
      ...(knockDown ? { downed: true } : {}),
    });
    if (target.hp > 0) return;
    if (knockDown) {
      this.knockDown(target, shooterId, t);
      this.checkElimination(t);
      return;
    }
    this.die(target, shooterId, t);
  }

  ping(id: string, target: PingTarget): void {
    const player = this.players.get(id);
    if (!player || this.phase !== 'playing' || !player.info.alive) return;
    const ffa = this.config.mode === 'ffa';
    if (target.kind === 'enemy') {
      const enemy = this.players.get(target.id);
      if (
        !enemy?.info.alive ||
        enemy === player ||
        (!ffa && enemy.info.team === player.info.team) ||
        !enemy.pose
      )
        return;
    } else {
      const pose = player.pose;
      if (!pose || Math.hypot(target.x - pose.x, target.y - pose.y, target.z - pose.z) > 150)
        return;
    }
    const msg: HostMsg = { t: 'ping', player: id, target };
    if (ffa) {
      this.sendTo(player, msg); // no teammates in free for all
      return;
    }
    for (const recipient of this.players.values()) {
      if (recipient.info.team === player.info.team) this.sendTo(recipient, msg);
    }
  }

  /** Armor plate applied by the player. Always answers with the authoritative vitals. */
  plate(id: string): void {
    const p = this.players.get(id);
    if (!p || this.phase !== 'playing') return;
    if (p.info.alive && !p.info.downed && p.plates > 0 && p.armor < MAX_ARMOR_HP) {
      p.plates--;
      p.armor = applyPlate(p.armor);
    }
    this.sendVitals(p, this.now());
  }

  /** Start holding a revive (needs `target`), plant or defuse action. Invalid requests are ignored. */
  actionStart(id: string, kind: HoldActionKind, target?: string): void {
    const p = this.players.get(id);
    if (!p || p.action) return;
    const targetId = kind === 'revive' ? (target ?? '') : '';
    if (!this.actionValid(p, kind, targetId, 0)) return;
    const now = this.now();
    if (kind === 'revive') {
      const downed = this.players.get(targetId);
      if (!downed || this.reviverOf(downed)) return;
      p.action = { kind, target: targetId, endsAt: now + REVIVE_TIME_MS };
      p.poseDirty = true;
      downed.bleedPausedMs = Math.max(0, downed.bleedUntil - now);
      this.broadcast({ t: 'revive', target: targetId, reviver: id, remainingMs: REVIVE_TIME_MS });
      return;
    }
    if (this.bombActor()) return; // only one plant/defuse at a time
    p.action = {
      kind,
      target: '',
      endsAt: now + (kind === 'plant' ? PLANT_TIME_MS : DEFUSE_TIME_MS),
    };
    p.poseDirty = true;
    this.broadcastRound(now);
  }

  actionCancel(id: string): void {
    const p = this.players.get(id);
    if (p) this.cancelAction(p, this.now());
  }

  /**
   * Advances regen, hold actions, bleed-out and the bomb round clock. Runs on the pose interval;
   * tests call it directly (with `manualPoseFlush`) after moving the injected clock.
   */
  tick(now: number = this.now()): void {
    if (!this.stopped && this.phase === 'lobby') this.tickCountdown(now);
    if (this.stopped || this.phase !== 'playing') {
      this.lastTickAt = now;
      return;
    }
    const dt = this.lastTickAt === null ? 0 : Math.max(0, now - this.lastTickAt);
    this.lastTickAt = now;
    this.tickBots(now, Math.min(dt, 100) / 1000);
    this.tickVitals(now, dt);
    this.tickActions(now);
    if (this.phase === 'playing') this.tickBleed(now);
    if (this.phase === 'playing') this.tickRound(now);
  }

  private tickBots(now: number, dt: number): void {
    if (this.round?.phase === 'pre' || this.round?.phase === 'post') return;
    for (const bot of this.players.values()) {
      if (!bot.info.bot || !bot.info.alive || bot.info.downed || !bot.pose) continue;
      const pose = bot.pose;
      const targets = [...this.players.values()].filter(
        (p) =>
          p !== bot &&
          p.info.alive &&
          p.pose &&
          (this.config.mode === 'ffa' || p.info.team !== bot.info.team),
      );
      targets.sort(
        (a, b) =>
          Math.hypot(a.pose!.x - pose.x, a.pose!.z - pose.z) -
          Math.hypot(b.pose!.x - pose.x, b.pose!.z - pose.z),
      );
      const target = targets[0];
      if (!target?.pose) continue;
      const dx = target.pose.x - pose.x;
      const dz = target.pose.z - pose.z;
      const distance = Math.hypot(dx, dz);
      const visible = this.botCanSee(pose, target.pose);
      const moving = distance > 8 || !visible;
      if (moving && distance > 0.01) {
        const step = Math.min(distance, 3 * dt);
        const angle = Math.atan2(dz, dx);
        for (const offset of [0, Math.PI / 4, -Math.PI / 4, Math.PI / 2, -Math.PI / 2]) {
          const x = pose.x + Math.cos(angle + offset) * step;
          const z = pose.z + Math.sin(angle + offset) * step;
          if (!this.botBlocked(x, pose.y, z)) {
            pose.x = x;
            pose.z = z;
            pose.y = this.botGround(x, z, pose.y);
            break;
          }
        }
      }
      pose.yaw = Math.atan2(-dx, -dz);
      pose.pitch = Math.atan2(
        getPoseEyeY(target.pose) - getPoseEyeY(pose),
        Math.max(distance, 0.01),
      );
      pose.moving = moving;
      bot.poseDirty = true;
      if (visible && distance < 20 && now >= (this.botShotAt.get(bot.info.id) ?? 0)) {
        this.botShotAt.set(bot.info.id, now + 800);
        const length = Math.hypot(dx, dz) || 1;
        this.shot(bot.info.id, {
          weapon: pose.weapon,
          ox: pose.x,
          oy: getPoseEyeY(pose),
          oz: pose.z,
          dx: dx / length,
          dy: 0,
          dz: dz / length,
        });
        this.hit(bot.info.id, target.info.id, 22);
        if (this.phase !== 'playing') return;
      }
    }
  }

  private botCanSee(from: PoseState, to: PoseState): boolean {
    const distance = Math.hypot(to.x - from.x, to.z - from.z);
    const steps = Math.ceil(distance / 0.5);
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      if (
        this.botBlocked(
          from.x + (to.x - from.x) * t,
          from.y + (to.y - from.y) * t,
          from.z + (to.z - from.z) * t,
        )
      )
        return false;
    }
    return true;
  }

  private tickVitals(now: number, dt: number): void {
    for (const p of this.players.values()) {
      if (!p.info.alive || p.info.downed) continue;
      const hp = regenerate(p.hp, MAX_HP, now - p.lastDamageAt, dt);
      if (hp === p.hp) continue;
      p.hp = hp;
      if (hp >= MAX_HP || now - p.lastVitalsAt >= VITALS_INTERVAL_MS) this.sendVitals(p, now);
    }
  }

  private tickActions(now: number): void {
    for (const p of [...this.players.values()]) {
      const a = p.action;
      if (!a) continue;
      if (!this.actionValid(p, a.kind, a.target, ACTION_RANGE_SLACK)) this.cancelAction(p, now);
      else if (now >= a.endsAt) this.completeAction(p, a, now);
      if (this.phase !== 'playing') return;
    }
  }

  private tickBleed(now: number): void {
    for (const p of [...this.players.values()]) {
      if (!p.info.alive || !p.info.downed || p.bleedPausedMs !== null || now < p.bleedUntil)
        continue;
      p.lastHitHeadshot = false;
      this.die(p, p.downedBy, now);
      if (this.phase !== 'playing') return;
    }
  }

  private tickRound(now: number): void {
    const r = this.round;
    if (!r || now < r.endsAt) return;
    switch (r.phase) {
      case 'pre':
        r.phase = 'live';
        r.endsAt = now + ROUND_TIME_MS;
        this.broadcastRound(now);
        this.broadcastLobby();
        break;
      case 'live':
        this.endRound(otherTeam(r.attackers), 'time', now);
        break;
      case 'planted':
        this.endRound(r.attackers, 'detonated', now);
        break;
      case 'post':
        this.nextRound(now);
        break;
    }
  }

  // ---------------------------------------------------------------- hold actions
  private actionValid(p: Player, kind: HoldActionKind, targetId: string, slack: number): boolean {
    const pose = p.pose;
    if (this.phase !== 'playing' || !p.info.alive || p.info.downed || !pose) return false;
    if (kind === 'revive') {
      const t = this.players.get(targetId);
      if (!t || t === p || t.info.team !== p.info.team || !t.info.alive || !t.info.downed)
        return false;
      return !!t.pose && poseDistance(pose, t.pose) <= REVIVE_RANGE + slack;
    }
    const r = this.round;
    if (this.config.mode !== 'bomb' || !r) return false;
    if (kind === 'plant')
      return r.phase === 'live' && p.info.team === r.attackers && !!this.siteAt(pose, slack);
    return (
      r.phase === 'planted' &&
      p.info.team !== r.attackers &&
      !!r.bomb &&
      poseDistance(pose, r.bomb) <= DEFUSE_RANGE + slack
    );
  }

  private completeAction(p: Player, a: HoldAction, now: number): void {
    p.action = null;
    p.poseDirty = true;
    if (a.kind === 'revive') {
      const t = this.players.get(a.target);
      if (t) this.revive(t, p, now);
      return;
    }
    const r = this.round;
    if (!r || !p.pose) return;
    if (a.kind === 'defuse') {
      this.endRound(otherTeam(r.attackers), 'defused', now);
      return;
    }
    const site = this.siteAt(p.pose, ACTION_RANGE_SLACK);
    if (!site) return;
    r.phase = 'planted';
    r.endsAt = now + BOMB_FUSE_MS;
    r.bomb = { site: site.id, x: p.pose.x, y: p.pose.y, z: p.pose.z };
    this.broadcastRound(now);
    this.broadcastLobby();
  }

  /** Stops `p`'s hold action. Revive cancels resume the target's bleed-out timer. */
  private cancelAction(p: Player, now: number, announce = true): void {
    const a = p.action;
    if (!a) return;
    p.action = null;
    p.poseDirty = true;
    if (a.kind !== 'revive') {
      if (announce) this.broadcastRound(now);
      return;
    }
    const t = this.players.get(a.target);
    let remainingMs = 0;
    if (t && t.bleedPausedMs !== null) {
      remainingMs = t.bleedPausedMs;
      t.bleedUntil = now + t.bleedPausedMs;
      t.bleedPausedMs = null;
    }
    if (announce) this.broadcast({ t: 'revive', target: a.target, reviver: null, remainingMs });
  }

  /** Cancels `p`'s own action and any revive targeting `p`. */
  private cancelActionsInvolving(p: Player, now: number): void {
    this.cancelAction(p, now);
    const reviver = this.reviverOf(p);
    if (reviver) this.cancelAction(reviver, now);
  }

  private reviverOf(target: Player): Player | undefined {
    for (const p of this.players.values())
      if (p.action?.kind === 'revive' && p.action.target === target.info.id) return p;
    return undefined;
  }

  private bombActor(): Player | undefined {
    for (const p of this.players.values()) if (p.action && p.action.kind !== 'revive') return p;
    return undefined;
  }

  private siteAt(pose: PoseState, slack: number): BombSite | null {
    for (const s of this.sites)
      if (Math.hypot(pose.x - s.x, pose.z - s.z) <= s.radius + slack) return s;
    return null;
  }

  // ---------------------------------------------------------------- knock-down / death
  private knockDown(t: Player, attackerId: string, now: number): void {
    this.cancelAction(t, now);
    t.info.downed = true;
    t.hp = 0;
    t.armor = 0;
    t.bleedHp = DOWNED_HP;
    t.bleedUntil = now + BLEED_OUT_MS;
    t.bleedPausedMs = null;
    t.downedBy = attackerId;
    t.poseDirty = true;
    this.broadcast({ t: 'downed', victim: t.info.id, attacker: attackerId, bleedMs: BLEED_OUT_MS });
    this.broadcastLobby();
  }

  private revive(t: Player, reviver: Player, now: number): void {
    if (!t.info.alive || !t.info.downed) return;
    delete t.info.downed;
    t.hp = REVIVE_HP;
    t.armor = 0;
    t.lastDamageAt = now;
    t.bleedHp = 0;
    t.bleedPausedMs = null;
    t.downedBy = null;
    t.poseDirty = true;
    this.broadcast({ t: 'revived', target: t.info.id, reviver: reviver.info.id, hp: REVIVE_HP });
    this.sendVitals(t, now);
    this.broadcastLobby();
  }

  /** Kills `target`; `killerId` is credited (may have left the room). Handles mode scoring/end. */
  private die(target: Player, killerId: string | null, now: number): void {
    target.loadoutWindowEndsAt = 0;
    this.cancelActionsInvolving(target, now);
    target.info.alive = false;
    delete target.info.downed;
    target.hp = 0;
    target.armor = 0;
    target.bleedHp = 0;
    target.bleedPausedMs = null;
    target.downedBy = null;
    if (this.dropPlayerWeapon(target, target.inventory?.equipped ?? null, false))
      this.broadcastWeaponDrops();
    if (target.pose) {
      const { x, y, z } = target.pose;
      this.addGrenadeDrop('explosive', target.grenadeCount.explosive, x - 0.3, y, z);
      this.addGrenadeDrop(target.grenadeKind, target.grenadeCount.secondary, x + 0.3, y, z);
      this.broadcastGrenadeDrops();
    }
    target.pose = null;
    target.poseDirty = false;
    target.info.deaths++;
    const mode = this.config.mode;
    const killer = killerId === null ? undefined : this.players.get(killerId);
    const credited =
      killer && killer !== target && (mode === 'ffa' || killer.info.team !== target.info.team)
        ? killer
        : undefined;
    if (credited) {
      credited.info.kills++;
      if (mode === 'tdm') this.scores[credited.info.team]++;
    }
    this.broadcast({
      t: 'kill',
      victim: target.info.id,
      killer: killerId ?? target.info.id,
      scores: mode === 'ffa' ? [0, 0] : [this.scores[0], this.scores[1]],
      weapon: killer
        ? (killer.inventory?.equipped ??
          (isWeaponKey(killer.pose?.weapon) ? killer.pose.weapon : null))
        : null,
      headshot: target.lastHitHeadshot,
    });
    if (credited && mode === 'tdm' && this.scores[credited.info.team] >= this.config.maxScore) {
      this.endMatch(credited.info.team);
      return;
    }
    if (credited && mode === 'ffa' && credited.info.kills >= this.config.maxScore) {
      this.endMatch(credited.info.team, credited.info.id);
      return;
    }
    this.broadcastLobby();
    if (mode !== 'bomb')
      target.respawnTimer = setTimeout(() => this.respawn(target), RESPAWN_SECONDS * 1000);
  }

  private respawn(p: Player): void {
    p.respawnTimer = null;
    if (this.stopped || this.phase !== 'playing' || !this.players.has(p.info.id)) return;
    if (this.config.mode === 'bomb') return; // dead players wait for the next round
    this.resetVitals(p);
    this.resetInventory(p);
    p.weaponRevision++;
    p.loadoutWindowEndsAt = this.now() + LOADOUT_WINDOW_MS;
    const spawn = this.spawnFor(p, Math.floor(this.rand() * 4) || 0);
    this.setBotSpawn(p, spawn);
    this.broadcast({
      t: 'respawn',
      id: p.info.id,
      ...spawn,
      weaponRevision: p.weaponRevision,
      loadout: p.loadout,
      loadoutWindowMs: LOADOUT_WINDOW_MS,
    });
    this.sendVitals(p, this.now());
    this.broadcastLobby();
  }

  private resetVitals(p: Player): void {
    p.info.alive = true;
    delete p.info.downed;
    p.hp = MAX_HP;
    p.armor = MAX_ARMOR_HP;
    p.plates = START_PLATES;
    p.lastDamageAt = -Infinity;
    p.lastHitHeadshot = false;
    p.bleedHp = 0;
    p.bleedUntil = 0;
    p.bleedPausedMs = null;
    p.downedBy = null;
    p.action = null;
  }

  /** New life: (re)applies the player's chosen loadout, then refills the inventory. */
  private resetInventory(p: Player): void {
    p.grenadeCount = { explosive: 2, secondary: 2 };
    p.grenadeKind = p.info.loadout?.grenade ?? 'flash';
    p.lastHeAt = -Infinity;
    if (p.info.loadout) p.loadout = loadoutWeapons(p.info.loadout);
    const loadout = p.loadout;
    const builds = p.info.loadout?.customization;
    p.inventory = loadout
      ? {
          slots: [...loadout],
          ammo: [
            Math.ceil(
              WEAPON_MAG_SIZE[loadout[0]] * (builds?.secondary?.magazine === 'extended' ? 1.5 : 1),
            ),
            Math.ceil(
              WEAPON_MAG_SIZE[loadout[1]] * (builds?.primary?.magazine === 'extended' ? 1.5 : 1),
            ),
          ],
          equipped: loadout[1],
          customization: [builds?.secondary, builds?.primary],
        }
      : null;
  }

  private sendVitals(p: Player, now: number): void {
    p.lastVitalsAt = now;
    this.sendTo(p, { t: 'vitals', hp: p.hp, armor: p.armor, plates: p.plates });
  }

  // ---------------------------------------------------------------- bomb rounds
  private startRound(round: number, attackers: TeamId, now: number): void {
    this.clearRespawns();
    this.round = {
      round,
      attackers,
      phase: 'pre',
      endsAt: now + ROUND_PRE_MS,
      bomb: null,
      winner: null,
      reason: null,
    };
    const hadDrops = this.weaponDrops.size > 0;
    const hadGrenadeDrops = this.grenadeDrops.size > 0;
    this.weaponDrops.clear();
    this.grenadeDrops.clear();
    this.weaponDropOwners.clear();
    if (round > 1) {
      for (const p of this.players.values()) {
        this.resetVitals(p);
        this.resetInventory(p);
        p.weaponRevision++;
        p.loadoutWindowEndsAt = now + LOADOUT_WINDOW_MS;
        p.pose = null;
        p.poseDirty = false;
      }
    }
    if (hadDrops) this.broadcastWeaponDrops();
    if (hadGrenadeDrops) this.broadcastGrenadeDrops();
    this.broadcastRound(now);
    this.broadcastLobby();
    this.spawnAll();
  }

  private endRound(winner: TeamId, reason: RoundEndReason, now: number): void {
    const r = this.round;
    if (!r || (r.phase !== 'live' && r.phase !== 'planted')) return;
    r.phase = 'post';
    r.endsAt = now + ROUND_POST_MS;
    r.winner = winner;
    r.reason = reason;
    this.scores[winner]++;
    for (const p of this.players.values()) {
      if (p.action) this.cancelAction(p, now, p.action.kind === 'revive');
    }
    this.broadcastRound(now);
    this.broadcastLobby();
  }

  private nextRound(now: number): void {
    const r = this.round;
    if (!r) return;
    const [a, b] = this.scores;
    if (a >= BOMB_ROUNDS_TO_WIN || b >= BOMB_ROUNDS_TO_WIN || r.round >= BOMB_ROUNDS) {
      this.endMatch(a > b ? 0 : b > a ? 1 : otherTeam(r.attackers));
      return;
    }
    this.startRound(r.round + 1, otherTeam(r.attackers), now);
  }

  /**
   * Bomb mode: a team is eliminated when none of its members is alive and standing. Its downed
   * members then die, and the round is decided (attackers eliminated after the plant keep the
   * round going until the bomb detonates or is defused).
   */
  private checkElimination(now: number): void {
    const r = this.round;
    if (this.config.mode !== 'bomb' || this.phase !== 'playing' || !r) return;
    if (r.phase !== 'live' && r.phase !== 'planted') return;
    const up: [boolean, boolean] = [false, false];
    for (const p of this.players.values())
      if (p.info.alive && !p.info.downed) up[p.info.team] = true;
    for (const team of [0, 1] as const) {
      if (up[team]) continue;
      for (const p of [...this.players.values()]) {
        if (p.info.team !== team || !p.info.alive || !p.info.downed) continue;
        p.lastHitHeadshot = false;
        this.die(p, p.downedBy, now);
      }
    }
    const defenders = otherTeam(r.attackers);
    if (!up[r.attackers] && r.phase === 'planted') return;
    if (!up[defenders]) this.endRound(r.attackers, 'eliminated', now);
    else if (!up[r.attackers] && r.phase === 'live') this.endRound(defenders, 'eliminated', now);
  }

  private endMatch(winner: TeamId, winnerId?: string): void {
    this.phase = 'ended';
    this.clearRespawns();
    for (const p of this.players.values()) {
      p.action = null;
      p.info.ready = false;
    }
    this.broadcast({
      t: 'end',
      winner,
      scores: [this.scores[0], this.scores[1]],
      ...(winnerId ? { winnerId } : {}),
    });
    this.broadcastLobby();
  }

  private broadcastRound(now: number): void {
    const round = this.roundState(now);
    if (round) this.broadcast({ t: 'round', round });
  }

  // ---------------------------------------------------------------- pose relay
  flushPoses(): void {
    if (this.phase !== 'playing') return;
    const dirty: [string, PoseState][] = [];
    for (const p of this.players.values()) {
      if (p.poseDirty && p.pose) dirty.push([p.info.id, this.relayPose(p, p.pose)]);
      p.poseDirty = false;
    }
    if (dirty.length === 0) return;
    for (const r of this.players.values()) {
      const poses: Record<string, PoseState> = {};
      let any = false;
      for (const [id, s] of dirty) {
        if (id === r.info.id) continue;
        poses[id] = s;
        any = true;
      }
      if (any) this.sendTo(r, { t: 'poses', poses });
    }
  }

  private relayPose(p: Player, pose: PoseState): PoseState {
    if (!p.info.downed && !p.action) return pose;
    const out: PoseState = { ...pose };
    if (p.info.downed) out.downed = true;
    if (p.action) out.action = p.action.kind;
    return out;
  }

  // ---------------------------------------------------------------- lifecycle
  stop(): void {
    if (this.stopped) return;
    this.stopped = true;
    if (this.poseTimer) clearInterval(this.poseTimer);
    this.clearRespawns();
    for (const { conn, timer } of this.pending.values()) {
      clearTimeout(timer);
      conn.close();
    }
    this.pending.clear();
    for (const p of this.players.values()) if (p.conn) p.conn.close();
    this.players.clear();
    this.weaponDrops.clear();
    this.grenadeDrops.clear();
    this.weaponDropOwners.clear();
    this.events.clear();
  }

  // ---------------------------------------------------------------- helpers
  private addPlayer(id: string, name: string, team: TeamId, conn: HostConn | null): void {
    this.players.set(id, {
      info: { id, name, team, kills: 0, deaths: 0, alive: true },
      hp: MAX_HP,
      armor: MAX_ARMOR_HP,
      plates: START_PLATES,
      lastDamageAt: -Infinity,
      lastVitalsAt: -Infinity,
      pose: null,
      poseDirty: false,
      conn,
      hitTimes: [],
      lastHitHeadshot: false,
      grenadeCount: { explosive: 2, secondary: 2 },
      grenadeKind: 'flash',
      lastHeAt: -Infinity,
      respawnTimer: null,
      loadoutWindowEndsAt: 0,
      weaponRevision: 0,
      inventory: null,
      bleedHp: 0,
      bleedUntil: 0,
      bleedPausedMs: null,
      downedBy: null,
      action: null,
    });
  }

  private dropPlayer(p: Player): void {
    if (p.respawnTimer) clearTimeout(p.respawnTimer);
    this.cancelActionsInvolving(p, this.now());
    for (const [id, owner] of this.weaponDropOwners) {
      if (owner === p.info.id) this.weaponDropOwners.delete(id);
    }
    this.players.delete(p.info.id);
  }

  private clearRespawns(): void {
    for (const p of this.players.values()) {
      if (p.respawnTimer) clearTimeout(p.respawnTimer);
      p.respawnTimer = null;
      p.loadoutWindowEndsAt = 0;
    }
  }

  private teamCounts(): [number, number] {
    const c: [number, number] = [0, 0];
    for (const p of this.players.values()) c[p.info.team]++;
    return c;
  }

  private pickTeam(requested: TeamId | undefined): TeamId {
    const c = this.teamCounts();
    if (requested !== undefined) {
      const after: [number, number] = [c[0], c[1]];
      after[requested]++;
      if (Math.abs(after[0] - after[1]) <= 1) return requested;
    }
    return c[1] < c[0] ? 1 : 0;
  }

  /** Broadcasts a respawn for every player, spreading teammates over the team spawns. */
  private spawnAll(): void {
    const index: [number, number] = [0, 0];
    for (const p of this.players.values()) {
      const s = this.spawnFor(p, index[p.info.team]++);
      this.setBotSpawn(p, s);
      this.broadcast({
        t: 'respawn',
        id: p.info.id,
        ...s,
        weaponRevision: p.weaponRevision,
        loadout: p.loadout,
        ...(p.loadoutWindowEndsAt > this.now()
          ? { loadoutWindowMs: Math.max(0, p.loadoutWindowEndsAt - this.now()) }
          : {}),
      });
      this.sendVitals(p, this.now());
    }
  }

  private setBotSpawn(p: Player, s: SpawnSpot): void {
    if (!p.info.bot) return;
    p.pose = {
      x: s.x,
      y: s.y,
      z: s.z,
      yaw: s.yaw,
      pitch: 0,
      moving: false,
      sprinting: false,
      crouched: false,
      prone: false,
      sliding: false,
      weapon: 'ar',
    };
    p.poseDirty = true;
    this.botShotAt.delete(p.info.id);
  }

  private spawnFor(p: Player, index: number): SpawnSpot {
    const mode = this.config.mode;
    if (mode !== 'ffa') {
      const found = this.teamSpawnFinder?.(p.info.team, this.rand, index);
      if (found) return found;
      if (mode === 'bomb') return this.listSpawn(p.info.team, index);
    }
    return this.randomSpawn(p.info.team);
  }

  private listSpawn(team: TeamId, index: number): SpawnSpot {
    const list = TEAM_SPAWNS[team];
    const s = list[index % list.length] ?? { x: 0, y: 0, z: 0, yaw: 0 };
    return { x: s.x, y: s.y, z: s.z, yaw: s.yaw };
  }

  private randomSpawn(team: TeamId): SpawnSpot {
    const found = this.spawnFinder?.(this.rand);
    if (found) return found;
    const list = TEAM_SPAWNS[team];
    const s = list[Math.floor(this.rand() * list.length) % list.length] ?? {
      x: 0,
      y: 0,
      z: 0,
      yaw: 0,
    };
    return { x: s.x, y: s.y, z: s.z, yaw: s.yaw };
  }

  /** Starts or cancels the auto-start countdown to match the lobby's readiness. */
  private updateCountdown(): void {
    this.countdownEndsAt = null;
  }

  private tickCountdown(now: number): void {
    const endsAt = this.countdownEndsAt;
    if (endsAt === null) return;
    if (now >= endsAt) {
      this.startMatch();
      return;
    }
    const second = Math.ceil((endsAt - now) / 1000);
    if (second !== this.countdownSecond) {
      this.countdownSecond = second;
      this.broadcast({ t: 'lobby', lobby: this.lobby });
    }
  }

  private broadcastLobby(): void {
    this.updateCountdown();
    this.broadcast({ t: 'lobby', lobby: this.lobby });
  }

  private broadcast(m: HostMsg): void {
    for (const p of [...this.players.values()]) this.sendTo(p, m);
  }

  private sendTo(p: Player, m: HostMsg): void {
    if (p.info.bot) return;
    if (p.conn) {
      try {
        p.conn.send(m);
      } catch (e) {
        console.error('[host] send failed', e);
      }
      return;
    }
    this.emitLocal(m);
  }

  private emitLocal(m: HostMsg): void {
    const e = this.events;
    switch (m.t) {
      case 'lobby':
        e.emit('lobby', m.lobby);
        break;
      case 'readyNotice':
        e.emit('readyNotice', m.message);
        break;
      case 'start':
        e.emit('start');
        break;
      case 'poses':
        e.emit('poses', m.poses);
        break;
      case 'weaponDrops':
        e.emit('weaponDrops', m.drops);
        break;
      case 'grenadeDrops':
        e.emit('grenadeDrops', m.drops);
        break;
      case 'grenadeInventory':
        e.emit('grenadeInventory', m);
        break;
      case 'weaponAction':
        e.emit('weaponAction', m);
        break;
      case 'loadoutChange':
        e.emit('loadoutChange', m);
        break;
      case 'shot':
        e.emit('shot', m);
        break;
      case 'execution':
        e.emit('execution', m);
        break;
      case 'damage':
        e.emit('damage', m);
        break;
      case 'kill':
        e.emit('kill', m);
        break;
      case 'grenade':
        e.emit('grenade', m);
        break;
      case 'ping':
        e.emit('ping', m);
        break;
      case 'respawn':
        e.emit('respawn', m);
        break;
      case 'vitals':
        e.emit('vitals', m);
        break;
      case 'downed':
        e.emit('downed', m);
        break;
      case 'revive':
        e.emit('revive', m);
        break;
      case 'revived':
        e.emit('revived', m);
        break;
      case 'round':
        e.emit('round', m);
        break;
      case 'end':
        e.emit('end', m);
        break;
      default:
        break; // welcome / reject are remote-only
    }
  }
}
