import { requestGameControl, exitGameControl } from './touch-session.ts';
import {
  startExecutionPresentation,
  cancelExecutionPresentation,
  getLocalExecutionActor,
  cancelExecutionActor,
  isExecutionPresentationActive,
} from './execution-coordinator.ts';
import { executionPositionValid } from './execution-geometry.ts';
import * as THREE from 'three';
import { scene, camera } from '../core/scene.ts';
import { player } from '../entities/player.ts';
import { clearCorpses } from './corpses.ts';
import { enemies } from '../entities/enemies.ts';
import { clearImpacts } from '../entities/impacts.ts';
import { applyStoredLoadout, game, getEquippedWeapon, storedLoadout } from '../state.ts';
import { onStoreChange } from '../storage/store.ts';
import { loadoutWeapons } from '../weapons/loadout.ts';
import {
  isLoadoutPickerOpen,
  startLoadoutWindow,
  stopLoadoutWindow,
  tickLoadoutWindow,
} from './loadout-window.ts';
import type { FiringHand, WeaponKey } from '../weapons/types.ts';
import { sounds } from '../audio/sounds.ts';
import { hideSlideLegs } from '../models/slide-legs.ts';
import {
  updateHUD,
  dmgFlashEl,
  showDamageDirection,
  clearDamageDirections,
  showHitMarker,
  showMenu,
  showArmorBreak,
} from '../ui/hud.ts';
import { collidesWithWall, getGroundHeight } from '../world/collision.ts';
import { applyMap, getActiveMap, getMapHalf } from '../world/map.ts';
import { input } from './input.ts';
import { startDeathCam, updateDeathCam, resetDeathCam, isDeathCamComplete } from './death-cam.ts';
import { resetArmor, cancelArmorUse, setPlateAppliedHandler } from './armor.ts';
import { applyWeaponInventory, resetWeaponLoadout } from './weapon-actions.ts';
import { clearDroppedWeapons, syncDroppedWeapons } from './weapon-drops.ts';
import { clearGrenadeDrops, setGrenadePickupSender, syncGrenadeDrops } from './grenade-drops.ts';
import {
  STATE_HZ,
  DEFAULT_GAME_MODE,
  RESPAWN_SECONDS,
  START_PLATES,
  TEAM_SPAWNS,
  type GameMode,
  type HostMsg,
  type PoseState,
  type RoundState,
  type Session,
  type TeamId,
  type WeaponAction,
  isGameMode,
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
  getAvatarPose,
  getAvatarWeapon,
  getAvatarTeam,
  setTeammateTagsVisible,
  setFfaMode,
} from '../net/remote-players.ts';
import { acceptPing, clearPings } from './pings.ts';
import type { PingTarget } from '../net/protocol.ts';
import { resetViewModeForSolo, setMatchCameraMode } from './view-mode.ts';
import { resetMovementState } from './movement-physics.ts';
import { traversalProgress } from './traversal.ts';
import { resetThirdPersonCamera } from './third-person-camera.ts';
// Knock-down / revive (bomb mode): local downed state, revive hold-F, "+" markers.
import { bindDowned, isLocalDowned, updateDowned } from './downed.ts';
import { getActiveHoldAction } from './hold-action.ts';
import type { HoldActionKind } from '../net/protocol.ts';
// Game modes (ffa / bomb): vitals, round HUD, bomb sites + plant/defuse, spectating.
import { noteLocalDamage, resetLocalVitals, setLocalVitals } from './player-vitals.ts';
import { getRoundHud } from '../ui/round-hud.ts';
import { getBombSites } from '../maps/bomb-sites.ts';
import {
  bindBombHold,
  clearBomb,
  expireStaleBombAction,
  showBombSites,
  syncBombHoldAction,
  syncBombRound,
  updateBombVisuals,
} from './bomb.ts';
import {
  isSpectating,
  startSpectating,
  stopSpectating,
  updateSpectate,
  notifySpectateShot,
} from './spectate.ts';
import { VoiceChat } from '../net/voice.ts';
import { showToast } from '../ui/toast.ts';
import {
  cancelGrenadeThrow,
  refillGrenades,
  resetGrenades,
  spawnRemoteGrenade,
  getGrenadeView,
} from './grenades.ts';
import type { GrenadeKind } from '../weapons/grenades.ts';
import { getAds } from './ads.ts';
import { gunGroup, getWeaponHandScale } from '../models/weapons/viewmodel.ts';
import { getViewmodelKnifeSwing } from './weapon-update.ts';
import { getWeaponDefinition } from '../weapons/equipped.ts';

const EYE = 1.6;
const SEND_INTERVAL = 1 / STATE_HZ;
const MOVE_EPS = 0.5; // m/s of horizontal travel that counts as "moving"
const WEAPON_REQUEST_TIMEOUT = 1500;

let session: Session | null = null;
let pendingMatchEnd: Extract<HostMsg, { t: 'end' }> | null = null;
let pendingExecutionDeath: { killerId?: string } | null = null;
let voice: VoiceChat | null = null;
export function startRoomVoice(s: Session): void {
  stopRoomVoice();
  voice = new VoiceChat(s, showToast);
}
export function stopRoomVoice(): void {
  voice?.dispose();
  voice = null;
}
export function getVoiceChat(): VoiceChat | null {
  return voice;
}
export function cycleVoiceChat(): void {
  void voice?.cycle();
}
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
let matchMode: GameMode | null = null;
let round: RoundState | null = null;
let roundAt = 0; // performance.now() when `round` arrived
const lastHitHeadshots = new Map<string, boolean>();
const aimDirection = new THREE.Vector3();

// ---------------------------------------------------------------- queries used by other systems

export function isLocalDead(): boolean {
  return game.mode === 'mp' && dead;
}

export function getMyTeam(): TeamId {
  return myTeam;
}

/** Mode of the running match (null outside multiplayer). */
export function getMpGameMode(): GameMode | null {
  return session ? matchMode : null;
}

/** Latest bomb round snapshot (null outside bomb mode). */
export function getMpRound(): RoundState | null {
  return session && matchMode === 'bomb' ? round : null;
}

/** Remaining time of the current bomb phase, counted down locally. */
export function getMpRoundRemainingMs(now: number = performance.now()): number {
  return round ? Math.max(0, round.remainingMs - Math.max(0, now - roundAt)) : 0;
}

/** Bomb mode pre-round countdown: local movement and shooting are frozen. */
export function isRoundFrozen(): boolean {
  return game.mode === 'mp' && getMpRound()?.phase === 'pre';
}

/** Players of `team` are friendly to me (never in free for all). */
export function isFriendlyTeam(team: TeamId): boolean {
  return matchMode !== 'ffa' && team === myTeam;
}

/** Remote player `id` is a teammate (false in free for all and for unknown ids). */
export function isFriendly(id: string): boolean {
  const team = getAvatarTeam(id) ?? session?.lobby.players.find((p) => p.id === id)?.team;
  return team !== undefined && isFriendlyTeam(team);
}

export function sendMultiplayerPing(target: PingTarget): void {
  if (session && !dead && !game.gameOver) session.sendPing(target);
}

export function mpExecute(kind: import('../net/protocol.ts').ExecutionKind): void {
  if (!session || dead || isRoundFrozen() || !session.sendExecution) return;
  const from = {
    x: player.pos.x,
    y: player.pos.y - player.stanceHeight,
    z: player.pos.z,
    yaw: player.yaw,
  };
  const target = session.lobby.players
    .filter((p) => p.id !== session?.myId && p.alive && !p.downed && !isFriendlyTeam(p.team))
    .map((p) => ({ id: p.id, pose: getAvatarPose(p.id) }))
    .filter((p) => p.pose && executionPositionValid(from, p.pose))
    .sort(
      (a, b) =>
        Math.hypot(from.x - a.pose!.x, from.z - a.pose!.z) -
        Math.hypot(from.x - b.pose!.x, from.z - b.pose!.z),
    )[0];
  if (!target) return;
  sendLocalPose(session);
  session.sendExecution(target.id, kind);
}

export function getMultiplayerEnemyTargets(): { id: string; pos: THREE.Vector3 }[] {
  if (!session) return [];
  return session.lobby.players.flatMap((p) => {
    if (!p.alive || p.id === session?.myId) return [];
    const pos = getAvatarPosition(p.id);
    return pos ? [{ id: p.id, pos }] : [];
  });
}
export function mpThrowGrenade(
  kind: GrenadeKind,
  origin: THREE.Vector3,
  velocity: THREE.Vector3,
): void {
  if (!session || dead || isRoundFrozen()) return;
  sendLocalPose(session);
  session.sendGrenade({
    kind,
    ox: origin.x,
    oy: origin.y,
    oz: origin.z,
    vx: velocity.x,
    vy: velocity.y,
    vz: velocity.z,
  });
}
export function mpRegisterGrenadeHit(id: string, damage: number): void {
  if (session) session.sendGrenadeHit(id, damage);
}
export function mpRegisterGrenadeSelfHit(damage: number): void {
  if (session) session.sendGrenadeHit(session.myId, damage);
}

export function getMultiplayerOpponents(): {
  name: string;
  weapon: WeaponKey | null;
}[] {
  return (
    session?.lobby.players
      .filter(
        (entry) =>
          entry.alive && !entry.bot && entry.id !== session?.myId && !isFriendlyTeam(entry.team),
      )
      .map(({ id, name }) => ({ name, weapon: getAvatarWeapon(id) })) ?? []
  );
}

export function mpInteractWithDroppedWeapon(targetId: number | null): void {
  requestWeaponAction({ targetId, automatic: false });
}

export function isMultiplayerWeaponActionPending(): boolean {
  return session !== null && !dead && performance.now() - weaponRequestAt < WEAPON_REQUEST_TIMEOUT;
}

function requestWeaponAction(action: WeaponAction): boolean {
  const s = session;
  const now = performance.now();
  if (!s || dead || game.gameOver || !input.pointerLocked) return false;
  if (isMultiplayerWeaponActionPending()) return false;
  const equipped = getEquippedWeapon();
  if (action.targetId === null && (!equipped || equipped === 'knife')) return false;
  weaponRequestAt = now;
  sendLocalPose(s, action.targetId !== null && !action.automatic);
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

// A bullet struck avatar `playerId`. Teammates take nothing (no marker, no message): the host is
// authoritative, so we only report the damage and wait for the 'damage' event. In free for all
// everyone is an opponent; during the bomb pre-round countdown nobody can be hurt.
export function mpRegisterHit(playerId: string, damage: number, headshot = false): void {
  if (!session || isRoundFrozen()) return;
  const team = getAvatarTeam(playerId);
  if (team === undefined || isFriendlyTeam(team)) return;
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
  if (matchMode === 'bomb') {
    // no respawn: a slim banner near the top while spectating teammates
    el.textContent = 'ELIMINATED — spectating';
    el.style.alignItems = 'flex-start';
    el.style.paddingTop = '17vh';
    el.style.background = 'transparent';
    el.style.fontSize = '26px';
  } else {
    const left = Math.max(0, Math.ceil(RESPAWN_SECONDS - (performance.now() / 1000 - deathAt)));
    el.textContent = 'RESPAWN IN ' + left;
    el.style.alignItems = 'center';
    el.style.paddingTop = '0';
    el.style.background = 'rgba(120,0,0,0.35)';
    el.style.fontSize = '42px';
  }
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
  player.velX = 0;
  player.velZ = 0;
  player.velY = 0;
  resetMovementState();
  player.traversal = null;
  resetThirdPersonCamera();
  player.onGround = true;
  player.yaw = yaw;
  player.pitch = 0;
  camera.position.copy(player.pos);
  camera.rotation.set(0, yaw, 0, 'YXZ');
  lastX = x;
  lastZ = z;
}

// PoseState.action only while a hold action (revive / plant / defuse) runs.
function withHoldAction(kind: HoldActionKind | undefined): { action?: HoldActionKind } {
  return kind ? { action: kind } : {};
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
      view: {
        position: [gunGroup.position.x, gunGroup.position.y, gunGroup.position.z],
        rotation: [gunGroup.rotation.x, gunGroup.rotation.y, gunGroup.rotation.z],
        cameraOffset: [
          camera.position.x - player.pos.x,
          camera.position.y - player.pos.y,
          camera.position.z - player.pos.z,
        ],
        cameraRotation: [camera.rotation.x, camera.rotation.y, camera.rotation.z],
        fov: camera.fov,
        visible: gunGroup.visible,
        ads: getAds(),
        reload: game.weapon.reloading
          ? 1 - game.weapon.reloadTimer / getWeaponDefinition(game.currentWeaponKey).reloadTime
          : 0,
        bolt: game.weapon.boltCycleTimer > 0 ? 1 - game.weapon.boltCycleTimer / 0.7 : 0,
        reloadBolt: game.weapon.reloadBolt,
        knifeSwing: getViewmodelKnifeSwing(),
        hand: getWeaponHandScale(),
        ...(getGrenadeView() ? { grenade: getGrenadeView() } : {}),
        ...(player.traversal
          ? {
              grip: {
                obstacleTopY: player.traversal.obstacleTopY,
                gripX: player.traversal.gripX,
                gripZ: player.traversal.gripZ,
                dirX: player.traversal.dirX,
                dirZ: player.traversal.dirZ,
              },
            }
          : {}),
      },
      ...(player.traversal
        ? { traversal: { kind: player.traversal.kind, t: traversalProgress(player.traversal) } }
        : {}),
      // downed/action are host-authoritative; echoed for animation (systems/downed.ts)
      downed: isLocalDowned(),
      ...withHoldAction(getActiveHoldAction()?.kind),
    },
    {
      revision: weaponRevision,
      loadout: game.loadout,
      ammo: [ammoFor(game.weaponSlots[0]), ammoFor(game.weaponSlots[1])],
    },
  );
}

function setDead(killerId?: string): void {
  cancelGrenadeThrow();
  stopLoadoutWindow(false);
  hideSlideLegs();
  dead = true;
  deathAt = performance.now() / 1000;
  player.hp = 0;
  input.mouseDown = false;
  input.secondaryDown = false;
  input.adsHeld = false;
  cancelArmorUse();
  if (getLocalExecutionActor()?.role === 'victim') {
    pendingExecutionDeath = { killerId };
  } else {
    beginDeathCamera(killerId);
  }
}

function beginDeathCamera(killerId?: string): void {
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
  cancelGrenadeThrow();
  hideSlideLegs();
  game.gameOver = true; // update.ts stops the local simulation; suppresses the pause menu
  input.mouseDown = false;
  input.secondaryDown = false;
  input.adsHeld = false;
  cancelArmorUse();
  exitGameControl();
}

// Bomb mode: a new round snapshot from the host ('round' message or lobby.round).
function applyRound(s: Session, next: RoundState, now: number = performance.now()): void {
  const prev = round;
  round = next;
  roundAt = now;
  getRoundHud()?.setRound(next, now);
  syncBombRound(next, prev, now);
  syncBombHoldAction(next, s.myId, now);
  const newRound = next.phase === 'pre' && (prev === null || prev.round !== next.round);
  if (newRound && prev !== null) {
    // fresh round: the host respawns everyone right after this message
    clearPings();
    clearImpacts();
    clearDamageDirections();
  }
  if (next.phase === 'pre') leaveSpectate();
  if (prev?.phase !== next.phase || prev.round !== next.round)
    emit('mp:round', { round: next, prevPhase: prev?.phase ?? null });
}

function leaveSpectate(): void {
  if (!isSpectating()) return;
  stopSpectating();
  getRoundHud()?.setSpectating(null);
}

function beginSpectate(s: Session): void {
  startSpectating({
    myId: s.myId,
    getMyTeam,
    getPlayers: () => s.lobby.players,
    onTargetChange: (name) => getRoundHud()?.setSpectating(name),
  });
}

function bind(s: Session): void {
  setGrenadePickupSender((id, automatic) => {
    sendLocalPose(s);
    s.sendGrenadePickup?.(id, automatic);
  });
  unsubs.push(
    // Loadout edits during a match (menu while dead / paused) apply on the next respawn:
    // tell the host now, swap the local weapons only when the respawn arrives.
    onStoreChange((section) => {
      if (section === 'loadout') s.setLoadout(storedLoadout());
    }),
    // downed/revive wiring (systems/downed.ts); its unsubscribe resets the downed state
    bindDowned(s, getMyTeam, () => s.lobby.config.mode === 'bomb'),
    s.on('lobby', () => syncAvatars(s)),
    s.on('execution', (event) => {
      syncAvatars(s);
      startExecutionPresentation(event, s.myId);
    }),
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
    s.on('grenadeDrops', syncGrenadeDrops),
    s.on('grenadeInventory', (m) => {
      game.grenades = { explosive: m.explosive, flash: 0, smoke: 0, [m.kind]: m.secondary };
      game.loadout = { ...game.loadout, grenade: m.kind };
      updateHUD();
    }),
    s.on('weaponAction', (m) => {
      if (dead || m.revision < weaponRevision) return;
      weaponRequestAt = -Infinity;
      weaponRevision = m.revision;
      if (m.change)
        applyWeaponInventory(m.change.slots, m.change.equipped, m.change.pickedUp ?? undefined);
    }),
    s.on('loadoutChange', (m) => {
      if (dead || m.revision <= weaponRevision) return;
      weaponRevision = m.revision;
      weaponRequestAt = -Infinity;
      game.loadout = m.loadout;
      game.kit = m.loadout.kit;
      const secondaryCount = game.grenades.flash + game.grenades.smoke;
      game.grenades.flash = m.loadout.grenade !== 'smoke' ? secondaryCount : 0;
      game.grenades.smoke = m.loadout.grenade === 'smoke' ? secondaryCount : 0;
      resetWeaponLoadout(loadoutWeapons(m.loadout));
      sendLocalPose(s);
      updateHUD();
    }),
    s.on('downed', (m) => {
      if (m.victim === s.myId) stopLoadoutWindow(true);
    }),
    s.on('shot', (m) => {
      if (m.id !== s.myId) {
        avatarShot(m.id, m.weapon, m.hand);
        notifySpectateShot(m.id, m.hand);
      }
    }),
    s.on('grenade', (m) => spawnRemoteGrenade(m)),
    s.on('damage', (m) => {
      if (m.target === s.myId) {
        // While downed `hp` is the bleed-out pool: systems/downed.ts owns that state.
        if (!m.downed) setLocalVitals(m.hp, m.armor ?? player.armor);
        noteLocalDamage();
        flashDamage();
        const from = getAvatarPosition(m.attacker);
        if (from) showDamageDirection(from);
        sounds.damage();
        updateHUD();
      } else {
        avatarDamaged(m.target);
        if (m.attacker === s.myId && m.armorBroke) showArmorBreak();
      }
    }),
    s.on('vitals', (m) => {
      setLocalVitals(m.hp, m.armor);
      game.armor = m.plates;
      updateHUD();
    }),
    s.on('round', (m) => applyRound(s, m.round)),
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
      cancelExecutionActor(m.id);
      if (m.id === s.myId) {
        pendingExecutionDeath = null;
        dead = false;
        leaveSpectate();
        hideDeathOverlay();
        resetDeathCam();
        placePlayer(m.x, m.y, m.z, m.yaw);
        resetLocalVitals();
        game.armor = START_PLATES;
        weaponRevision = m.weaponRevision;
        weaponRequestAt = -Infinity;
        // Loadout edits made while dead apply now; the host's slots win if it sent them.
        applyStoredLoadout();
        refillGrenades();
        resetWeaponLoadout(m.loadout);
        startLoadoutWindow(m.loadoutWindowMs ?? 0);
        sendLocalPose(s);
        updateHUD();
        if (!input.pointerLocked) showMenu();
      } else {
        teleportAvatar(m.id, m.x, m.y, m.z, m.yaw, m.loadout?.[1]);
      }
    }),
    s.on('end', (m) => {
      stopLoadoutWindow(false);
      game.mpScores = [m.scores[0], m.scores[1]];
      leaveSpectate();
      freezeWorld();
      updateHUD();
      if (isExecutionPresentationActive()) pendingMatchEnd = m;
      else emit('mp:end', m);
    }),
    s.on('closed', (reason) => {
      pendingMatchEnd = null;
      cancelExecutionPresentation();
      stopLoadoutWindow(false);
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

  // Build the arena the host picked before spawns are resolved.
  applyMap(s.lobby.config.map);
  setMatchCameraMode(s.lobby.config.camera);

  // solo enemies out
  for (const e of enemies) scene.remove(e);
  enemies.length = 0;
  clearCorpses();

  // reset the local player
  game.armor = START_PLATES;
  game.score = 0; // my kills
  game.mpScores = [0, 0];
  applyStoredLoadout();
  resetGrenades();
  resetWeaponLoadout();
  clearImpacts();
  resetArmor();
  resetLocalVitals();
  dead = false;
  hideDeathOverlay();
  resetDeathCam();
  sendAcc = 0;
  moveSeen = false;
  sprintSeen = false;
  weaponRevision = 0;
  weaponRequestAt = -Infinity;
  lastHitHeadshots.clear();

  const me = s.lobby.players.find((p) => p.id === s.myId);
  myTeam = me ? me.team : 0;
  const spot = pickSpawn(myTeam, myIndexInTeam(s, myTeam));
  placePlayer(spot.x, spot.y, spot.z, spot.yaw);

  // game mode: ffa renders everyone as an enemy; bomb shows sites and offers plant/defuse
  matchMode = isGameMode(s.lobby.config.mode) ? s.lobby.config.mode : DEFAULT_GAME_MODE;
  round = null;
  roundAt = 0;
  setFfaMode(matchMode === 'ffa');
  setPlateAppliedHandler(() => session?.sendPlate());
  getRoundHud()?.setMatch({
    mode: matchMode,
    myId: s.myId,
    myTeam,
    maxScore: s.lobby.config.maxScore,
  });
  if (matchMode === 'bomb') {
    showBombSites(s.lobby.round?.sites ?? getBombSites(getActiveMap()));
    bindBombHold({
      myId: s.myId,
      getRound: () => round,
      getMyTeam,
      canAct: () =>
        session === s && !dead && !game.gameOver && !isLocalDowned() && !isRoundFrozen(),
    });
  }

  syncAvatars(s);
  bind(s);
  if (matchMode === 'bomb' && s.lobby.round) applyRound(s, s.lobby.round);
  updateHUD();

  // The remote 'start' is not a user gesture, so the lock may be refused: fall back to the
  // pause menu (RESUME re-locks).
  try {
    void Promise.resolve(requestGameControl()).catch(() => undefined);
  } catch {
    /* ignored: menu fallback below */
  }
  setTimeout(() => {
    if (
      game.mode === 'mp' &&
      session === s &&
      !game.gameOver &&
      !input.pointerLocked &&
      !isLoadoutPickerOpen()
    )
      showMenu();
  }, 400);
}

// Detach from the session and tear down the match world. Mode stays 'mp' (frozen) until
// leaveMultiplayer(); calling this twice is harmless.
export function stopMultiplayerMatch(): void {
  pendingMatchEnd = null;
  pendingExecutionDeath = null;
  cancelExecutionPresentation();
  resetGrenades();
  stopLoadoutWindow(false);
  for (const off of unsubs) off();
  unsubs = [];
  clearAvatars();
  clearPings();
  clearDroppedWeapons();
  clearGrenadeDrops();
  hideDeathOverlay();
  resetDeathCam();
  leaveSpectate();
  clearBomb();
  setPlateAppliedHandler(null);
  dead = false;
  round = null;
  lastHitHeadshots.clear();
  if (game.mode === 'mp' && session) freezeWorld();
  session = null;
  matchMode = null;
}

export function flushMatchEndAfterExecution(): void {
  if (!pendingMatchEnd || isExecutionPresentationActive()) return;
  const end = pendingMatchEnd;
  pendingMatchEnd = null;
  emit('mp:end', end);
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
  exitGameControl();
  updateHUD();
  showMenu();
}

// Per frame while game.mode === 'mp' (runs even when the mouse is released).
export function updateMultiplayer(dt: number, localSprinting: boolean): void {
  const s = session;
  if (!s) return;
  tickLoadoutWindow();

  updateAvatars(dt);
  updateDowned(); // downed HUD, revive prompt/progress, "+" markers

  // infer motion from travelled distance so ESC / dead states need no special casing
  if (dt > 0) {
    const speed = Math.hypot(player.pos.x - lastX, player.pos.z - lastZ) / dt;
    if (speed > MOVE_EPS) moveSeen = true;
    if (localSprinting && speed > MOVE_EPS) sprintSeen = true;
  }
  lastX = player.pos.x;
  lastZ = player.pos.z;

  if (dead && !game.gameOver && !getLocalExecutionActor()) {
    if (pendingExecutionDeath) {
      beginDeathCamera(pendingExecutionDeath.killerId);
      pendingExecutionDeath = null;
    }
    updateDeathCam(dt);
    if (isDeathCamComplete()) {
      showDeathOverlay();
      // bomb: no respawn — follow living teammates until the next round
      if (matchMode === 'bomb' && !game.gameOver) {
        if (!isSpectating()) beginSpectate(s);
        updateSpectate(dt);
      }
    }
  }

  if (matchMode === 'bomb') {
    const now = performance.now();
    expireStaleBombAction(now);
    updateBombVisuals(round, getMpRoundRemainingMs(now), now);
  }
  getRoundHud()?.tick();

  sendAcc += dt;
  if (sendAcc >= SEND_INTERVAL) {
    sendAcc %= SEND_INTERVAL;
    if (!dead) sendLocalPose(s);
    moveSeen = false;
    sprintSeen = false;
  }
}
