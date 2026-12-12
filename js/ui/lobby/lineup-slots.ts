// Pure slot logic for <lobby-lineup>: which member stands on which pedestal, and where the
// pedestals are. Kept free of DOM / WebGL so it is unit-testable.

/** Most avatars the lineup will ever show at once. */
export const MAX_VISIBLE_SLOTS = 8;

export interface SlotMember {
  id: string;
  isMe: boolean;
}

export interface SlotPosition {
  x: number; // metres, + is screen right
  z: number; // metres, + is toward the camera
}

/** Number of pedestals shown for a lobby of `maxSlots` (1..MAX_VISIBLE_SLOTS). */
export function visibleSlotCount(maxSlots: number): number {
  if (!Number.isFinite(maxSlots)) return 1;
  return Math.max(1, Math.min(MAX_VISIBLE_SLOTS, Math.floor(maxSlots)));
}

/**
 * Assign members to slots. Slot 0 is the centre-front pedestal and belongs to the local player;
 * the rest fan out alternately left / right and further back. Members keep the slot they had
 * in `previous` so a join or leave never reshuffles the others; newcomers take the lowest free
 * slot in member order. Members past the visible slot count are left out of the result.
 */
export function assignSlots(
  previous: ReadonlyMap<string, number>,
  members: readonly SlotMember[],
  maxSlots: number,
): Map<string, number> {
  const count = visibleSlotCount(maxSlots);
  const result = new Map<string, number>();
  const taken = new Set<number>();
  const seen = new Set<string>();
  const unique = members.filter((m) => !seen.has(m.id) && seen.add(m.id));
  const me = unique.find((m) => m.isMe);
  if (me) {
    result.set(me.id, 0);
    taken.add(0);
  }
  // Pass 1: everyone else keeps a still-valid previous slot.
  for (const m of unique) {
    if (result.has(m.id)) continue;
    const slot = previous.get(m.id);
    if (slot === undefined || slot >= count || taken.has(slot)) continue;
    result.set(m.id, slot);
    taken.add(slot);
  }
  // Pass 2: newcomers (or displaced members) fill the lowest free slots.
  let next = 0;
  for (const m of unique) {
    if (result.has(m.id)) continue;
    while (next < count && taken.has(next)) next++;
    if (next >= count) break;
    result.set(m.id, next);
    taken.add(next);
  }
  return result;
}

/** 'v': one squad in a V (free for all / solo). 'teams': team 0 left, team 1 right. */
export type SlotLayout = 'v' | 'teams';

/** Pedestals per team in the 'teams' layout (slot = team * TEAM_SLOTS + seat). */
export const TEAM_SLOTS = 4;
// Seat order for a team's cluster: the two front-centre seats first, then the back ones.
const SEAT_ORDER: readonly number[] = [1, 2, 0, 3];
const TEAM_SEAT_X = [-1.43, -0.48, 0.48, 1.43]; // metres from the cluster centre
const TEAM_SEAT_Z = [-0.45, 0, 0, -0.45];
const TEAM_CENTER_X = 2.05;

/** Team capacity (seats per team) clamped to 1..TEAM_SLOTS. */
export function teamSeatCount(perTeam: number): number {
  if (!Number.isFinite(perTeam)) return 1;
  return Math.max(1, Math.min(TEAM_SLOTS, Math.floor(perTeam)));
}

export interface TeamSlotMember extends SlotMember {
  team: 0 | 1;
}

/**
 * Assign members to seats of their team's cluster (slot = team * TEAM_SLOTS + seat). Like
 * assignSlots, members keep their previous slot so joins and leaves never reshuffle others; the
 * local player is placed first so they get the front-centre seat of their cluster.
 */
export function assignTeamSlots(
  previous: ReadonlyMap<string, number>,
  members: readonly TeamSlotMember[],
  perTeam: number,
): Map<string, number> {
  const seats = teamSeatCount(perTeam);
  const allowed = SEAT_ORDER.filter((seat) => seat < seats);
  const result = new Map<string, number>();
  const taken = new Set<number>();
  const seen = new Set<string>();
  const unique = members.filter((m) => !seen.has(m.id) && seen.add(m.id));
  const ordered = [...unique.filter((m) => m.isMe), ...unique.filter((m) => !m.isMe)];
  const fits = (m: TeamSlotMember, slot: number): boolean =>
    Math.floor(slot / TEAM_SLOTS) === m.team &&
    allowed.includes(slot % TEAM_SLOTS) &&
    !taken.has(slot);
  for (const m of ordered) {
    const slot = previous.get(m.id);
    if (slot === undefined || !fits(m, slot)) continue;
    result.set(m.id, slot);
    taken.add(slot);
  }
  for (const m of ordered) {
    if (result.has(m.id)) continue;
    const seat = allowed.find((s) => !taken.has(m.team * TEAM_SLOTS + s));
    if (seat === undefined) continue; // team full
    const slot = m.team * TEAM_SLOTS + seat;
    result.set(m.id, slot);
    taken.add(slot);
  }
  return result;
}

/** Slots shown for a layout: `count` pedestals in 'v', `count` seats per team in 'teams'. */
export function layoutSlots(layout: SlotLayout, count: number): number[] {
  if (layout === 'v') return Array.from({ length: visibleSlotCount(count) }, (_, i) => i);
  const seats = teamSeatCount(count);
  const slots: number[] = [];
  for (let slot = 0; slot < 2 * TEAM_SLOTS; slot++) if (slot % TEAM_SLOTS < seats) slots.push(slot);
  return slots;
}

/** Team a slot belongs to in the 'teams' layout. */
export function slotTeam(slot: number): 0 | 1 {
  return slot >= TEAM_SLOTS ? 1 : 0;
}

/**
 * Pedestal position for a slot, CoD-style: slot 0 centre-front, then pairs fanned out to the
 * left (odd) and right (even), each pair a little further back. In the 'teams' layout each
 * team stands in its own cluster, team 0 on the left and team 1 on the right.
 */
export function slotPosition(slot: number, layout: SlotLayout = 'v'): SlotPosition {
  if (layout === 'teams') {
    const seat = Math.max(0, slot % TEAM_SLOTS);
    const side = slotTeam(slot) === 0 ? -1 : 1;
    return { x: side * TEAM_CENTER_X + (TEAM_SEAT_X[seat] ?? 0), z: TEAM_SEAT_Z[seat] ?? 0 };
  }
  if (slot <= 0) return { x: 0, z: 0 };
  const rank = Math.ceil(slot / 2); // 1, 1, 2, 2, 3, 3, 4
  const side = slot % 2 === 1 ? -1 : 1;
  return { x: side * (rank * 1.05 - (rank - 1) * 0.06), z: -0.42 * rank - 0.05 * rank * rank };
}

/** Slots 0..count-1 sorted left to right on screen (for the 2D fallback row). */
export function slotsLeftToRight(count: number, layout: SlotLayout = 'v'): number[] {
  return layoutSlots(layout, count).sort(
    (a, b) => slotPosition(a, layout).x - slotPosition(b, layout).x,
  );
}

/** Yaw (radians) that turns an avatar on a slot slightly toward the centre of the stage. */
export function slotYaw(slot: number, layout: SlotLayout = 'v'): number {
  return -slotPosition(slot, layout).x * 0.09;
}

/** Side an avatar walks in from for a slot: -1 left, 1 right, 0 from the back (centre). */
export function slotEntrySide(slot: number, layout: SlotLayout = 'v'): -1 | 0 | 1 {
  const x = slotPosition(slot, layout).x;
  return x < 0 ? -1 : x > 0 ? 1 : 0;
}
