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

/**
 * Pedestal position for a slot, CoD-style: slot 0 centre-front, then pairs fanned out to the
 * left (odd) and right (even), each pair a little further back.
 */
export function slotPosition(slot: number): SlotPosition {
  if (slot <= 0) return { x: 0, z: 0 };
  const rank = Math.ceil(slot / 2); // 1, 1, 2, 2, 3, 3, 4
  const side = slot % 2 === 1 ? -1 : 1;
  return { x: side * (rank * 1.05 - (rank - 1) * 0.06), z: -0.42 * rank - 0.05 * rank * rank };
}

/** Slots 0..count-1 sorted left to right on screen (for the 2D fallback row). */
export function slotsLeftToRight(count: number): number[] {
  return Array.from({ length: visibleSlotCount(count) }, (_, i) => i).sort(
    (a, b) => slotPosition(a).x - slotPosition(b).x,
  );
}

/** Yaw (radians) that turns an avatar on a slot slightly toward the centre of the stage. */
export function slotYaw(slot: number): number {
  return -slotPosition(slot).x * 0.09;
}

/** Side an avatar walks in from for a slot: -1 left, 1 right, 0 from the back (centre). */
export function slotEntrySide(slot: number): -1 | 0 | 1 {
  const x = slotPosition(slot).x;
  return x < 0 ? -1 : x > 0 ? 1 : 0;
}
