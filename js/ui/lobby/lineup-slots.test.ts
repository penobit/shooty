import { describe, expect, it } from 'vitest';
import {
  MAX_VISIBLE_SLOTS,
  TEAM_SLOTS,
  type TeamSlotMember,
  assignSlots,
  assignTeamSlots,
  layoutSlots,
  slotTeam,
  teamSeatCount,
  slotEntrySide,
  slotPosition,
  slotYaw,
  slotsLeftToRight,
  visibleSlotCount,
} from './lineup-slots.ts';

const m = (id: string, isMe = false): { id: string; isMe: boolean } => ({ id, isMe });

describe('visibleSlotCount', () => {
  it('clamps to 1..MAX_VISIBLE_SLOTS', () => {
    expect(visibleSlotCount(0)).toBe(1);
    expect(visibleSlotCount(4)).toBe(4);
    expect(visibleSlotCount(4.7)).toBe(4);
    expect(visibleSlotCount(32)).toBe(MAX_VISIBLE_SLOTS);
    expect(visibleSlotCount(Number.NaN)).toBe(1);
  });
});

describe('assignSlots', () => {
  it('puts the local player centre-front and others in join order', () => {
    const slots = assignSlots(new Map(), [m('a'), m('me', true), m('b')], 4);
    expect(slots.get('me')).toBe(0);
    expect(slots.get('a')).toBe(1);
    expect(slots.get('b')).toBe(2);
  });

  it('keeps everyone on their pedestal when someone leaves or joins', () => {
    const first = assignSlots(new Map(), [m('me', true), m('a'), m('b'), m('c')], 4);
    const afterLeave = assignSlots(first, [m('me', true), m('a'), m('c')], 4);
    expect(afterLeave.get('a')).toBe(first.get('a'));
    expect(afterLeave.get('c')).toBe(first.get('c'));
    expect(afterLeave.has('b')).toBe(false);
    const afterJoin = assignSlots(afterLeave, [m('d'), m('me', true), m('a'), m('c')], 4);
    expect(afterJoin.get('d')).toBe(first.get('b')); // newcomer takes the freed slot
    expect(afterJoin.get('a')).toBe(first.get('a'));
    expect(afterJoin.get('c')).toBe(first.get('c'));
  });

  it('is stable when the member order changes', () => {
    const first = assignSlots(new Map(), [m('me', true), m('a'), m('b')], 4);
    const again = assignSlots(first, [m('b'), m('a'), m('me', true)], 4);
    expect([...again.entries()].sort(([a], [b]) => a.localeCompare(b))).toEqual(
      [...first.entries()].sort(([a], [b]) => a.localeCompare(b)),
    );
  });

  it('gives slot 0 to the first member when there is no local player', () => {
    const slots = assignSlots(new Map(), [m('a'), m('b')], 2);
    expect(slots.get('a')).toBe(0);
    expect(slots.get('b')).toBe(1);
  });

  it('displaces whoever held the centre when the local player appears', () => {
    const first = assignSlots(new Map(), [m('a'), m('b')], 4);
    const next = assignSlots(first, [m('a'), m('b'), m('me', true)], 4);
    expect(next.get('me')).toBe(0);
    expect(next.get('b')).toBe(1);
    expect(next.get('a')).toBe(2);
  });

  it('drops members past the visible slot count and slots past a shrunk lobby', () => {
    const members = Array.from({ length: 10 }, (_, i) => m(`p${i}`));
    const slots = assignSlots(new Map(), members, 12);
    expect(slots.size).toBe(MAX_VISIBLE_SLOTS);
    const shrunk = assignSlots(slots, members, 3);
    expect(shrunk.size).toBe(3);
    expect(new Set(shrunk.values())).toEqual(new Set([0, 1, 2]));
  });

  it('ignores duplicate ids', () => {
    const slots = assignSlots(new Map(), [m('a'), m('a'), m('b')], 4);
    expect(slots.size).toBe(2);
    expect(slots.get('b')).toBe(1);
  });
});

describe('slot layout', () => {
  it('fans pairs out left/right and further back', () => {
    expect(slotPosition(0)).toEqual({ x: 0, z: 0 });
    const l1 = slotPosition(1);
    const r1 = slotPosition(2);
    const l2 = slotPosition(3);
    expect(l1.x).toBeLessThan(0);
    expect(r1.x).toBeCloseTo(-l1.x);
    expect(l1.z).toBeLessThan(0);
    expect(l2.x).toBeLessThan(l1.x);
    expect(l2.z).toBeLessThan(l1.z);
    expect(slotEntrySide(0)).toBe(0);
    expect(slotEntrySide(1)).toBe(-1);
    expect(slotEntrySide(2)).toBe(1);
    expect(slotYaw(1)).toBeGreaterThan(0); // left avatars turn toward the centre
    expect(slotYaw(2)).toBeLessThan(0);
  });

  it('orders slots left to right with the centre in the middle', () => {
    expect(slotsLeftToRight(5)).toEqual([3, 1, 0, 2, 4]);
    expect(slotsLeftToRight(1)).toEqual([0]);
  });
});

describe('team layout', () => {
  const t = (id: string, team: 0 | 1, isMe = false): TeamSlotMember => ({ id, team, isMe });

  it('seats each team in its own cluster, the local player front-centre', () => {
    const slots = assignTeamSlots(
      new Map(),
      [t('a', 0), t('me', 0, true), t('b', 1), t('c', 1), t('d', 0)],
      4,
    );
    expect(slots.get('me')).toBe(1);
    expect(slots.get('a')).toBe(2);
    expect(slots.get('d')).toBe(0);
    expect(slots.get('b')).toBe(TEAM_SLOTS + 1);
    expect(slots.get('c')).toBe(TEAM_SLOTS + 2);
    for (const [id, slot] of slots) {
      const team = id === 'b' || id === 'c' ? 1 : 0;
      expect(slotTeam(slot)).toBe(team);
      expect(slotPosition(slot, 'teams').x * (team === 0 ? 1 : -1)).toBeLessThan(0);
    }
  });

  it('keeps everyone where they were when others join or leave', () => {
    const first = assignTeamSlots(new Map(), [t('me', 0, true), t('a', 0), t('b', 1)], 4);
    const next = assignTeamSlots(first, [t('me', 0, true), t('b', 1), t('c', 0), t('d', 1)], 4);
    expect(next.get('me')).toBe(first.get('me'));
    expect(next.get('b')).toBe(first.get('b'));
    expect(next.has('a')).toBe(false);
    expect(next.get('c')).toBe(first.get('a'));
  });

  it('caps a team at its seat count and ignores duplicates', () => {
    const slots = assignTeamSlots(new Map(), [t('a', 0), t('b', 0), t('c', 0), t('a', 0)], 2);
    expect([...slots.keys()]).toEqual(['a', 'b']);
    expect(teamSeatCount(99)).toBe(TEAM_SLOTS);
    expect(teamSeatCount(0)).toBe(1);
  });

  it('lists the visible seats and orders them left to right', () => {
    expect(layoutSlots('teams', 2)).toEqual([0, 1, 4, 5]);
    expect(layoutSlots('v', 3)).toEqual([0, 1, 2]);
    const order = slotsLeftToRight(4, 'teams');
    expect(order).toHaveLength(8);
    expect(order.slice(0, 4).every((slot) => slotTeam(slot) === 0)).toBe(true);
    expect(slotPosition(1, 'teams').x).toBeLessThan(slotPosition(2, 'teams').x);
    expect(slotYaw(0, 'teams')).toBeGreaterThan(0);
    expect(slotYaw(TEAM_SLOTS, 'teams')).toBeLessThan(0);
    expect(slotEntrySide(0, 'teams')).toBe(-1);
    expect(slotEntrySide(TEAM_SLOTS + 3, 'teams')).toBe(1);
  });
});
