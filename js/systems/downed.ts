// Battlefield-style knock-down / revive, client side (bomb mode). The host decides who is downed,
// revive progress / completion and bleed-out deaths (a normal 'kill'); this module mirrors that
// state for the local player (forced prone crawl, no weapon, "YOU ARE DOWN" HUD), tracks downed
// players for the "+" markers, and offers the revive hold-F action (systems/hold-action.ts).
import { player } from '../entities/player.ts';
import { game } from '../state.ts';
import { playNoise, playTone } from '../audio/audio.ts';
import {
  BLEED_OUT_MS,
  REVIVE_RANGE,
  REVIVE_TIME_MS,
  type PlayerInfo,
  type Session,
  type TeamId,
} from '../net/protocol.ts';
import { getAvatar, setAvatarDowned } from '../net/remote-players.ts';
import { setLocalDownedVisual } from '../ui/vitals-overlay.ts';
import {
  getHoldActionPrompt,
  type HoldActionPromptElement,
  type HoldPromptState,
} from '../ui/hold-action-prompt.ts';
import { cancelArmorUse } from './armor.ts';
import { input } from './input.ts';
import { isLocalDowned, setLocalDownedFlag } from './downed-state.ts';
import {
  clearHoldAction,
  endHoldAction,
  getActiveHoldAction,
  getHoldActionCandidate,
  getHoldActionProgress,
  registerHoldActionProvider,
  setHoldActionProgress,
  setHoldActionSender,
  updateHoldAction,
  type HoldActionCandidate,
} from './hold-action.ts';
import { clearReviveMarkers, syncReviveMarkers, type ReviveMarkerEntry } from './revive-markers.ts';
import { setLocalVitals } from './player-vitals.ts';
import { isTouchDevice } from './touch-session.ts';

export { isLocalDowned } from './downed-state.ts';

/** Small tolerance so a request made at the edge of range is not rejected by the host. */
const RANGE_MARGIN = 0.1;
/** cos of the half-angle that counts as "looking at" a downed teammate. */
const LOOK_COS = Math.cos(0.6);

export interface DownedPlayer {
  id: string;
  /** performance.now() ms when the bleed-out ends (paused while being revived). */
  bleedEndsAt: number;
  /** Bleed time left when the revive started (the host pauses the bleed-out), else null. */
  bleedPausedMs: number | null;
  revivedBy: string | null;
  /** performance.now() ms when the running revive completes, else null. */
  reviveEndsAt: number | null;
}

interface Binding {
  session: Session;
  getMyTeam: () => TeamId;
  isBombMode: () => boolean;
}

const downedPlayers = new Map<string, DownedPlayer>();
let binding: Binding | null = null;
let localDead = false;

// ---------------------------------------------------------------- sounds

function playDownedCue(): void {
  playNoise(0.35, 0.18, 380);
  playTone(196, 0.5, 'sine', 0.16);
  playTone(147, 0.7, 'sine', 0.12);
}

function playRevivedCue(): void {
  playTone(523, 0.14, 'sine', 0.12);
  setTimeout(() => playTone(784, 0.22, 'sine', 0.12), 110);
}

// ---------------------------------------------------------------- local state

/**
 * Full local transition. Downed: flag on, normal colours (no blood / greyscale), armor plate and
 * hold action cancelled, forced prone, ADS and fire released, traversal / slide aborted.
 * Up again: flag off and the visuals restored (the player stays prone and can stand up).
 */
export function setLocalDowned(downed: boolean): void {
  const was = isLocalDowned();
  setLocalDownedFlag(downed);
  setLocalDownedVisual(downed);
  if (!downed) return;
  endHoldAction();
  if (was) return;
  cancelArmorUse();
  player.stance = 'prone';
  player.sliding = false;
  player.slideTimer = 0;
  player.traversal = null;
  input.adsHeld = false;
  input.mouseDown = false;
  input.secondaryDown = false;
  game.weapon.reloading = false;
}

export function getDownedPlayers(): ReadonlyMap<string, Readonly<DownedPlayer>> {
  return downedPlayers;
}

/** Local downed info for the HUD: bleed seconds left and revive progress (0..1) or null. */
export function getLocalDownedStatus(
  now: number = performance.now(),
): { bleedMs: number; reviveProgress: number | null; reviver: string | null } | null {
  const b = binding;
  if (!b || !isLocalDowned()) return null;
  const d = downedPlayers.get(b.session.myId);
  if (!d) return { bleedMs: BLEED_OUT_MS, reviveProgress: null, reviver: null };
  return {
    bleedMs: bleedLeft(d, now),
    reviveProgress: reviveProgressOf(d, now),
    reviver: d.revivedBy,
  };
}

function bleedLeft(d: DownedPlayer, now: number): number {
  return Math.max(0, d.bleedPausedMs ?? d.bleedEndsAt - now);
}

function reviveProgressOf(d: DownedPlayer, now: number): number | null {
  if (d.revivedBy === null || d.reviveEndsAt === null) return null;
  return Math.min(1, Math.max(0, 1 - (d.reviveEndsAt - now) / REVIVE_TIME_MS));
}

function markDowned(id: string, bleedMs: number, now: number): void {
  downedPlayers.set(id, {
    id,
    bleedEndsAt: now + Math.max(0, bleedMs),
    bleedPausedMs: null,
    revivedBy: null,
    reviveEndsAt: null,
  });
  setAvatarDowned(id, true);
}

function unmark(id: string): void {
  downedPlayers.delete(id);
  setAvatarDowned(id, false);
  const active = getActiveHoldAction();
  if (active?.kind === 'revive' && active.target === id) clearHoldAction();
}

function resetAll(): void {
  for (const id of [...downedPlayers.keys()]) setAvatarDowned(id, false);
  downedPlayers.clear();
  clearHoldAction();
  setLocalDowned(false);
  localDead = false;
  clearReviveMarkers();
  hidePrompt();
}

function hidePrompt(): void {
  document.querySelector<HoldActionPromptElement>('hold-action-prompt')?.render(null);
}

// ---------------------------------------------------------------- revive target selection

export interface ReviveViewer {
  /** Feet position. */
  x: number;
  y: number;
  z: number;
  yaw: number;
  team: TeamId;
}

export interface ReviveCandidate {
  id: string;
  team: TeamId;
  /** Feet position (the host compares pose positions). */
  x: number;
  y: number;
  z: number;
  downed: boolean;
  /** Already being revived by someone else. */
  busy?: boolean;
}

/**
 * Picks the downed teammate to revive: only downed, not already revived, same-team players within
 * `range` (3D, like the host). The one the viewer is looking at wins, else the nearest.
 */
export function pickReviveTarget(
  viewer: ReviveViewer,
  candidates: readonly ReviveCandidate[],
  range: number = REVIVE_RANGE,
): string | null {
  const fx = -Math.sin(viewer.yaw);
  const fz = -Math.cos(viewer.yaw);
  let best: string | null = null;
  let bestScore = Infinity;
  for (const c of candidates) {
    if (!c.downed || c.busy || c.team !== viewer.team) continue;
    const dx = c.x - viewer.x;
    const dz = c.z - viewer.z;
    const dist = Math.hypot(dx, c.y - viewer.y, dz);
    if (dist > range) continue;
    const flat = Math.hypot(dx, dz);
    const facing = flat < 0.3 ? 1 : (dx * fx + dz * fz) / flat;
    // Looked-at targets sort ahead of everything else, then by distance.
    const score = (facing >= LOOK_COS ? 0 : 100) + dist;
    if (score < bestScore) {
      bestScore = score;
      best = c.id;
    }
  }
  return best;
}

function rosterEntry(id: string): PlayerInfo | undefined {
  return binding?.session.lobby.players.find((p) => p.id === id);
}

function canActLocally(b: Binding): boolean {
  return (
    b.isBombMode() &&
    !isLocalDowned() &&
    !localDead &&
    !game.gameOver &&
    player.hp > 0 &&
    player.traversal === null
  );
}

/** Hold-F provider: the revive available to the local player right now. */
export function getReviveCandidate(): HoldActionCandidate | null {
  const b = binding;
  if (!b || !canActLocally(b)) return null;
  const myId = b.session.myId;
  const viewer: ReviveViewer = {
    x: player.pos.x,
    y: player.pos.y - player.stanceHeight,
    z: player.pos.z,
    yaw: player.yaw,
    team: b.getMyTeam(),
  };
  const candidates: ReviveCandidate[] = [];
  for (const d of downedPlayers.values()) {
    if (d.id === myId) continue;
    const info = rosterEntry(d.id);
    const av = getAvatar(d.id);
    if (!info || !av || av.dead || !info.alive) continue;
    const p = av.group.position;
    candidates.push({
      id: d.id,
      team: info.team,
      x: p.x,
      y: p.y,
      z: p.z,
      downed: true,
      busy: d.revivedBy !== null && d.revivedBy !== myId,
    });
  }
  // Keep offering the revive in progress while it stays valid, so looking around never cancels it.
  const active = getActiveHoldAction();
  const range = REVIVE_RANGE - RANGE_MARGIN;
  if (active?.kind === 'revive' && active.target !== undefined) {
    const current = candidates.filter((c) => c.id === active.target);
    // The running revive may drift a little past the start range (host allows some slack).
    if (pickReviveTarget(viewer, current, REVIVE_RANGE + 0.4) !== null) {
      return { kind: 'revive', target: active.target, label: reviveLabel(active.target) };
    }
  }
  const id = pickReviveTarget(viewer, candidates, range);
  return id === null ? null : { kind: 'revive', target: id, label: reviveLabel(id) };
}

function reviveLabel(id: string): string {
  return `REVIVE ${rosterEntry(id)?.name ?? 'TEAMMATE'}`;
}

registerHoldActionProvider(getReviveCandidate, 0);

// ---------------------------------------------------------------- session events

/**
 * Subscribes to the knock-down / revive events of `session`. Returns the unsubscribe function,
 * which also resets every downed state, marker and prompt.
 */
export function bindDowned(
  session: Session,
  getMyTeam: () => TeamId,
  isBombMode: () => boolean,
): () => void {
  if (binding) resetAll();
  const self: Binding = { session, getMyTeam, isBombMode };
  binding = self;
  resetAll();
  setHoldActionSender({
    start: (kind, target) => session.sendActionStart(kind, target),
    cancel: () => session.sendActionCancel(),
  });
  const me = (): string => session.myId;
  const offs = [
    session.on('start', () => resetAll()),
    session.on('downed', (m) => {
      const now = performance.now();
      markDowned(m.victim, m.bleedMs, now);
      if (m.victim === me()) {
        if (!isLocalDowned()) playDownedCue();
        setLocalDowned(true);
      }
    }),
    session.on('revive', (m) => {
      const now = performance.now();
      const d = downedPlayers.get(m.target);
      if (d) {
        if (m.reviver === null) {
          // cancelled: the bleed-out resumes with the time the host reports
          d.revivedBy = null;
          d.reviveEndsAt = null;
          const left = m.remainingMs > 0 ? m.remainingMs : bleedLeft(d, now);
          d.bleedEndsAt = now + left;
          d.bleedPausedMs = null;
        } else {
          if (d.bleedPausedMs === null) d.bleedPausedMs = Math.max(0, d.bleedEndsAt - now);
          d.revivedBy = m.reviver;
          d.reviveEndsAt = now + Math.max(0, m.remainingMs);
        }
      }
      const active = getActiveHoldAction();
      if (active?.kind !== 'revive' || active.target !== m.target) return;
      if (m.reviver === me()) setHoldActionProgress(m.remainingMs, now);
      else clearHoldAction(); // host cancelled ours, or someone else got there first
    }),
    session.on('revived', (m) => {
      unmark(m.target);
      if (m.target === me()) {
        setLocalDowned(false);
        setLocalVitals(m.hp, 0);
        playRevivedCue();
      } else if (m.reviver === me()) {
        playRevivedCue();
      }
    }),
    session.on('damage', (m) => {
      if (m.target === me()) {
        if (m.downed && isBombMode()) {
          if (!downedPlayers.has(m.target)) markDowned(m.target, BLEED_OUT_MS, performance.now());
          if (!isLocalDowned()) playDownedCue();
          setLocalDowned(true);
        } else {
          endHoldAction(); // taking fire interrupts a revive
        }
      } else if (m.downed && !downedPlayers.has(m.target)) {
        markDowned(m.target, BLEED_OUT_MS, performance.now());
      }
    }),
    session.on('kill', (m) => {
      unmark(m.victim);
      if (m.victim === me()) {
        localDead = true;
        clearHoldAction();
        setLocalDowned(false);
      }
    }),
    session.on('respawn', (m) => {
      unmark(m.id);
      if (m.id === me()) {
        localDead = false;
        setLocalDowned(false);
      }
    }),
    session.on('round', (m) => {
      if (m.round.phase === 'pre') resetAll();
    }),
    session.on('lobby', (l) => {
      // Roster is the host's truth: drop stale entries, pick up downed players we missed.
      const now = performance.now();
      for (const p of l.players) {
        const tracked = downedPlayers.has(p.id);
        if (p.downed && p.alive && !tracked) {
          markDowned(p.id, BLEED_OUT_MS, now);
          if (p.id === me()) setLocalDowned(true);
        } else if (tracked && (!p.downed || !p.alive)) {
          unmark(p.id);
          if (p.id === me()) setLocalDowned(false);
        }
      }
      if (l.phase !== 'playing') resetAll();
    }),
    session.on('end', () => resetAll()),
    session.on('closed', () => resetAll()),
  ];
  return () => {
    for (const off of offs) off();
    if (binding === self) {
      resetAll();
      setHoldActionSender(null);
      binding = null;
    }
  };
}

// ---------------------------------------------------------------- per frame

function promptState(now: number): HoldPromptState | null {
  const b = binding;
  if (!b || localDead || game.gameOver) return null;
  const status = getLocalDownedStatus(now);
  if (status) {
    const secs = Math.ceil(status.bleedMs / 1000);
    if (status.reviveProgress !== null) {
      const by = status.reviver ? rosterEntry(status.reviver)?.name : undefined;
      return {
        tone: 'downed',
        title: 'BEING REVIVED',
        detail: by ? `by ${by}` : 'Hold on...',
        progress: status.reviveProgress,
      };
    }
    return {
      tone: 'downed',
      title: 'YOU ARE DOWN',
      detail: `Bleeding out ${secs}s — wait for a teammate`,
      progress: Math.min(1, status.bleedMs / BLEED_OUT_MS),
    };
  }
  const active = getActiveHoldAction();
  if (active) {
    return {
      tone: 'progress',
      title: `${active.label}...`,
      detail: isTouchDevice() ? 'Tap cancel to stop' : 'Release F to cancel',
      progress: getHoldActionProgress(now) ?? 0,
    };
  }
  const candidate = getHoldActionCandidate();
  return candidate
    ? { tone: 'prompt', title: isTouchDevice() ? candidate.label : `HOLD F TO ${candidate.label}` }
    : null;
}

/** Downed teammates to mark (bomb mode only; never enemies or the local player). */
export function collectReviveMarkers(now: number = performance.now()): ReviveMarkerEntry[] {
  const b = binding;
  if (!b || !b.isBombMode()) return [];
  const team = b.getMyTeam();
  const out: ReviveMarkerEntry[] = [];
  for (const d of downedPlayers.values()) {
    if (d.id === b.session.myId) continue;
    const info = rosterEntry(d.id);
    const av = getAvatar(d.id);
    if (!info || info.team !== team || !av || av.dead || !av.hasPose) continue;
    const p = av.group.position;
    const left = bleedLeft(d, now);
    out.push({
      id: d.id,
      x: p.x,
      y: p.y,
      z: p.z,
      bleedFraction: Math.min(1, left / BLEED_OUT_MS),
      bleedSeconds: left / 1000,
      reviveProgress: reviveProgressOf(d, now),
    });
  }
  return out;
}

/** Per frame while in a multiplayer match (called from mp-game's updateMultiplayer). */
export function updateDowned(now: number = performance.now()): void {
  if (!binding) return;
  if (isLocalDowned()) player.stance = 'prone';
  updateHoldAction();
  syncReviveMarkers(collectReviveMarkers(now), now);
  const state = promptState(now);
  if (state) getHoldActionPrompt().render(state);
  else hidePrompt();
}
