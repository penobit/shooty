// Hold-F actions (revive now, plant / defuse later). Providers offer the action available to the
// local player right now; F keydown starts the first offered one through the sender (the
// multiplayer session), F keyup cancels it. The host is authoritative for progress and
// completion: callers feed its updates back through setHoldActionProgress / clearHoldAction.
import {
  DEFUSE_TIME_MS,
  PLANT_TIME_MS,
  REVIVE_TIME_MS,
  type HoldActionKind,
} from '../net/protocol.ts';

export interface HoldActionCandidate {
  kind: HoldActionKind;
  /** Revive: the downed teammate's id. */
  target?: string;
  /** Prompt text after "HOLD F TO", e.g. "REVIVE Alice". */
  label: string;
}

export interface ActiveHoldAction extends HoldActionCandidate {
  startedAt: number;
  /** performance.now() when the action is expected to complete (host-corrected). */
  endsAt: number;
  totalMs: number;
}

export type HoldActionProvider = () => HoldActionCandidate | null;

export interface HoldActionSender {
  start(kind: HoldActionKind, target?: string): void;
  cancel(): void;
}

export const HOLD_ACTION_TIME_MS: Record<HoldActionKind, number> = {
  revive: REVIVE_TIME_MS,
  plant: PLANT_TIME_MS,
  defuse: DEFUSE_TIME_MS,
};

interface ProviderEntry {
  fn: HoldActionProvider;
  priority: number;
}

const providers: ProviderEntry[] = [];
let sender: HoldActionSender | null = null;
let active: ActiveHoldAction | null = null;

/**
 * Adds a provider. Lower `priority` is asked first (revive uses 0, so it wins over plant/defuse
 * providers registered with the default 10). Returns an unregister function.
 */
export function registerHoldActionProvider(fn: HoldActionProvider, priority = 10): () => void {
  const entry: ProviderEntry = { fn, priority };
  providers.push(entry);
  providers.sort((a, b) => a.priority - b.priority);
  return () => {
    const at = providers.indexOf(entry);
    if (at >= 0) providers.splice(at, 1);
  };
}

/** Where start/cancel requests go (the session). Null disables hold actions. */
export function setHoldActionSender(next: HoldActionSender | null): void {
  if (!next) clearHoldAction();
  sender = next;
}

export function hasHoldActionSender(): boolean {
  return sender !== null;
}

/** The action F would start right now (first provider with an offer). */
export function getHoldActionCandidate(): HoldActionCandidate | null {
  if (!sender) return null;
  for (const p of providers) {
    const c = p.fn();
    if (c) return c;
  }
  return null;
}

export function getActiveHoldAction(): Readonly<ActiveHoldAction> | null {
  return active;
}

export function isHoldActionActive(): boolean {
  return active !== null;
}

/** F keydown. Returns true when an action started (the key press is consumed). */
export function beginHoldAction(now: number = performance.now()): boolean {
  if (active || !sender) return active !== null;
  const c = getHoldActionCandidate();
  if (!c) return false;
  const totalMs = HOLD_ACTION_TIME_MS[c.kind];
  active = { ...c, startedAt: now, endsAt: now + totalMs, totalMs };
  if (c.target === undefined) sender.start(c.kind);
  else sender.start(c.kind, c.target);
  return true;
}

/** F keyup / moved away / took damage: cancels the running action on the host. */
export function endHoldAction(): void {
  if (!active) return;
  active = null;
  sender?.cancel();
}

/** Drops the local action without telling the host (it completed or cancelled it). */
export function clearHoldAction(): void {
  active = null;
}

/** Host progress update for the running action. */
export function setHoldActionProgress(remainingMs: number, now: number = performance.now()): void {
  if (active) active.endsAt = now + Math.max(0, remainingMs);
}

/** 0..1 progress of the running action, null when idle. */
export function getHoldActionProgress(now: number = performance.now()): number | null {
  if (!active) return null;
  const left = Math.max(0, active.endsAt - now);
  return Math.min(1, Math.max(0, 1 - left / active.totalMs));
}

/**
 * Per frame: cancels the running action once no provider offers it any more (target revived or
 * dead, out of range, local player downed...). Providers should keep offering the running action
 * while it stays valid (see getActiveHoldAction) even if another target became preferable.
 */
export function updateHoldAction(): void {
  if (!active) return;
  const { kind, target } = active;
  const offered = providers.some((p) => {
    const c = p.fn();
    return c !== null && c.kind === kind && c.target === target;
  });
  if (!offered) endHoldAction();
}

/** Test helper: forget providers and state. */
export function resetHoldActions(): void {
  providers.length = 0;
  sender = null;
  active = null;
}
