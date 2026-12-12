// Small formatting helpers shared by the multiplayer menu screens.
import {
  BOMB_ROUNDS,
  DEFAULT_GAME_MODE,
  isGameMode,
  type CameraMode,
  type GameMode,
  type NetMode,
} from '../../net/protocol.ts';

export const CAMERA_LABELS: Record<CameraMode, string> = {
  free: 'FREE CAMERA',
  tpp: 'THIRD PERSON',
  fpp: 'FIRST PERSON',
};

/** Clock text for a duration: "0:07" (countdown) or, with `padMinutes`, "00:07" (search timer). */
export function formatClock(ms: number, padMinutes = false): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return (padMinutes ? String(m).padStart(2, '0') : String(m)) + ':' + String(s).padStart(2, '0');
}

/** Elapsed (count-up) clock, floored: 1.9 s reads "00:01". */
export function formatElapsed(ms: number): string {
  return formatClock(Math.floor(Math.max(0, ms) / 1000) * 1000, true);
}

export function netLabel(m: NetMode): string {
  return m === 'lan' ? 'LAN' : 'ONLINE';
}

/** Mode of a room/lobby config (older hosts may omit it). */
export function modeOf(cfg: { mode?: unknown }): GameMode {
  return isGameMode(cfg.mode) ? cfg.mode : DEFAULT_GAME_MODE;
}

/** Short rule summary used in the lobby and the server browser. */
export function goalText(m: GameMode, maxScore: number): string {
  if (m === 'ffa') return 'FIRST TO ' + maxScore + ' KILLS';
  if (m === 'bomb') return 'BEST OF ' + BOMB_ROUNDS + ' ROUNDS';
  return 'FIRST TEAM TO ' + maxScore + ' KILLS';
}

export function errText(e: unknown): string {
  return e instanceof Error && e.message ? e.message : 'Something went wrong';
}

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}
