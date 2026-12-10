// Authoritative room logic. Transport-agnostic: connections are injected via HostConn so the
// rules can be tested without WebRTC.
import { Emitter } from './emitter.ts';
import { parseClientMsg, cleanName, isWeaponKey } from './validate.ts';
import { DEFAULT_MAP, isMapKey } from '../maps/definitions.ts';
import { KITS, canKitBuyWeapon, type KitKey } from '../weapons/kits.ts';
import { WEAPON_MAG_SIZE, type WeaponKey } from '../weapons/types.ts';
import { KNIFE_SLASH, KNIFE_STAB } from '../weapons/melee.ts';
import {
  GRENADE_MAX_SPEED,
  HE_MAX_DAMAGE,
  createGrenadeCounts,
  type GrenadeCounts,
} from '../weapons/grenades.ts';
import {
  getWeaponSlot,
  BUY_WINDOW_MS,
  RESPAWN_BUY_WINDOW_MS,
  WEAPON_INTERACT_RANGE,
  WEAPON_WALKOVER_HEIGHT,
  WEAPON_WALKOVER_RADIUS,
  type DroppedWeapon,
  type FirearmLoadout,
  type WeaponSlots,
} from '../weapons/inventory.ts';
import { isCameraMode, MAX_PLAYERS, RESPAWN_SECONDS, STATE_HZ, TEAM_SPAWNS } from './protocol.ts';
import type {
  ClientMsg,
  GrenadeThrow,
  HostMsg,
  LobbyState,
  PlayerInfo,
  PoseState,
  PingTarget,
  RoomConfig,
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

export interface HostOptions {
  spawnLoadout?: (random: () => number) => FirearmLoadout;
  random?: () => number;
  now?: () => number; // ms
  /** Disable the pose-relay interval (tests call flushPoses()). */
  manualPoseFlush?: boolean;
  /** Returns a random wall-free spawn, or null if none was found (falls back to TEAM_SPAWNS). */
  spawnFinder?: (rand: () => number) => { x: number; y: number; z: number; yaw: number } | null;
  placeWeaponDrop?: (
    pose: PoseState,
    forward: boolean,
  ) => Pick<DroppedWeapon, 'x' | 'y' | 'z' | 'yaw'>;
  isWeaponDropVisible?: (pose: PoseState, drop: DroppedWeapon) => boolean;
  isWeaponDropTargeted?: (pose: PoseState, drop: DroppedWeapon) => boolean;
}

interface Player {
  info: PlayerInfo;
  hp: number;
  pose: PoseState | null;
  poseDirty: boolean;
  conn: HostConn | null; // null = host's own local player
  hitTimes: number[];
  lastHitHeadshot: boolean;
  respawnTimer: ReturnType<typeof setTimeout> | null;
  buyUntil: number; // ms (host clock); purchases are accepted until then
  weaponRevision: number;
  inventory: { slots: WeaponSlots; ammo: [number, number]; equipped: WeaponKey | null } | null;
  grenades: GrenadeCounts; // left this life
  lastHeAt: number; // ms (host clock) of the last HE throw; -Infinity if none
  loadout?: FirearmLoadout;
  kit?: KitKey;
}

const MAX_HP = 100;
const MAX_HITS_PER_SEC = 20;
const MAX_DAMAGE = 120;
const JOIN_TIMEOUT_MS = 10000;
const MAX_WEAPON_DROPS = 128;
const MIN_INTERACT_DOT = 0.9;
// HE damage reports are only accepted this long after that player threw an HE (fuse + lag).
const HE_HIT_WINDOW_MS = 5000;
const GRENADE_ORIGIN_RANGE = 3; // release point must be this close to the thrower's eye

export function getPoseEyeY(pose: PoseState): number {
  return pose.y + (pose.eyeHeight ?? (pose.prone ? 0.52 : pose.crouched ? 1.05 : 1.6));
}

function isWalkingOverDrop(pose: PoseState, drop: DroppedWeapon): boolean {
  return (
    Math.hypot(pose.x - drop.x, pose.z - drop.z) <= WEAPON_WALKOVER_RADIUS &&
    Math.abs(pose.y - drop.y) <= WEAPON_WALKOVER_HEIGHT
  );
}

function canTargetDrop(pose: PoseState, drop: DroppedWeapon): boolean {
  const dx = drop.x - pose.x;
  const dy = drop.y - getPoseEyeY(pose);
  const dz = drop.z - pose.z;
  const distance = Math.hypot(dx, dy, dz);
  if (distance > WEAPON_INTERACT_RANGE) return false;
  const horizontal = Math.cos(pose.pitch);
  const projected =
    -dx * Math.sin(pose.yaw) * horizontal +
    dy * Math.sin(pose.pitch) -
    dz * Math.cos(pose.yaw) * horizontal;
  return projected >= distance * MIN_INTERACT_DOT;
}

function defaultDropPosition(
  pose: PoseState,
  forward: boolean,
): Pick<DroppedWeapon, 'x' | 'y' | 'z' | 'yaw'> {
  const distance = forward ? 1.2 : 0;
  return {
    x: pose.x - Math.sin(pose.yaw) * distance,
    y: pose.y + 0.1,
    z: pose.z - Math.cos(pose.yaw) * distance,
    yaw: pose.yaw,
  };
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
  private readonly now: () => number;
  private readonly spawnLoadout: HostOptions['spawnLoadout'];
  private readonly placeWeaponDrop: NonNullable<HostOptions['placeWeaponDrop']>;
  private readonly isWeaponDropVisible: NonNullable<HostOptions['isWeaponDropVisible']>;
  private readonly isWeaponDropTargeted: NonNullable<HostOptions['isWeaponDropTargeted']>;
  private readonly weaponDrops = new Map<number, DroppedWeapon>();
  private readonly weaponDropOwners = new Map<number, string>();
  private nextWeaponDropId = 1;

  constructor(
    readonly selfId: string,
    selfName: string,
    config: RoomConfig,
    opts: HostOptions = {},
  ) {
    this.rand = opts.random ?? Math.random;
    this.spawnFinder = opts.spawnFinder ?? null;
    this.now = opts.now ?? Date.now;
    this.spawnLoadout = opts.spawnLoadout;
    this.placeWeaponDrop = opts.placeWeaponDrop ?? defaultDropPosition;
    this.isWeaponDropVisible = opts.isWeaponDropVisible ?? (() => true);
    this.isWeaponDropTargeted = opts.isWeaponDropTargeted ?? canTargetDrop;
    this.config = {
      name: String(config.name).slice(0, 32) || 'Room',
      maxScore: Math.max(1, Math.floor(config.maxScore) || 1),
      maxPlayers: Math.max(2, Math.min(MAX_PLAYERS, Math.floor(config.maxPlayers) || MAX_PLAYERS)),
      map: isMapKey(config.map) ? config.map : DEFAULT_MAP,
      camera: isCameraMode(config.camera) ? config.camera : 'free',
    };
    this.addPlayer(selfId, cleanName(selfName), 0, null);
    if (!opts.manualPoseFlush)
      this.poseTimer = setInterval(() => this.flushPoses(), 1000 / STATE_HZ);
  }

  // ---------------------------------------------------------------- state access
  get lobby(): LobbyState {
    return {
      config: { ...this.config },
      players: [...this.players.values()].map((p) => ({ ...p.info })),
      scores: [this.scores[0], this.scores[1]],
      phase: this.phase,
    };
  }

  hpOf(id: string): number | undefined {
    return this.players.get(id)?.hp;
  }

  // ---------------------------------------------------------------- connections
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
    switch (msg.t) {
      case 'setTeam':
        this.setTeam(p.info.id, msg.team);
        break;
      case 'pose':
        this.pose(p.info.id, msg.s, msg.weapons);
        break;
      case 'weaponAction':
        this.weaponAction(p.info.id, msg.revision, msg);
        break;
      case 'shot':
        this.shot(p.info.id, msg);
        break;
      case 'hit':
        this.hit(p.info.id, msg.target, msg.damage, false, msg.grenade === true);
        break;
      case 'grenade':
        this.grenade(p.info.id, msg);
        break;
      case 'ping':
        this.ping(p.info.id, msg.target);
        break;
      default:
        break; // join (dup) / start (host only) ignored
    }
  }

  // ---------------------------------------------------------------- local (host player) API
  setTeam(id: string, team: TeamId): void {
    const p = this.players.get(id);
    if (!p || this.phase !== 'lobby' || p.info.team === team) return;
    const counts = this.teamCounts();
    counts[p.info.team]--;
    counts[team]++;
    if (Math.abs(counts[0] - counts[1]) > 1) return;
    p.info.team = team;
    this.broadcastLobby();
  }

  startMatch(): void {
    if (this.phase !== 'lobby') return;
    this.phase = 'playing';
    const buyUntil = this.now() + BUY_WINDOW_MS;
    this.scores = [0, 0];
    this.weaponDrops.clear();
    this.weaponDropOwners.clear();
    for (const p of this.players.values()) {
      p.info.kills = 0;
      p.info.deaths = 0;
      p.info.alive = true;
      p.hp = MAX_HP;
      p.buyUntil = buyUntil;
      p.pose = null;
      p.poseDirty = false;
      p.loadout = this.spawnLoadout?.(this.rand);
      this.resetInventory(p);
    }
    this.broadcast({ t: 'start' });
    this.broadcastLobby();
    // initial team spawn positions
    for (const p of this.players.values()) {
      const s = this.randomSpawn(p.info.team);
      this.broadcast({
        t: 'respawn',
        id: p.info.id,
        ...s,
        weaponRevision: p.weaponRevision,
        loadout: p.loadout,
      });
    }
  }

  pose(id: string, s: PoseState, weapons?: WeaponPose): void {
    const p = this.players.get(id);
    if (!p || this.phase !== 'playing' || !p.info.alive) return;
    for (const [dropId, owner] of this.weaponDropOwners) {
      const drop = this.weaponDrops.get(dropId);
      if (drop && owner === id && !isWalkingOverDrop(s, drop)) this.weaponDropOwners.delete(dropId);
    }
    if (weapons?.revision === p.weaponRevision) {
      p.kit ??= weapons.kit;
      p.loadout ??= [...KITS[weapons.kit].weapons];
      p.inventory ??= { slots: [...p.loadout], ammo: [0, 0], equipped: null };
      const inventory = p.inventory;
      inventory.equipped =
        s.weapon === 'knife'
          ? 'knife'
          : (inventory.slots.find((weapon) => weapon === s.weapon) ?? null);
      for (const slot of [0, 1] as const) {
        const weapon = inventory.slots[slot];
        inventory.ammo[slot] = weapon ? Math.min(WEAPON_MAG_SIZE[weapon], weapons.ammo[slot]) : 0;
      }
    }
    p.pose = p.inventory ? { ...s, weapon: p.inventory.equipped ?? 'unarmed' } : s;
    p.poseDirty = true;
  }

  weaponAction(id: string, revision: number, action: WeaponAction): void {
    const player = this.players.get(id);
    if (!player) return;
    const change =
      player.weaponRevision === revision && this.phase === 'playing' && player.info.alive
        ? this.applyWeaponAction(player, action)
        : null;
    if (change) {
      player.weaponRevision++;
      if (!('purchase' in action)) this.broadcastWeaponDrops();
    }
    this.sendTo(player, { t: 'weaponAction', revision: player.weaponRevision, change });
  }

  private applyWeaponAction(p: Player, action: WeaponAction): WeaponChange | null {
    const { pose, inventory } = p;
    if (!pose || !inventory) return null;
    if ('purchase' in action) {
      if (
        this.now() >= p.buyUntil ||
        !p.loadout ||
        !p.kit ||
        !canKitBuyWeapon(p.kit, action.purchase)
      )
        return null;
      const weapon = action.purchase;
      const slot = getWeaponSlot(weapon);
      const ammo = WEAPON_MAG_SIZE[weapon];
      p.loadout[slot] = weapon;
      inventory.slots[slot] = weapon;
      inventory.ammo[slot] = ammo;
      inventory.equipped = weapon;
      p.pose = { ...pose, weapon };
      p.poseDirty = true;
      return { slots: [...inventory.slots], equipped: weapon, pickedUp: { weapon, ammo } };
    }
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
      inventory.equipped = target.weapon;
      pickedUp = { weapon: target.weapon, ammo: target.ammo };
    } else {
      const old = inventory.equipped;
      if (!old || old === 'knife' || action.automatic) return null;
      const slot = getWeaponSlot(old);
      this.dropPlayerWeapon(p, old, true);
      inventory.slots[slot] = null;
      inventory.ammo[slot] = 0;
      inventory.equipped = inventory.slots[1] ?? inventory.slots[0] ?? 'knife';
    }
    p.pose = { ...pose, weapon: inventory.equipped ?? 'unarmed' };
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

  shot(id: string, m: Omit<Extract<ClientMsg, { t: 'shot' }>, 't'>): void {
    const p = this.players.get(id);
    if (!p || this.phase !== 'playing' || !p.info.alive) return;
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
    if (!p || this.phase !== 'playing' || !p.info.alive || p.grenades[g.kind] <= 0) return;
    if (Math.hypot(g.vx, g.vy, g.vz) > GRENADE_MAX_SPEED) return;
    const pose = p.pose;
    if (
      pose &&
      Math.hypot(g.ox - pose.x, g.oy - getPoseEyeY(pose), g.oz - pose.z) > GRENADE_ORIGIN_RANGE
    )
      return;
    p.grenades[g.kind]--;
    if (g.kind === 'he') p.lastHeAt = this.now();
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
    for (const o of this.players.values()) if (o !== p) this.sendTo(o, out);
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
    // A grenade thrown just before dying still goes off.
    if (!shooter || !target || (!shooter.info.alive && !grenade) || !target.info.alive) return;
    if (shooter.info.team === target.info.team) return; // no friendly fire (incl. self)
    if (!Number.isFinite(damage) || damage < 1) return;
    if (grenade) {
      if (damage > HE_MAX_DAMAGE || this.now() - shooter.lastHeAt > HE_HIT_WINDOW_MS) return;
      headshot = false;
    } else if (shooter.inventory?.equipped === 'knife') {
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
    target.hp = Math.max(0, target.hp - Math.min(MAX_DAMAGE, damage));
    this.broadcast({
      t: 'damage',
      target: targetId,
      attacker: shooterId,
      hp: target.hp,
      zoneKill: false,
    });
    if (target.hp > 0) return;

    target.info.alive = false;
    if (this.dropPlayerWeapon(target, target.inventory?.equipped ?? null, false))
      this.broadcastWeaponDrops();
    target.pose = null;
    target.poseDirty = false;
    target.info.deaths++;
    shooter.info.kills++;
    this.scores[shooter.info.team]++;
    this.broadcast({
      t: 'kill',
      victim: targetId,
      killer: shooterId,
      scores: [this.scores[0], this.scores[1]],
      weapon: grenade
        ? null
        : (shooter.inventory?.equipped ??
          (isWeaponKey(shooter.pose?.weapon) ? shooter.pose.weapon : null)),
      headshot: target.lastHitHeadshot,
      ...(grenade ? { grenade: true as const } : {}),
    });
    if (this.scores[shooter.info.team] >= this.config.maxScore) {
      this.phase = 'ended';
      this.clearRespawns();
      this.broadcast({
        t: 'end',
        winner: shooter.info.team,
        scores: [this.scores[0], this.scores[1]],
      });
      this.broadcastLobby();
      return;
    }
    this.broadcastLobby();
    target.respawnTimer = setTimeout(() => this.respawn(target), RESPAWN_SECONDS * 1000);
  }

  ping(id: string, target: PingTarget): void {
    const player = this.players.get(id);
    if (!player || this.phase !== 'playing' || !player.info.alive) return;
    if (target.kind === 'enemy') {
      const enemy = this.players.get(target.id);
      if (!enemy?.info.alive || enemy.info.team === player.info.team || !enemy.pose) return;
    } else {
      const pose = player.pose;
      if (!pose || Math.hypot(target.x - pose.x, target.y - pose.y, target.z - pose.z) > 150)
        return;
    }
    for (const recipient of this.players.values()) {
      if (recipient.info.team === player.info.team)
        this.sendTo(recipient, { t: 'ping', player: id, target });
    }
  }

  private respawn(p: Player): void {
    p.respawnTimer = null;
    if (this.stopped || this.phase !== 'playing' || !this.players.has(p.info.id)) return;
    p.hp = MAX_HP;
    p.info.alive = true;
    p.lastHitHeadshot = false;
    p.buyUntil = this.now() + RESPAWN_BUY_WINDOW_MS;
    this.resetInventory(p);
    p.weaponRevision++;
    this.broadcast({
      t: 'respawn',
      id: p.info.id,
      ...this.randomSpawn(p.info.team),
      weaponRevision: p.weaponRevision,
      loadout: p.loadout,
    });
    this.broadcastLobby();
  }

  private resetInventory(p: Player): void {
    p.grenades = createGrenadeCounts();
    p.lastHeAt = -Infinity;
    const loadout = p.loadout;
    p.inventory = loadout
      ? {
          slots: [...loadout],
          ammo: [WEAPON_MAG_SIZE[loadout[0]], WEAPON_MAG_SIZE[loadout[1]]],
          equipped: loadout[1],
        }
      : null;
  }

  // ---------------------------------------------------------------- pose relay
  flushPoses(): void {
    if (this.phase !== 'playing') return;
    const dirty: [string, PoseState][] = [];
    for (const p of this.players.values()) {
      if (p.poseDirty && p.pose) dirty.push([p.info.id, p.pose]);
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
    this.weaponDropOwners.clear();
    this.events.clear();
  }

  // ---------------------------------------------------------------- helpers
  private addPlayer(id: string, name: string, team: TeamId, conn: HostConn | null): void {
    this.players.set(id, {
      info: { id, name, team, kills: 0, deaths: 0, alive: true },
      hp: MAX_HP,
      pose: null,
      poseDirty: false,
      conn,
      hitTimes: [],
      lastHitHeadshot: false,
      respawnTimer: null,
      buyUntil: 0,
      weaponRevision: 0,
      inventory: null,
      grenades: createGrenadeCounts(),
      lastHeAt: -Infinity,
    });
  }

  private dropPlayer(p: Player): void {
    if (p.respawnTimer) clearTimeout(p.respawnTimer);
    for (const [id, owner] of this.weaponDropOwners) {
      if (owner === p.info.id) this.weaponDropOwners.delete(id);
    }
    this.players.delete(p.info.id);
  }

  private clearRespawns(): void {
    for (const p of this.players.values()) {
      if (p.respawnTimer) clearTimeout(p.respawnTimer);
      p.respawnTimer = null;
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

  private randomSpawn(team: TeamId): { x: number; y: number; z: number; yaw: number } {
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

  private broadcastLobby(): void {
    this.broadcast({ t: 'lobby', lobby: this.lobby });
  }

  private broadcast(m: HostMsg): void {
    for (const p of [...this.players.values()]) this.sendTo(p, m);
  }

  private sendTo(p: Player, m: HostMsg): void {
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
      case 'start':
        e.emit('start');
        break;
      case 'poses':
        e.emit('poses', m.poses);
        break;
      case 'weaponDrops':
        e.emit('weaponDrops', m.drops);
        break;
      case 'weaponAction':
        e.emit('weaponAction', m);
        break;
      case 'shot':
        e.emit('shot', m);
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
      case 'end':
        e.emit('end', m);
        break;
      default:
        break; // welcome / reject are remote-only
    }
  }
}
