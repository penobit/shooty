import * as THREE from 'three';
import { scene, camera } from '../core/scene.ts';
import { player } from '../entities/player.ts';
import { clearCorpses } from './corpses.ts';
import { enemies } from '../entities/enemies.ts';
import { clearImpacts } from '../entities/impacts.ts';
import { game, getEquippedWeapon } from '../state.ts';
import type { FiringHand, WeaponKey } from '../weapons/types.ts';
import type { FirearmKey } from '../weapons/catalog.ts';
import { canKitBuyWeapon } from '../weapons/kits.ts';
import { sounds } from '../audio/sounds.ts';
import { hideSlideLegs } from '../models/slide-legs.ts';
import {
  updateHUD,
  dmgFlashEl,
  showDamageDirection,
  clearDamageDirections,
  showHitMarker,
  showMenu,
} from '../ui/hud.ts';
import { collidesWithWall, getGroundHeight } from '../world/collision.ts';
import { applyMap, getActiveMap, getMapHalf } from '../world/map.ts';
import { input } from './input.ts';
import { startDeathCam, updateDeathCam, resetDeathCam, isDeathCamComplete } from './death-cam.ts';
import { resetArmor, cancelArmorUse } from './armor.ts';
import {
  applyWeaponInventory,
  beginBuyWindow,
  endBuyWindow,
  getBuySeconds,
  resetWeaponLoadout,
} from './weapon-actions.ts';
import { RESPAWN_BUY_WINDOW_MS } from '../weapons/inventory.ts';
import type { GrenadeKind } from '../weapons/grenades.ts';
import {
  cancelGrenadeThrow,
  refillGrenades,
  resetGrenades,
  spawnRemoteGrenade,
} from './grenades.ts';
import { clearDroppedWeapons, getNearbyWeaponDrop, syncDroppedWeapons } from './weapon-drops.ts';
import {
  STATE_HZ,
  RESPAWN_SECONDS,
  TEAM_SPAWNS,
  type PoseState,
  type Session,
  type TeamId,
  type WeaponAction,
} from '../net/protocol.ts';
import {
  syncRoster,
  pushPoses,
  updateAvatars,
  clearAvatars,
  setAvatarDead,
  teleportAvatar,
  avatarShot,
  avatarDamaged,
  getAvatarPosition,
  getAvatarWeapon,
  getAvatarTeam,
  setTeammateTagsVisible,
} from '../net/remote-players.ts';
import { acceptPing, clearPings } from './pings.ts';
import type { PingTarget } from '../net/protocol.ts';
import { resetViewModeForSolo, setMatchCameraMode } from './view-mode.ts';

const EYE = 1.6;
const SEND_INTERVAL = 1 / STATE_HZ;
const MOVE_EPS = 0.5; // m/s of horizontal travel that counts as "moving"
const WEAPON_REQUEST_TIMEOUT = 1500;

let session: Session | null = null;
let unsubs: (() => void)[] = [];
let myTeam: TeamId = 0;
let dead = false;
let deathAt = 0;
let sendAcc = 0;
let moveSeen = false;
let sprintSeen = false;
let lastX = 0;
let lastZ = 0;
let overlay: HTMLElement | null = null;
let weaponRevision = 0;
let weaponRequestAt = -Infinity;
let lastAutoTargetId: number | null = null;
const lastHitHeadshots = new Map<string, boolean>();
const aimDirection = new THREE.Vector3();

// ---------------------------------------------------------------- queries used by other systems

export function isLocalDead(): boolean {
  return game.mode === 'mp' && dead;
}

export function getMyTeam(): TeamId {
  return myTeam;
}

export function sendMultiplayerPing(target: PingTarget): void {
  if (session && !dead && !game.gameOver) session.sendPing(target);
}

export function getMultiplayerOpponents(): { name: string; weapon: WeaponKey | null }[] {
  return (
    session?.lobby.players
      .filter((entry) => entry.alive && entry.team !== myTeam)
      .map(({ id, name }) => ({ name, weapon: getAvatarWeapon(id) })) ?? []
  );
}

export function mpInteractWithDroppedWeapon(targetId: number | null): void {
  requestWeaponAction({ targetId, automatic: false });
}

export function mpBuyOpeningWeapon(weapon: FirearmKey): boolean {
  return (
    getBuySeconds() > 0 &&
    canKitBuyWeapon(game.kit, weapon) &&
    requestWeaponAction({ purchase: weapon })
  );
}

export function isMultiplayerWeaponActionPending(): boolean {
  return session !== null && !dead && performance.now() - weaponRequestAt < WEAPON_REQUEST_TIMEOUT;
}

function requestWeaponAction(action: WeaponAction): boolean {
  const s = session;
  const now = performance.now();
  const buying = 'purchase' in action;
  if (!s || dead || game.gameOver || (!buying && !input.pointerLocked)) return false;
  if (isMultiplayerWeaponActionPending()) return false;
  const equipped = getEquippedWeapon();
  if (!buying && action.targetId === null && (!equipped || equipped === 'knife')) return false;
  weaponRequestAt = now;
  sendLocalPose(s, !buying && action.targetId !== null && !action.automatic);
  s.sendWeaponAction(weaponRevision, action);
  return true;
}

// ---------------------------------------------------------------- shooting hooks (systems/shooting.ts)

export function mpReportShot(
  weapon: string,
  origin: THREE.Vector3,
  dir: THREE.Vector3,
  hand?: FiringHand,
): void {
  if (!session) return;
  sendLocalPose(session);
  session.sendShot({
    weapon,
    ...(hand ? { hand } : {}),
    ox: origin.x,
    oy: origin.y,
    oz: origin.z,
    dx: dir.x,
    dy: dir.y,
    dz: dir.z,
  });
}

export function mpThrowGrenade(kind: GrenadeKind, origin: THREE.Vector3, v: THREE.Vector3): void {
  if (!session) return;
  sendLocalPose(session);
  session.sendGrenade({
    kind,
    ox: origin.x,
    oy: origin.y,
    oz: origin.z,
    vx: v.x,
    vy: v.y,
    vz: v.z,
  });
}

// Living players of the other team, for HE blast damage (feet positions).
export function getMultiplayerEnemyTargets(): { id: string; pos: THREE.Vector3 }[] {
  const out: { id: string; pos: THREE.Vector3 }[] = [];
  for (const p of session?.lobby.players ?? []) {
    if (!p.alive || p.team === myTeam || p.id === session?.myId) continue;
    const pos = getAvatarPosition(p.id);
    if (pos) out.push({ id: p.id, pos });
  }
  return out;
}

// An HE blast reached avatar `playerId`; the host validates and applies it.
export function mpRegisterGrenadeHit(playerId: string, damage: number): void {
  if (!session || getAvatarTeam(playerId) === myTeam) return;
  session.sendGrenadeHit(playerId, damage);
  showHitMarker(false);
  sounds.hit();
}

// A bullet struck avatar `playerId`. Teammates take nothing (no marker, no message): the host is
// authoritative, so we only report the damage and wait for the 'damage' event.
export function mpRegisterHit(playerId: string, damage: number, headshot = false): void {
  if (!session) return;
  const team = getAvatarTeam(playerId);
  if (team === undefined || team === myTeam) return;
  lastHitHeadshots.set(playerId, headshot);
  if (headshot) session.sendHit(playerId, damage, true);
  else session.sendHit(playerId, damage);
  if (headshot) showHitMarker(false, true);
  else showHitMarker(false);
  sounds.hit();
}

// ---------------------------------------------------------------- death overlay

function getOverlay(): HTMLElement {
  if (overlay) return overlay;
  const el = document.createElement('div');
  el.id = 'deathOverlay';
  el.style.cssText =
    'position:fixed;inset:0;display:none;align-items:center;justify-content:center;' +
    'background:rgba(120,0,0,0.35);color:#fff;font:bold 42px sans-serif;letter-spacing:4px;' +
    'text-shadow:0 2px 8px #000;pointer-events:none;z-index:20;';
  document.body.appendChild(el);
  overlay = el;
  return el;
}

function showDeathOverlay(): void {
  const el = getOverlay();
  const left = Math.max(0, Math.ceil(RESPAWN_SECONDS - (performance.now() / 1000 - deathAt)));
  el.textContent = 'RESPAWN IN ' + left;
  el.style.display = 'flex';
}

function hideDeathOverlay(): void {
  if (overlay) overlay.style.display = 'none';
}

// ---------------------------------------------------------------- local player helpers

function spotIsClear(x: number, y: number, z: number): boolean {
  return !collidesWithWall(x, z, 0.6, y);
}

// Picks a free feet position for a team spawn. The protocol spawns are at y = 0, but some lie on
// the raised platform, where ground-level collision rejects them: retry them on top of it.
function pickSpawn(team: TeamId, index: number): { x: number; y: number; z: number; yaw: number } {
  const custom = getActiveMap().teamSpawns?.[team];
  const spots = custom
    ? custom.map((s) => ({ x: s.x, y: 0, z: s.z, yaw: s.yaw }))
    : TEAM_SPAWNS[team];
  for (let i = 0; i < spots.length; i++) {
    const s = spots[(index + i) % spots.length]!;
    if (spotIsClear(s.x, s.y, s.z)) return { ...s };
    const top = getGroundHeight(s.x, s.z, 0);
    if (top > 0 && spotIsClear(s.x, top, s.z)) return { x: s.x, y: top, z: s.z, yaw: s.yaw };
  }
  // every protocol spawn is blocked: scan outward from the first one
  const base = spots[0]!;
  const limit = getMapHalf() - 2;
  for (let r = 1; r < 14; r++) {
    for (let a = 0; a < 12; a++) {
      const x = base.x + Math.cos((a / 12) * Math.PI * 2) * r;
      const z = base.z + Math.sin((a / 12) * Math.PI * 2) * r;
      if (Math.abs(x) < limit && Math.abs(z) < limit && spotIsClear(x, 0, z)) {
        return { x, y: 0, z, yaw: base.yaw };
      }
    }
  }
  return { ...base };
}

function placePlayer(x: number, y: number, z: number, yaw: number): void {
  hideSlideLegs();
  player.pos.set(x, y + EYE, z);
  player.stance = 'standing';
  player.stanceHeight = EYE;
  player.sliding = false;
  player.slideTimer = 0;
  player.slideCooldown = 0;
  player.slideDirection.set(0, 0, -1);
  player.velY = 0;
  player.onGround = true;
  player.yaw = yaw;
  player.pitch = 0;
  camera.position.copy(player.pos);
  camera.rotation.set(0, yaw, 0, 'YXZ');
  lastX = x;
  lastZ = z;
}

function sendLocalPose(s: Session, alignToCrosshair = false): void {
  const equipped = getEquippedWeapon();
  const ammoFor = (weapon: WeaponKey | null): number =>
    weapon === null ? 0 : weapon === equipped ? game.weapon.ammo : game.magAmmo[weapon];
  if (alignToCrosshair) camera.getWorldDirection(aimDirection);
  s.sendPose(
    {
      x: player.pos.x,
      y: player.pos.y - player.stanceHeight,
      eyeHeight: player.stanceHeight,
      z: player.pos.z,
      yaw: alignToCrosshair ? Math.atan2(-aimDirection.x, -aimDirection.z) : player.yaw,
      pitch: alignToCrosshair
        ? Math.asin(THREE.MathUtils.clamp(aimDirection.y, -1, 1))
        : player.pitch,
      moving: moveSeen,
      sprinting: sprintSeen && !player.sliding,
      crouched: player.stance === 'crouching',
      prone: player.stance === 'prone',
      sliding: player.sliding,
      weapon: equipped ?? 'unarmed',
    },
    {
      revision: weaponRevision,
      kit: game.kit,
      ammo: [ammoFor(game.weaponSlots[0]), ammoFor(game.weaponSlots[1])],
    },
  );
}

function setDead(killerId?: string): void {
  hideSlideLegs();
  dead = true;
  deathAt = performance.now() / 1000;
  player.hp = 0;
  endBuyWindow();
  cancelGrenadeThrow();
  input.mouseDown = false;
  input.secondaryDown = false;
  input.adsHeld = false;
  cancelArmorUse();
  // Detach at the death spot, then let the death camera find the killer. The respawn
  // countdown only appears once that reveal is over.
  const killer = killerId ? session?.lobby.players.find((p) => p.id === killerId) : undefined;
  startDeathCam(killer ? getAvatarPosition(killer.id) : undefined, killer?.name);
}

function flashDamage(): void {
  dmgFlashEl.style.opacity = '1';
  setTimeout(() => (dmgFlashEl.style.opacity = '0'), 120);
}

// ---------------------------------------------------------------- event handlers

function myIndexInTeam(s: Session, team: TeamId): number {
  const mates = s.lobby.players.filter((p) => p.team === team);
  return Math.max(
    0,
    mates.findIndex((p) => p.id === s.myId),
  );
}

function syncAvatars(s: Session): void {
  syncRoster(s.lobby.players, s.myId);
  setTeammateTagsVisible(myTeam);
}

function emit(name: string, detail: unknown): void {
  window.dispatchEvent(new CustomEvent(name, { detail }));
}

function freezeWorld(): void {
  hideSlideLegs();
  game.gameOver = true; // update.ts stops the local simulation; suppresses the pause menu
  input.mouseDown = false;
  input.secondaryDown = false;
  input.adsHeld = false;
  cancelArmorUse();
  document.exitPointerLock();
}

function bind(s: Session): void {
  unsubs.push(
    s.on('lobby', () => syncAvatars(s)),
    s.on('poses', (poses) => {
      // unknown ids (late joiner) get an avatar from the roster before the pose is buffered
      syncAvatars(s);
      const others: Record<string, PoseState> = {};
      for (const id of Object.keys(poses)) {
        if (id !== s.myId && poses[id]) others[id] = poses[id];
      }
      pushPoses(others);
    }),
    s.on('weaponDrops', syncDroppedWeapons),
    s.on('weaponAction', (m) => {
      if (dead || m.revision < weaponRevision) return;
      weaponRequestAt = -Infinity;
      weaponRevision = m.revision;
      if (m.change)
        applyWeaponInventory(m.change.slots, m.change.equipped, m.change.pickedUp ?? undefined);
    }),
    s.on('grenade', (m) => {
      if (m.id !== s.myId) spawnRemoteGrenade(m);
    }),
    s.on('shot', (m) => {
      if (m.id !== s.myId) avatarShot(m.id, m.weapon, m.hand);
    }),
    s.on('damage', (m) => {
      if (m.target === s.myId) {
        player.hp = m.hp;
        flashDamage();
        const from = getAvatarPosition(m.attacker);
        if (from) showDamageDirection(from);
        sounds.damage();
        updateHUD();
      } else {
        avatarDamaged(m.target);
      }
    }),
    s.on('kill', (m) => {
      game.mpScores = [m.scores[0], m.scores[1]];
      emit('mp:kill', m);
      const headshot = lastHitHeadshots.get(m.victim) === true;
      lastHitHeadshots.delete(m.victim);
      if (m.victim === s.myId) {
        setDead(m.killer);
      } else {
        setAvatarDead(m.victim, true);
      }
      if (m.killer === s.myId && m.victim !== s.myId) {
        sounds.kill();
        game.score++;
        if (headshot) showHitMarker(true, true);
        else showHitMarker(true);
      }
      updateHUD();
    }),
    s.on('ping', (m) => {
      acceptPing(m.target);
      emit('mp:ping', m);
    }),
    s.on('respawn', (m) => {
      if (m.id === s.myId) {
        dead = false;
        hideDeathOverlay();
        resetDeathCam();
        placePlayer(m.x, m.y, m.z, m.yaw);
        player.hp = player.maxHp;
        weaponRevision = m.weaponRevision;
        weaponRequestAt = -Infinity;
        lastAutoTargetId = null;
        resetWeaponLoadout(m.loadout);
        // The host opens the same window for this life (net/host.ts respawn).
        beginBuyWindow(RESPAWN_BUY_WINDOW_MS);
        refillGrenades();
        sendLocalPose(s);
        updateHUD();
        if (!input.pointerLocked) showMenu();
      } else {
        teleportAvatar(m.id, m.x, m.y, m.z, m.yaw, m.loadout?.[1]);
      }
    }),
    s.on('end', (m) => {
      game.mpScores = [m.scores[0], m.scores[1]];
      freezeWorld();
      updateHUD();
      emit('mp:end', m);
    }),
    s.on('closed', (reason) => {
      freezeWorld();
      emit('mp:closed', reason);
    }),
  );
}

// ---------------------------------------------------------------- public API

// Call when the session fires 'start' (can also be called again for a rematch).
export function startMultiplayerMatch(s: Session): void {
  stopMultiplayerMatch();
  session = s;
  game.mode = 'mp';
  game.started = true;
  game.gameOver = false;
  beginBuyWindow();

  // Build the arena the host picked before spawns are resolved.
  applyMap(s.lobby.config.map);
  setMatchCameraMode(s.lobby.config.camera);

  // solo enemies out
  for (const e of enemies) scene.remove(e);
  enemies.length = 0;
  clearCorpses();

  // reset the local player
  game.armor = 2;
  game.score = 0; // my kills
  game.mpScores = [0, 0];
  resetWeaponLoadout();
  clearImpacts();
  resetArmor();
  resetGrenades();
  player.hp = player.maxHp;
  dead = false;
  hideDeathOverlay();
  resetDeathCam();
  sendAcc = 0;
  moveSeen = false;
  sprintSeen = false;
  weaponRevision = 0;
  weaponRequestAt = -Infinity;
  lastAutoTargetId = null;
  lastHitHeadshots.clear();

  const me = s.lobby.players.find((p) => p.id === s.myId);
  myTeam = me ? me.team : 0;
  const spot = pickSpawn(myTeam, myIndexInTeam(s, myTeam));
  placePlayer(spot.x, spot.y, spot.z, spot.yaw);

  syncAvatars(s);
  bind(s);
  updateHUD();

  // The remote 'start' is not a user gesture, so the lock may be refused: fall back to the
  // pause menu (RESUME re-locks).
  try {
    void Promise.resolve(document.body.requestPointerLock()).catch(() => undefined);
  } catch {
    /* ignored: menu fallback below */
  }
  setTimeout(() => {
    if (game.mode === 'mp' && session === s && !game.gameOver && !input.pointerLocked) showMenu();
  }, 400);
}

// Detach from the session and tear down the match world. Mode stays 'mp' (frozen) until
// leaveMultiplayer(); calling this twice is harmless.
export function stopMultiplayerMatch(): void {
  for (const off of unsubs) off();
  unsubs = [];
  clearAvatars();
  clearPings();
  clearDroppedWeapons();
  resetGrenades();
  hideDeathOverlay();
  resetDeathCam();
  dead = false;
  lastHitHeadshots.clear();
  if (game.mode === 'mp' && session) freezeWorld();
  session = null;
}

// Leave the match: back to the solo start menu.
export function leaveMultiplayer(): void {
  const s = session;
  stopMultiplayerMatch();
  try {
    s?.leave();
  } catch {
    /* already closed */
  }
  game.mode = 'solo';
  game.started = false;
  game.gameOver = false;
  game.score = 0;
  game.mpScores = [0, 0];
  player.hp = player.maxHp;
  resetViewModeForSolo();
  camera.rotation.z = 0;
  dmgFlashEl.style.opacity = '0';
  clearDamageDirections();
  document.exitPointerLock();
  updateHUD();
  showMenu();
}

// Per frame while game.mode === 'mp' (runs even when the mouse is released).
export function updateMultiplayer(dt: number, localSprinting: boolean): void {
  const s = session;
  if (!s) return;

  updateAvatars(dt);

  // infer motion from travelled distance so ESC / dead states need no special casing
  if (dt > 0) {
    const speed = Math.hypot(player.pos.x - lastX, player.pos.z - lastZ) / dt;
    if (speed > MOVE_EPS) moveSeen = true;
    if (localSprinting && speed > MOVE_EPS) sprintSeen = true;
  }
  lastX = player.pos.x;
  lastZ = player.pos.z;

  if (dead) {
    updateDeathCam(dt);
    if (isDeathCamComplete()) showDeathOverlay();
  } else if (input.pointerLocked) {
    const nearby = getNearbyWeaponDrop();
    if (!nearby) lastAutoTargetId = null;
    else if (nearby.id !== lastAutoTargetId) {
      if (requestWeaponAction({ targetId: nearby.id, automatic: true }))
        lastAutoTargetId = nearby.id;
    }
  }

  sendAcc += dt;
  if (sendAcc >= SEND_INTERVAL) {
    sendAcc %= SEND_INTERVAL;
    if (!dead) sendLocalPose(s);
    moveSeen = false;
    sprintSeen = false;
  }
}
