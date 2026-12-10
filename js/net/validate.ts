// Shape-checking of everything that arrives from the network. Never trust remote data.
import type {
  ClientMsg,
  GrenadeThrow,
  HostMsg,
  LobbyState,
  PlayerInfo,
  PoseState,
  PingTarget,
  TeamId,
  WeaponChange,
  WeaponPose,
} from './protocol.ts';
import { isCameraMode } from './protocol.ts';
import { DEFAULT_MAP, isMapKey } from '../maps/definitions.ts';
import { KITS, type KitKey } from '../weapons/kits.ts';
import { WEAPON_MAG_SIZE, type FirearmKey, type WeaponKey } from '../weapons/types.ts';
import { getWeaponSlot, type DroppedWeapon } from '../weapons/inventory.ts';
import { isGrenadeKind } from '../weapons/grenades.ts';

const COORD_LIMIT = 10000;

export function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

export function num(v: unknown, lim = COORD_LIMIT): number | null {
  if (typeof v !== 'number' || !Number.isFinite(v)) return null;
  return Math.max(-lim, Math.min(lim, v));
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

function isKitKey(v: unknown): v is KitKey {
  return typeof v === 'string' && Object.hasOwn(KITS, v);
}

function parseWeaponPose(v: unknown): WeaponPose | null {
  if (!isRecord(v) || !nonnegativeInt(v.revision) || !isKitKey(v.kit) || !Array.isArray(v.ammo))
    return null;
  const [sidearm, primary]: unknown[] = v.ammo;
  return nonnegativeInt(sidearm) && nonnegativeInt(primary)
    ? { revision: v.revision, kit: v.kit, ammo: [sidearm, primary] }
    : null;
}

function parseWeaponAmmo(v: unknown): Pick<DroppedWeapon, 'weapon' | 'ammo'> | null {
  if (!isRecord(v) || !isFirearmKey(v.weapon) || !nonnegativeInt(v.ammo)) return null;
  if (v.ammo > WEAPON_MAG_SIZE[v.weapon]) return null;
  return { weapon: v.weapon, ammo: v.ammo };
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

export function parseGrenadeThrow(v: Record<string, unknown>): GrenadeThrow | null {
  if (!isGrenadeKind(v.kind)) return null;
  const ox = num(v.ox),
    oy = num(v.oy),
    oz = num(v.oz),
    vx = num(v.vx, 100),
    vy = num(v.vy, 100),
    vz = num(v.vz, 100);
  if (ox === null || oy === null || oz === null || vx === null || vy === null || vz === null)
    return null;
  return { kind: v.kind, ox, oy, oz, vx, vy, vz };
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
    case 'pose': {
      const s = parsePose(raw.s);
      const weapons = parseWeaponPose(raw.weapons);
      if (!s || (raw.weapons !== undefined && !weapons)) return null;
      return weapons ? { t: 'pose', s, weapons } : { t: 'pose', s };
    }
    case 'weaponAction': {
      if (!nonnegativeInt(raw.revision)) return null;
      if (raw.purchase !== undefined)
        return isFirearmKey(raw.purchase)
          ? { t: 'weaponAction', revision: raw.revision, purchase: raw.purchase }
          : null;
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
    case 'grenade': {
      const g = parseGrenadeThrow(raw);
      return g ? { t: 'grenade', ...g } : null;
    }
    case 'ping': {
      const target = parsePingTarget(raw.target);
      return target ? { t: 'ping', target } : null;
    }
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
  return { id, name: cleanName(v.name), team, kills, deaths, alive: v.alive !== false };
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
  return {
    config: {
      name: typeof v.config.name === 'string' ? v.config.name.slice(0, 32) : 'Room',
      maxScore,
      maxPlayers,
      map: isMapKey(v.config.map) ? v.config.map : DEFAULT_MAP,
      camera: isCameraMode(v.config.camera) ? v.config.camera : 'free',
    },
    players,
    scores,
    phase,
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
    case 'weaponAction': {
      if (!nonnegativeInt(raw.revision)) return null;
      const change = parseWeaponChange(raw.change);
      if (raw.change !== null && !change) return null;
      return { t: 'weaponAction', revision: raw.revision, change };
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
      if (target === null || attacker === null || hp === null) return null;
      return { t: 'damage', target, attacker, hp, zoneKill: raw.zoneKill === true };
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
        ...(raw.grenade === true ? { grenade: true as const } : {}),
      };
    }
    case 'grenade': {
      const id = str(raw.id, 64);
      const g = parseGrenadeThrow(raw);
      return id !== null && g ? { t: 'grenade', id, ...g } : null;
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
      if (raw.loadout === undefined) return { t: 'respawn', id, x, y, z, yaw, weaponRevision };
      if (!Array.isArray(raw.loadout)) return null;
      const [sidearm, primary]: unknown[] = raw.loadout;
      if (!isFirearmKey(sidearm) || getWeaponSlot(sidearm) !== 0) return null;
      if (!isFirearmKey(primary) || getWeaponSlot(primary) !== 1) return null;
      return { t: 'respawn', id, x, y, z, yaw, weaponRevision, loadout: [sidearm, primary] };
    }
    case 'end': {
      const winner = parseTeam(raw.winner);
      const scores = parseScores(raw.scores);
      return winner !== null && scores ? { t: 'end', winner, scores } : null;
    }
    default:
      return null;
  }
}
