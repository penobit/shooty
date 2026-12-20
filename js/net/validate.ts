// Shape-checking of everything that arrives from the network. Never trust remote data.
import { isGrenadeKind } from '../weapons/grenades.ts';
import type { GrenadeThrow } from './protocol.ts';

function parseGrenadeThrow(raw: Record<string, unknown>): GrenadeThrow | null {
  if (!isGrenadeKind(raw.kind)) return null;
  const ox = num(raw.ox),
    oy = num(raw.oy),
    oz = num(raw.oz);
  const vx = num(raw.vx, 100),
    vy = num(raw.vy, 100),
    vz = num(raw.vz, 100);
  if (ox === null || oy === null || oz === null || vx === null || vy === null || vz === null)
    return null;
  return { kind: raw.kind, ox, oy, oz, vx, vy, vz };
}
import type {
  BombSite,
  ClientMsg,
  HoldActionKind,
  HostMsg,
  GrenadeDrop,
  LobbyState,
  PlayerInfo,
  PoseState,
  PingTarget,
  RoomConfig,
  RoundState,
  TeamId,
  WeaponChange,
  WeaponPose,
} from './protocol.ts';
import { DEFAULT_GAME_MODE, isCameraMode, isGameMode } from './protocol.ts';
import { DEFAULT_MAP, isMapKey } from '../maps/definitions.ts';
import { isValidLoadout, normalizeLoadout, type Loadout } from '../weapons/loadout.ts';
import { isSkinKey } from '../skins/definitions.ts';
import { WEAPON_MAG_SIZE, type FirearmKey, type WeaponKey } from '../weapons/types.ts';
import { isWeaponCustomization } from '../weapons/customization.ts';
import { getWeaponSlot, type DroppedWeapon } from '../weapons/inventory.ts';

const COORD_LIMIT = 10000;

export function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

export function num(v: unknown, lim = COORD_LIMIT): number | null {
  if (typeof v !== 'number' || !Number.isFinite(v)) return null;
  return Math.max(-lim, Math.min(lim, v));
}

function parseExecutionAnchor(value: unknown): import('./protocol.ts').ExecutionAnchor | null {
  if (!isRecord(value)) return null;
  const x = num(value.x),
    y = num(value.y),
    z = num(value.z),
    yaw = num(value.yaw);
  return x === null || y === null || z === null || yaw === null ? null : { x, y, z, yaw };
}

export function parseTeam(v: unknown): TeamId | null {
  return v === 0 || v === 1 ? v : null;
}

export function cleanName(v: unknown): string {
  if (typeof v !== 'string') return 'Player';
  const s = v
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f<>]/g, '')
    .trim()
    .slice(0, 16);
  return s || 'Player';
}

function str(v: unknown, max: number): string | null {
  return typeof v === 'string' && v.length > 0 ? v.slice(0, max) : null;
}

function nonnegativeInt(v: unknown): v is number {
  return typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
}

export function isWeaponKey(v: unknown): v is WeaponKey {
  return typeof v === 'string' && Object.hasOwn(WEAPON_MAG_SIZE, v);
}

function isFirearmKey(v: unknown): v is FirearmKey {
  return isWeaponKey(v) && v !== 'knife';
}

/** A copy of `v` when it is a valid loadout (extra fields dropped), else null. */
export function parseLoadout(v: unknown): Loadout | null {
  if (!isValidLoadout(v)) return null;
  return normalizeLoadout(v);
}

/** Like parseLoadout, but repairs an invalid loadout (unknown kit -> DEFAULT_LOADOUT). */
export function sanitizeLoadout(v: unknown): Loadout {
  return parseLoadout(v) ?? normalizeLoadout(v);
}

function parseWeaponPose(v: unknown): WeaponPose | null {
  if (!isRecord(v) || !nonnegativeInt(v.revision) || !isRecord(v.loadout) || !Array.isArray(v.ammo))
    return null;
  const [sidearm, primary]: unknown[] = v.ammo;
  return nonnegativeInt(sidearm) && nonnegativeInt(primary)
    ? { revision: v.revision, loadout: sanitizeLoadout(v.loadout), ammo: [sidearm, primary] }
    : null;
}

function parseWeaponAmmo(
  v: unknown,
): Pick<DroppedWeapon, 'weapon' | 'ammo' | 'customization'> | null {
  if (!isRecord(v) || !isFirearmKey(v.weapon) || !nonnegativeInt(v.ammo)) return null;
  if (v.customization !== undefined && !isWeaponCustomization(v.customization)) return null;
  const capacity =
    v.customization?.magazine === 'extended'
      ? Math.ceil(WEAPON_MAG_SIZE[v.weapon] * 1.5)
      : WEAPON_MAG_SIZE[v.weapon];
  if (v.ammo > capacity) return null;
  return {
    weapon: v.weapon,
    ammo: v.ammo,
    ...(v.customization ? { customization: { ...v.customization } } : {}),
  };
}

function parseWeaponChange(v: unknown): WeaponChange | null {
  if (!isRecord(v) || !Array.isArray(v.slots)) return null;
  const [sidearm, primary]: unknown[] = v.slots;
  if (sidearm !== null && (!isFirearmKey(sidearm) || getWeaponSlot(sidearm) !== 0)) return null;
  if (primary !== null && (!isFirearmKey(primary) || getWeaponSlot(primary) !== 1)) return null;
  const equipped = v.equipped;
  if (
    equipped !== null &&
    equipped !== 'knife' &&
    (!isWeaponKey(equipped) || (equipped !== sidearm && equipped !== primary))
  )
    return null;
  const pickedUp = parseWeaponAmmo(v.pickedUp);
  if (v.pickedUp !== null && (!pickedUp || pickedUp.weapon !== equipped)) return null;
  return { slots: [sidearm, primary], equipped, pickedUp };
}

function parseWeaponDrop(v: unknown): DroppedWeapon | null {
  const weaponAmmo = parseWeaponAmmo(v);
  if (!weaponAmmo || !isRecord(v) || !nonnegativeInt(v.id)) return null;
  const x = num(v.x);
  const y = num(v.y);
  const z = num(v.z);
  const yaw = num(v.yaw, 1e6);
  if (x === null || y === null || z === null || yaw === null) return null;
  return { id: v.id, ...weaponAmmo, x, y, z, yaw };
}

function parsePingTarget(v: unknown): PingTarget | null {
  if (!isRecord(v)) return null;
  if (v.kind === 'enemy') {
    const id = str(v.id, 64);
    return id ? { kind: 'enemy', id } : null;
  }
  if (v.kind !== 'place') return null;
  const x = num(v.x),
    y = num(v.y),
    z = num(v.z);
  return x === null || y === null || z === null ? null : { kind: 'place', x, y, z };
}

export function isHoldActionKind(v: unknown): v is HoldActionKind {
  return v === 'revive' || v === 'plant' || v === 'defuse';
}

function parseTraversal(v: unknown): PoseState['traversal'] | null {
  if (!isRecord(v)) return null;
  const kind = v.kind;
  if (kind !== 'vault' && kind !== 'climb' && kind !== 'window') return null;
  const t = num(v.t, 1e6);
  return t === null ? null : { kind, t: Math.max(0, Math.min(1, t)) };
}

function parseView(v: unknown): PoseState['view'] | null {
  if (!isRecord(v)) return null;
  const vec = (value: unknown, limit: number): [number, number, number] | null => {
    if (!Array.isArray(value) || value.length !== 3) return null;
    const values = value.map((n: unknown) => num(n, limit));
    return values[0] === null || values[1] === null || values[2] === null
      ? null
      : [values[0]!, values[1]!, values[2]!];
  };
  const position = vec(v.position, 5),
    rotation = vec(v.rotation, 10);
  const cameraOffset = vec(v.cameraOffset, 5),
    cameraRotation = vec(v.cameraRotation, 1000000);
  const fov = num(v.fov, 120),
    ads = num(v.ads, 1),
    reload = num(v.reload, 1);
  const bolt = num(v.bolt, 1),
    knifeSwing = num(v.knifeSwing, 1),
    hand = num(v.hand, 1);
  const grenade: NonNullable<PoseState['view']>['grenade'] =
    isRecord(v.grenade) &&
    (v.grenade.kind === 'explosive' || v.grenade.kind === 'flash' || v.grenade.kind === 'smoke') &&
    num(v.grenade.t, 1) !== null
      ? { kind: v.grenade.kind, t: Math.max(0, num(v.grenade.t, 1)!) }
      : undefined;
  const gripValues = isRecord(v.grip)
    ? [
        num(v.grip.obstacleTopY),
        num(v.grip.gripX),
        num(v.grip.gripZ),
        num(v.grip.dirX, 1),
        num(v.grip.dirZ, 1),
      ]
    : [];
  const grip =
    gripValues.length === 5 && gripValues.every((n) => n !== null)
      ? {
          obstacleTopY: gripValues[0]!,
          gripX: gripValues[1]!,
          gripZ: gripValues[2]!,
          dirX: gripValues[3]!,
          dirZ: gripValues[4]!,
        }
      : undefined;
  if (
    !position ||
    !rotation ||
    !cameraOffset ||
    !cameraRotation ||
    fov === null ||
    ads === null ||
    reload === null ||
    bolt === null ||
    knifeSwing === null ||
    hand === null ||
    typeof v.visible !== 'boolean' ||
    typeof v.reloadBolt !== 'boolean'
  )
    return null;
  return {
    position,
    rotation,
    cameraOffset,
    cameraRotation,
    fov: Math.max(5, fov),
    visible: v.visible,
    ads: Math.max(0, ads),
    reload: Math.max(0, reload),
    bolt: Math.max(0, bolt),
    reloadBolt: v.reloadBolt,
    knifeSwing: Math.max(0, knifeSwing),
    hand: hand < 0 ? -1 : 1,
    ...(grenade ? { grenade } : {}),
    ...(grip ? { grip } : {}),
  };
}

export function parsePose(v: unknown): PoseState | null {
  if (!isRecord(v)) return null;
  const x = num(v.x),
    y = num(v.y),
    z = num(v.z);
  const yaw = num(v.yaw, 1e6),
    pitch = num(v.pitch, 1e6);
  const eyeHeight = num(v.eyeHeight, 1.65);
  const weapon = str(v.weapon, 32);
  const traversal = parseTraversal(v.traversal);
  const view = parseView(v.view);
  if (x === null || y === null || z === null || yaw === null || pitch === null || weapon === null)
    return null;
  return {
    x,
    y,
    ...(eyeHeight === null ? {} : { eyeHeight: Math.max(0.4, eyeHeight) }),
    z,
    yaw,
    pitch,
    moving: v.moving === true,
    sprinting: v.sprinting === true,
    crouched: v.crouched === true,
    prone: v.prone === true,
    sliding: v.sliding === true,
    weapon,
    ...(isWeaponCustomization(v.customization) ? { customization: { ...v.customization } } : {}),
    ...(traversal ? { traversal } : {}),
    ...(view ? { view } : {}),
    ...(v.downed === true ? { downed: true } : {}),
    ...(isHoldActionKind(v.action) ? { action: v.action } : {}),
  };
}

export function parseClientMsg(raw: unknown): ClientMsg | null {
  if (!isRecord(raw)) return null;
  switch (raw.t) {
    case 'join': {
      const team = parseTeam(raw.team);
      return team === null
        ? { t: 'join', name: cleanName(raw.name) }
        : { t: 'join', name: cleanName(raw.name), team };
    }
    case 'setTeam': {
      const team = parseTeam(raw.team);
      return team === null ? null : { t: 'setTeam', team };
    }
    case 'ready':
      return typeof raw.ready === 'boolean' ? { t: 'ready', ready: raw.ready } : null;
    case 'returnToLobby':
      return { t: 'returnToLobby' };
    case 'loadout': {
      const loadout = parseLoadout(raw.loadout);
      return loadout ? { t: 'loadout', loadout } : null;
    }
    case 'skin':
      return isSkinKey(raw.skin) ? { t: 'skin', skin: raw.skin } : null;
    case 'pose': {
      const s = parsePose(raw.s);
      const weapons = parseWeaponPose(raw.weapons);
      if (!s || (raw.weapons !== undefined && !weapons)) return null;
      return weapons ? { t: 'pose', s, weapons } : { t: 'pose', s };
    }
    case 'weaponAction': {
      if (!nonnegativeInt(raw.revision)) return null;
      if (typeof raw.automatic !== 'boolean') return null;
      const targetId = raw.targetId;
      if (targetId !== null && !nonnegativeInt(targetId)) return null;
      if (targetId === null && raw.automatic) return null;
      return { t: 'weaponAction', revision: raw.revision, targetId, automatic: raw.automatic };
    }
    case 'shot': {
      const weapon = str(raw.weapon, 32);
      const ox = num(raw.ox),
        oy = num(raw.oy),
        oz = num(raw.oz);
      const dx = num(raw.dx, 1000),
        dy = num(raw.dy, 1000),
        dz = num(raw.dz, 1000);
      const hand = raw.hand;
      if (
        weapon === null ||
        ox === null ||
        oy === null ||
        oz === null ||
        dx === null ||
        dy === null ||
        dz === null ||
        (hand !== undefined && (weapon !== 'elites' || (hand !== 'right' && hand !== 'left')))
      )
        return null;
      return { t: 'shot', weapon, hand, ox, oy, oz, dx, dy, dz };
    }
    case 'hit': {
      const target = str(raw.target, 64);
      const damage = num(raw.damage, 1e6);
      if (target === null || damage === null) return null;
      return {
        t: 'hit',
        target,
        damage,
        ...(raw.headshot === true ? { headshot: true } : {}),
        ...(raw.grenade === true ? { grenade: true as const } : {}),
      };
    }
    case 'execute': {
      const target = str(raw.target, 64);
      const kind = raw.kind;
      return target && (kind === 'neck-snap' || kind === 'kick-pistol' || kind === 'knife')
        ? { t: 'execute', target, kind }
        : null;
    }
    case 'grenade': {
      const grenade = parseGrenadeThrow(raw);
      return grenade ? { t: 'grenade', ...grenade } : null;
    }
    case 'grenadePickup':
      return nonnegativeInt(raw.id) && typeof raw.automatic === 'boolean'
        ? { t: 'grenadePickup', id: raw.id, automatic: raw.automatic }
        : null;
    case 'ping': {
      const target = parsePingTarget(raw.target);
      return target ? { t: 'ping', target } : null;
    }
    case 'actionStart': {
      if (!isHoldActionKind(raw.kind)) return null;
      if (raw.kind !== 'revive') return { t: 'actionStart', kind: raw.kind };
      const target = str(raw.target, 64);
      return target === null ? null : { t: 'actionStart', kind: raw.kind, target };
    }
    case 'actionCancel':
      return { t: 'actionCancel' };
    case 'plate':
      return { t: 'plate' };
    case 'start':
      return { t: 'start' };
    default:
      return null;
  }
}

function parseScores(v: unknown): [number, number] | null {
  if (!Array.isArray(v)) return null;
  const a = num(v[0], 1e6),
    b = num(v[1], 1e6);
  return a === null || b === null ? null : [a, b];
}

function parsePlayer(v: unknown): PlayerInfo | null {
  if (!isRecord(v)) return null;
  const id = str(v.id, 64);
  const team = parseTeam(v.team);
  const kills = num(v.kills, 1e6),
    deaths = num(v.deaths, 1e6);
  if (id === null || team === null || kills === null || deaths === null) return null;
  const loadout = parseLoadout(v.loadout);
  return {
    id,
    name: cleanName(v.name),
    team,
    kills,
    deaths,
    alive: v.alive !== false,
    ...(v.downed === true ? { downed: true } : {}),
    ...(v.ready === true ? { ready: true } : {}),
    ...(v.bot === true ? { bot: true } : {}),
    ...(loadout ? { loadout } : {}),
    ...(isSkinKey(v.skin) ? { skin: v.skin } : {}),
  };
}

function parseBombSite(v: unknown): BombSite | null {
  if (!isRecord(v) || (v.id !== 'A' && v.id !== 'B')) return null;
  const x = num(v.x),
    z = num(v.z),
    radius = num(v.radius, 1000);
  if (x === null || z === null || radius === null || radius <= 0) return null;
  return { id: v.id, x, z, radius };
}

const ROUND_PHASES: readonly RoundState['phase'][] = ['pre', 'live', 'planted', 'post'];
const ROUND_END_REASONS: readonly NonNullable<RoundState['reason']>[] = [
  'eliminated',
  'time',
  'detonated',
  'defused',
];

function isRoundPhase(v: unknown): v is RoundState['phase'] {
  return ROUND_PHASES.some((phase) => phase === v);
}

function isRoundEndReason(v: unknown): v is NonNullable<RoundState['reason']> {
  return ROUND_END_REASONS.some((reason) => reason === v);
}

export function parseRoundState(v: unknown): RoundState | null {
  if (!isRecord(v) || !Array.isArray(v.sites)) return null;
  const round = num(v.round, 1000);
  const attackers = parseTeam(v.attackers);
  const remainingMs = num(v.remainingMs, 1e7);
  const wins = parseScores(v.wins);
  if (
    round === null ||
    attackers === null ||
    remainingMs === null ||
    wins === null ||
    !isRoundPhase(v.phase)
  )
    return null;
  const sites: BombSite[] = [];
  for (const raw of v.sites.slice(0, 8)) {
    const site = parseBombSite(raw);
    if (!site) return null;
    sites.push(site);
  }
  let bomb: RoundState['bomb'] = null;
  if (v.bomb !== null && v.bomb !== undefined) {
    if (!isRecord(v.bomb) || (v.bomb.site !== 'A' && v.bomb.site !== 'B')) return null;
    const x = num(v.bomb.x),
      y = num(v.bomb.y),
      z = num(v.bomb.z);
    if (x === null || y === null || z === null) return null;
    bomb = { site: v.bomb.site, x, y, z };
  }
  let action: RoundState['action'] = null;
  if (v.action !== null && v.action !== undefined) {
    if (!isRecord(v.action) || (v.action.kind !== 'plant' && v.action.kind !== 'defuse'))
      return null;
    const player = str(v.action.player, 64);
    const left = num(v.action.remainingMs, 1e7);
    if (player === null || left === null) return null;
    action = { kind: v.action.kind, player, remainingMs: Math.max(0, left) };
  }
  const winner = v.winner === null || v.winner === undefined ? null : parseTeam(v.winner);
  if (winner === null && v.winner !== null && v.winner !== undefined) return null;
  return {
    round,
    attackers,
    phase: v.phase,
    remainingMs: Math.max(0, remainingMs),
    wins,
    sites,
    bomb,
    action,
    winner,
    reason: isRoundEndReason(v.reason) ? v.reason : null,
  };
}

export function isVisibility(v: unknown): v is NonNullable<RoomConfig['visibility']> {
  return v === 'public' || v === 'private';
}

export function parseLobby(v: unknown): LobbyState | null {
  if (!isRecord(v) || !isRecord(v.config) || !Array.isArray(v.players)) return null;
  const scores = parseScores(v.scores);
  const phase = v.phase;
  if (scores === null || (phase !== 'lobby' && phase !== 'playing' && phase !== 'ended'))
    return null;
  const maxScore = num(v.config.maxScore, 1e6),
    maxPlayers = num(v.config.maxPlayers, 64);
  if (maxScore === null || maxPlayers === null) return null;
  const players: PlayerInfo[] = [];
  for (const p of v.players.slice(0, 64)) {
    const pi = parsePlayer(p);
    if (pi) players.push(pi);
  }
  const round = v.round === undefined || v.round === null ? null : parseRoundState(v.round);
  const countdownMs = num(v.countdownMs, 60_000);
  return {
    config: {
      name: typeof v.config.name === 'string' ? v.config.name.slice(0, 32) : 'Room',
      mode: isGameMode(v.config.mode) ? v.config.mode : DEFAULT_GAME_MODE,
      maxScore,
      maxPlayers,
      map: isMapKey(v.config.map) ? v.config.map : DEFAULT_MAP,
      camera: isCameraMode(v.config.camera) ? v.config.camera : 'free',
      ...(isVisibility(v.config.visibility) ? { visibility: v.config.visibility } : {}),
    },
    players,
    scores,
    phase,
    ...(round ? { round } : {}),
    ...(countdownMs !== null && countdownMs >= 0 ? { countdownMs } : {}),
  };
}

export function parseHostMsg(raw: unknown): HostMsg | null {
  if (!isRecord(raw)) return null;
  switch (raw.t) {
    case 'welcome': {
      const you = str(raw.you, 64);
      const lobby = parseLobby(raw.lobby);
      return you !== null && lobby ? { t: 'welcome', you, lobby } : null;
    }
    case 'lobby': {
      const lobby = parseLobby(raw.lobby);
      return lobby ? { t: 'lobby', lobby } : null;
    }
    case 'reject':
      return {
        t: 'reject',
        reason: typeof raw.reason === 'string' ? raw.reason.slice(0, 100) : 'Rejected',
      };
    case 'readyNotice':
      return typeof raw.message === 'string'
        ? { t: 'readyNotice', message: raw.message.slice(0, 200) }
        : null;
    case 'start':
      return { t: 'start' };
    case 'poses': {
      if (!isRecord(raw.poses)) return null;
      const poses: Record<string, PoseState> = {};
      for (const [id, p] of Object.entries(raw.poses)) {
        const pose = parsePose(p);
        if (pose && id.length <= 64) poses[id] = pose;
      }
      return { t: 'poses', poses };
    }
    case 'weaponDrops': {
      if (!Array.isArray(raw.drops) || raw.drops.length > 128) return null;
      const drops: DroppedWeapon[] = [];
      for (const rawDrop of raw.drops) {
        const drop = parseWeaponDrop(rawDrop);
        if (!drop) return null;
        drops.push(drop);
      }
      return { t: 'weaponDrops', drops };
    }
    case 'grenadeDrops': {
      if (!Array.isArray(raw.drops) || raw.drops.length > 128) return null;
      const drops: GrenadeDrop[] = [];
      for (const drop of raw.drops) {
        if (
          !isRecord(drop) ||
          !nonnegativeInt(drop.id) ||
          !isGrenadeKind(drop.kind) ||
          !nonnegativeInt(drop.count) ||
          drop.count < 1 ||
          drop.count > 2
        )
          return null;
        const x = num(drop.x),
          y = num(drop.y),
          z = num(drop.z);
        if (x === null || y === null || z === null) return null;
        drops.push({ id: drop.id, kind: drop.kind, count: drop.count, x, y, z });
      }
      return { t: 'grenadeDrops', drops };
    }
    case 'grenadeInventory':
      if (
        !nonnegativeInt(raw.explosive) ||
        raw.explosive > 2 ||
        !nonnegativeInt(raw.secondary) ||
        raw.secondary > 2 ||
        (raw.kind !== 'flash' && raw.kind !== 'smoke')
      )
        return null;
      return {
        t: 'grenadeInventory',
        explosive: raw.explosive,
        secondary: raw.secondary,
        kind: raw.kind,
      };
    case 'weaponAction': {
      if (!nonnegativeInt(raw.revision)) return null;
      const change = parseWeaponChange(raw.change);
      if (raw.change !== null && !change) return null;
      return { t: 'weaponAction', revision: raw.revision, change };
    }
    case 'loadoutChange': {
      const loadout = parseLoadout(raw.loadout);
      if (!nonnegativeInt(raw.revision) || !loadout) return null;
      return { t: 'loadoutChange', revision: raw.revision, loadout };
    }
    case 'execution': {
      const attacker = str(raw.attacker, 64);
      const target = str(raw.target, 64);
      const kind = raw.kind;
      if (
        !attacker ||
        !target ||
        attacker === target ||
        (kind !== 'neck-snap' && kind !== 'kick-pistol' && kind !== 'knife')
      )
        return null;
      if (raw.start === undefined) return { t: 'execution', attacker, target, kind };
      if (!isRecord(raw.start)) return null;
      const attackerStart = parseExecutionAnchor(raw.start.attacker);
      const targetStart = parseExecutionAnchor(raw.start.target);
      if (!attackerStart || !targetStart) return null;
      return {
        t: 'execution',
        attacker,
        target,
        kind,
        start: { attacker: attackerStart, target: targetStart },
      };
    }
    case 'shot': {
      const id = str(raw.id, 64);
      const m = parseClientMsg({ ...raw, t: 'shot' });
      if (id === null || !m || m.t !== 'shot') return null;
      return {
        t: 'shot',
        id,
        weapon: m.weapon,
        hand: m.hand,
        ox: m.ox,
        oy: m.oy,
        oz: m.oz,
        dx: m.dx,
        dy: m.dy,
        dz: m.dz,
      };
    }
    case 'damage': {
      const target = str(raw.target, 64),
        attacker = str(raw.attacker, 64);
      const hp = num(raw.hp, 1e6);
      const armor = num(raw.armor, 1e6);
      if (target === null || attacker === null || hp === null) return null;
      return {
        t: 'damage',
        target,
        attacker,
        hp,
        zoneKill: raw.zoneKill === true,
        ...(armor === null ? {} : { armor: Math.max(0, armor) }),
        ...(raw.armorBroke === true ? { armorBroke: true } : {}),
        ...(raw.downed === true ? { downed: true } : {}),
      };
    }
    case 'vitals': {
      const hp = num(raw.hp, 1e6),
        armor = num(raw.armor, 1e6),
        plates = num(raw.plates, 1000);
      if (hp === null || armor === null || plates === null) return null;
      return {
        t: 'vitals',
        hp: Math.max(0, hp),
        armor: Math.max(0, armor),
        plates: Math.max(0, Math.floor(plates)),
      };
    }
    case 'downed': {
      const victim = str(raw.victim, 64),
        attacker = str(raw.attacker, 64);
      const bleedMs = num(raw.bleedMs, 1e7);
      if (victim === null || attacker === null || bleedMs === null) return null;
      return { t: 'downed', victim, attacker, bleedMs: Math.max(0, bleedMs) };
    }
    case 'revive': {
      const target = str(raw.target, 64);
      const reviver = raw.reviver === null ? null : str(raw.reviver, 64);
      const remainingMs = num(raw.remainingMs, 1e7);
      if (target === null || remainingMs === null || (reviver === null && raw.reviver !== null))
        return null;
      return { t: 'revive', target, reviver, remainingMs: Math.max(0, remainingMs) };
    }
    case 'revived': {
      const target = str(raw.target, 64),
        reviver = str(raw.reviver, 64);
      const hp = num(raw.hp, 1e6);
      if (target === null || reviver === null || hp === null) return null;
      return { t: 'revived', target, reviver, hp: Math.max(0, hp) };
    }
    case 'round': {
      const round = parseRoundState(raw.round);
      return round ? { t: 'round', round } : null;
    }
    case 'grenade': {
      const id = str(raw.id, 64);
      const grenade = parseGrenadeThrow(raw);
      return id !== null && grenade ? { t: 'grenade', id, ...grenade } : null;
    }
    case 'kill': {
      const victim = str(raw.victim, 64),
        killer = str(raw.killer, 64);
      const scores = parseScores(raw.scores);
      if (victim === null || killer === null || scores === null) return null;
      return {
        t: 'kill',
        victim,
        killer,
        scores,
        weapon: isWeaponKey(raw.weapon) ? raw.weapon : null,
        headshot: raw.headshot === true,
      };
    }
    case 'ping': {
      const player = str(raw.player, 64);
      const target = parsePingTarget(raw.target);
      return player && target ? { t: 'ping', player, target } : null;
    }
    case 'respawn': {
      const id = str(raw.id, 64);
      const x = num(raw.x),
        y = num(raw.y),
        z = num(raw.z),
        yaw = num(raw.yaw, 1e6);
      if (id === null || x === null || y === null || z === null || yaw === null) return null;
      const weaponRevision = nonnegativeInt(raw.weaponRevision) ? raw.weaponRevision : 0;
      if (
        raw.loadoutWindowMs !== undefined &&
        (!nonnegativeInt(raw.loadoutWindowMs) || raw.loadoutWindowMs > 15000)
      )
        return null;
      const window =
        raw.loadoutWindowMs === undefined ? {} : { loadoutWindowMs: raw.loadoutWindowMs };
      if (raw.loadout === undefined)
        return { t: 'respawn', id, x, y, z, yaw, weaponRevision, ...window };
      if (!Array.isArray(raw.loadout)) return null;
      const [sidearm, primary]: unknown[] = raw.loadout;
      if (!isFirearmKey(sidearm) || getWeaponSlot(sidearm) !== 0) return null;
      if (!isFirearmKey(primary) || getWeaponSlot(primary) !== 1) return null;
      return {
        t: 'respawn',
        id,
        x,
        y,
        z,
        yaw,
        weaponRevision,
        loadout: [sidearm, primary],
        ...window,
      };
    }
    case 'end': {
      const winner = parseTeam(raw.winner);
      const scores = parseScores(raw.scores);
      const winnerId = str(raw.winnerId, 64);
      if (winner === null || !scores) return null;
      return winnerId === null
        ? { t: 'end', winner, scores }
        : { t: 'end', winner, scores, winnerId };
    }
    default:
      return null;
  }
}
