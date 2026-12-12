// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createLobbyLineup,
  lineupTeam,
  setLineupStageFactory,
  type LineupMember,
} from './lineup.ts';
import type { LineupStage } from './lineup-stage.ts';

const member = (id: string, extra: Partial<LineupMember> = {}): LineupMember => ({
  id,
  name: id.toUpperCase(),
  team: 0,
  isHost: false,
  isMe: false,
  ready: false,
  ...extra,
});

afterEach(() => {
  setLineupStageFactory(null);
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

const cards = (el: HTMLElement): HTMLElement[] =>
  Array.from(el.querySelectorAll<HTMLElement>('.lineup-card'));
const cardFor = (el: HTMLElement, id: string): HTMLElement | undefined =>
  cards(el).find((c) => c.dataset.memberId === id);

describe('<lobby-lineup> 2D fallback (no WebGL in jsdom)', () => {
  it('falls back to cards with one pedestal per visible slot', () => {
    const el = createLobbyLineup();
    el.setMembers([member('me', { isMe: true, isHost: true }), member('a')], 4);
    document.body.append(el);
    expect(el.mode).toBe('2d');
    expect(cards(el)).toHaveLength(4);
    // left to right: slot 3, 1, 0 (centre), 2
    expect(cards(el).map((c) => c.dataset.slot)).toEqual(['3', '1', '0', '2']);
    expect(cardFor(el, 'me')?.dataset.slot).toBe('0');
    expect(el.querySelectorAll('.lineup-plate-open')).toHaveLength(2);
    expect(el.textContent).toContain('+ OPEN SLOT');
    expect(el.textContent).toContain('SEARCHING');
  });

  it('shows HOST / YOU tags and READY vs NOT READY', () => {
    const el = createLobbyLineup();
    document.body.append(el);
    el.setMembers([member('me', { isMe: true }), member('h', { isHost: true, ready: true })], 2);
    const mine = cardFor(el, 'me')!.querySelector<HTMLElement>('.lineup-plate')!;
    const host = cardFor(el, 'h')!.querySelector<HTMLElement>('.lineup-plate')!;
    expect(mine.querySelector<HTMLElement>('.lineup-tag-you')!.hidden).toBe(false);
    expect(mine.querySelector<HTMLElement>('.lineup-tag-host')!.hidden).toBe(true);
    expect(host.querySelector<HTMLElement>('.lineup-tag-host')!.hidden).toBe(false);
    expect(mine.querySelector('.lineup-status-label')!.textContent).toBe('NOT READY');
    expect(host.querySelector('.lineup-status-label')!.textContent).toBe('READY');
    expect(host.classList.contains('is-ready')).toBe(true);
    el.setMembers([member('me', { isMe: true, ready: true }), member('h', { isHost: true })], 2);
    expect(mine.querySelector('.lineup-status-label')!.textContent).toBe('READY');
    expect(host.classList.contains('is-ready')).toBe(false);
  });

  it('renders names as text, never markup', () => {
    const el = createLobbyLineup();
    document.body.append(el);
    el.setMembers([member('x', { name: '<img src=x onerror=alert(1)>' })], 2);
    expect(el.querySelector('img')).toBeNull();
    expect(el.querySelector('[data-kind="member"] .lineup-plate-name')!.textContent).toBe(
      '<img src=x onerror=alert(1)>',
    );
  });

  it('keeps slots stable and animates joins / leaves', () => {
    const el = createLobbyLineup();
    document.body.append(el);
    el.setMembers([member('me', { isMe: true }), member('a'), member('b')], 4);
    const slotOfB = cardFor(el, 'b')!.dataset.slot;
    el.setMembers([member('me', { isMe: true }), member('b')], 4);
    expect(cardFor(el, 'b')!.dataset.slot).toBe(slotOfB);
    expect(cardFor(el, 'a')).toBeUndefined();
    const left = cards(el).find((c) => c.dataset.slot === '1')!;
    expect(left.dataset.state).toBe('open');
    expect(left.classList.contains('is-leaving')).toBe(true);
    el.setMembers([member('me', { isMe: true }), member('b'), member('c')], 4);
    const joined = cardFor(el, 'c')!;
    expect(joined.dataset.slot).toBe('1');
    expect(joined.classList.contains('is-joining')).toBe(true);
  });

  it('caps visible pedestals at 8 and tints with the team colour', () => {
    const el = createLobbyLineup();
    document.body.append(el);
    const many = Array.from({ length: 12 }, (_, i) => member(`p${i}`, { team: 1 }));
    el.setMembers(many, 12);
    expect(cards(el)).toHaveLength(8);
    expect(el.querySelectorAll('.lineup-card[data-state="member"]')).toHaveLength(8);
    expect(el.style.getPropertyValue('--lineup-team')).toBe('#3a7be0');
  });

  it('switches open plates between SEARCHING and WAITING', () => {
    const el = createLobbyLineup();
    document.body.append(el);
    el.setMembers([member('me', { isMe: true })], 2);
    el.setSearching(false);
    expect(el.querySelector('.lineup-plate-open .lineup-plate-status')!.textContent).toBe(
      'WAITING',
    );
  });

  it('rebuilds from the stored members after being re-attached', () => {
    const el = createLobbyLineup();
    document.body.append(el);
    el.setMembers([member('me', { isMe: true }), member('a')], 3);
    el.remove();
    expect(el.childElementCount).toBe(0);
    expect(el.mode).toBeNull();
    document.body.append(el);
    expect(cardFor(el, 'a')).toBeDefined();
  });
});

describe('<lobby-lineup> 3D stage', () => {
  interface FakeStage {
    canvas: HTMLCanvasElement;
    synced: { ids: string[]; walkIn: boolean }[];
    disposed: boolean;
  }

  function fakeStage(): { fake: FakeStage; stage: LineupStage } {
    const fake: FakeStage = {
      canvas: document.createElement('canvas'),
      synced: [],
      disposed: false,
    };
    const stage = {
      canvas: fake.canvas,
      setTeam: (): void => {},
      setSlotCount: (): void => {},
      setSize: (): void => {},
      sync: (
        members: readonly LineupMember[],
        _slots: ReadonlyMap<string, number>,
        walkIn: boolean,
      ): void => {
        fake.synced.push({ ids: members.map((m) => m.id), walkIn });
      },
      render: (): void => {},
      memberAnchor: () => ({ x: 10, y: 20, alpha: 1 }),
      slotAnchor: () => ({ x: 30, y: 40, alpha: 0.5 }),
      dispose: (): void => {
        fake.disposed = true;
      },
    };
    return { fake, stage: stage as unknown as LineupStage };
  }

  it('uses the stage, overlays plates and walks newcomers in', () => {
    const { fake, stage } = fakeStage();
    setLineupStageFactory(() => stage);
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation(() => 1);
    const el = createLobbyLineup();
    el.setMembers([member('me', { isMe: true })], 3);
    document.body.append(el);
    expect(el.mode).toBe('3d');
    expect(el.querySelector('canvas')).toBe(fake.canvas);
    expect(fake.synced.at(-1)).toEqual({ ids: ['me'], walkIn: false });
    expect(el.querySelectorAll('.lineup-plates .lineup-plate-open')).toHaveLength(2);
    el.setMembers([member('me', { isMe: true }), member('a')], 3);
    expect(fake.synced.at(-1)).toEqual({ ids: ['me', 'a'], walkIn: true });
    expect(el.querySelectorAll('.lineup-plates .lineup-plate[data-kind="member"]')).toHaveLength(2);
    expect(el.querySelectorAll('.lineup-plates .lineup-plate-open')).toHaveLength(1);
    el.remove();
    expect(fake.disposed).toBe(true);
  });

  it('falls back to 2D when the stage cannot be created', () => {
    setLineupStageFactory(() => {
      throw new Error('WebGL unavailable');
    });
    const el = createLobbyLineup();
    document.body.append(el);
    el.setMembers([member('me', { isMe: true })], 2);
    expect(el.mode).toBe('2d');
    expect(cards(el)).toHaveLength(2);
  });
});

describe('lineupTeam', () => {
  it('prefers the local player, else the first member, else FFA', () => {
    expect(lineupTeam([member('a', { team: 0 }), member('me', { isMe: true, team: 1 })])).toBe(1);
    expect(lineupTeam([member('a', { team: 0 })])).toBe(0);
    expect(lineupTeam([member('a', { team: null })])).toBeNull();
    expect(lineupTeam([])).toBeNull();
  });
});
