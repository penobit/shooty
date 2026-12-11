// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PlayerInfo, RoundState } from '../net/protocol.ts';
import {
  buildRoundHudView,
  formatClock,
  getRoundHud,
  mountRoundHud,
  ordinal,
  placeOf,
  rankPlayers,
  removeRoundHud,
  roundRemainingMs,
  type RoundHudInput,
} from './round-hud.ts';

const player = (patch: Partial<PlayerInfo> & Pick<PlayerInfo, 'id'>): PlayerInfo => ({
  name: patch.id,
  team: 0,
  kills: 0,
  deaths: 0,
  alive: true,
  ...patch,
});

const round = (patch: Partial<RoundState> = {}): RoundState => ({
  round: 2,
  attackers: 0,
  phase: 'live',
  remainingMs: 125_000,
  wins: [1, 0],
  sites: [],
  bomb: null,
  action: null,
  winner: null,
  reason: null,
  ...patch,
});

const input = (patch: Partial<RoundHudInput> = {}): RoundHudInput => ({
  mode: 'bomb',
  myId: 'me',
  myTeam: 0,
  maxScore: 30,
  players: [
    player({ id: 'me', name: 'Me' }),
    player({ id: 'mate', name: 'Mate', downed: true }),
    player({ id: 'foe', name: 'Foe', team: 1 }),
    player({ id: 'foe2', name: 'Foe2', team: 1, alive: false }),
  ],
  scores: [0, 0],
  round: round(),
  roundAt: 1000,
  spectating: null,
  ...patch,
});

afterEach(() => {
  removeRoundHud();
  vi.restoreAllMocks();
});

describe('helpers', () => {
  it('formats clocks rounding up', () => {
    expect(formatClock(125_000)).toBe('2:05');
    expect(formatClock(59_001)).toBe('1:00');
    expect(formatClock(0)).toBe('0:00');
    expect(formatClock(-5)).toBe('0:00');
  });

  it('counts the remaining time down from the received snapshot', () => {
    expect(roundRemainingMs(round({ remainingMs: 5000 }), 1000, 3000)).toBe(3000);
    expect(roundRemainingMs(round({ remainingMs: 5000 }), 1000, 9000)).toBe(0);
    expect(roundRemainingMs(round({ remainingMs: 5000 }), 1000, 500)).toBe(5000);
  });

  it('ranks players and computes places and ordinals', () => {
    const list = [
      player({ id: 'a', name: 'Ann', kills: 3, deaths: 2 }),
      player({ id: 'b', name: 'Bob', kills: 5 }),
      player({ id: 'c', name: 'Cid', kills: 3, deaths: 1 }),
    ];
    expect(rankPlayers(list).map((p) => p.id)).toEqual(['b', 'c', 'a']);
    expect(placeOf(list, 'b')).toBe(1);
    expect(placeOf(list, 'a')).toBe(2);
    expect(placeOf(list, 'c')).toBe(2);
    expect(placeOf(list, 'ghost')).toBe(3);
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22].map(ordinal)).toEqual([
      '1ST',
      '2ND',
      '3RD',
      '4TH',
      '11TH',
      '12TH',
      '13TH',
      '21ST',
      '22ND',
    ]);
  });
});

describe('view model', () => {
  it('shows team kills in team deathmatch', () => {
    const v = buildRoundHudView(input({ mode: 'tdm', scores: [4, 7] }), 0);
    expect(v.bar.map((s) => s.text).join('')).toBe('RED 4 / 30 — BLUE 7');
    expect(v.timer).toBeNull();
    expect(v.alive).toBeNull();
  });

  it('shows my kills, the leader and my place in free for all', () => {
    const players = [
      player({ id: 'me', name: 'Me', kills: 2 }),
      player({ id: 'x', name: 'Xan', kills: 5 }),
      player({ id: 'y', name: 'Yu', kills: 1 }),
    ];
    const v = buildRoundHudView(input({ mode: 'ffa', maxScore: 20, players }), 0);
    expect(v.bar.map((s) => s.text).join('')).toBe('YOU 2 · LEADER Xan 5 / 20');
    expect(v.sub?.text).toBe('2ND OF 3');

    const leading = buildRoundHudView(
      input({ mode: 'ffa', maxScore: 20, players: [{ ...players[0]!, kills: 9 }, players[1]!] }),
      0,
    );
    expect(leading.bar.map((s) => s.text).join('')).toBe('YOU 9 · NEXT Xan 5 / 20');
    expect(leading.sub?.text).toBe('1ST OF 2');

    const alone = buildRoundHudView(input({ mode: 'ffa', players: [] }), 0);
    expect(alone.bar.map((s) => s.text).join('')).toBe('YOU 0 / 30');
    expect(alone.sub).toBeNull();
  });

  it('shows the round, wins, side, live clock and alive counts in bomb mode', () => {
    const v = buildRoundHudView(input(), 1000);
    expect(v.bar.map((s) => s.text).join('')).toBe('RED 1 · ROUND 2/5 · BLUE 0');
    expect(v.sub?.text).toBe('ATTACK');
    expect(v.timer).toBe('2:05');
    expect(v.timerUrgent).toBe(false);
    expect(v.phase).toBe('PLANT THE BOMB AT A OR B');
    expect(v.alive).toEqual([
      { team: 0, up: 1, total: 2 },
      { team: 1, up: 1, total: 2 },
    ]);
    const defending = buildRoundHudView(input({ myTeam: 1 }), 1000 + 100_000);
    expect(defending.sub?.text).toBe('DEFEND');
    expect(defending.phase).toBe('DEFEND SITES A AND B');
    expect(defending.timer).toBe('0:25');
    expect(defending.timerUrgent).toBe(true);
  });

  it('counts down the pre-round freeze', () => {
    const r = round({ phase: 'pre', remainingMs: 5000 });
    expect(buildRoundHudView(input({ round: r }), 1000).phase).toBe('ROUND STARTS IN 5');
    expect(buildRoundHudView(input({ round: r }), 3500).phase).toBe('ROUND STARTS IN 3');
    expect(buildRoundHudView(input({ round: r }), 99_000).phase).toBe('ROUND STARTS IN 1');
  });

  it('turns the clock red once the bomb is planted', () => {
    const r = round({
      phase: 'planted',
      remainingMs: 90_000,
      bomb: { site: 'B', x: 0, y: 0, z: 0 },
    });
    const v = buildRoundHudView(input({ round: r }), 1000);
    expect(v.phase).toBe('BOMB PLANTED — SITE B');
    expect(v.timer).toBe('1:30');
    expect(v.timerUrgent).toBe(true);
  });

  it('shows the round result banner after the round', () => {
    const r = round({ phase: 'post', remainingMs: 6000, winner: 1, reason: 'time' });
    const v = buildRoundHudView(input({ round: r }), 1000);
    expect(v.banner).toEqual({
      title: 'BLUE WINS THE ROUND',
      detail: 'Time expired',
      color: '#3a7be0',
    });
    expect(v.timer).toBeNull();
    const noReason = buildRoundHudView(
      input({ round: round({ phase: 'post', winner: null, reason: null }) }),
      0,
    );
    expect(noReason.banner?.title).toBe('RED WINS THE ROUND');
    expect(noReason.banner?.detail).toBe('');
  });

  it('notifies others about a plant or defuse in progress', () => {
    const r = round({ action: { kind: 'plant', player: 'mate', remainingMs: 2000 } });
    const v = buildRoundHudView(input({ round: r }), 1000);
    expect(v.notice?.text).toBe('Mate is planting');
    expect(v.notice?.progress).toBeCloseTo(0.5);
    const later = buildRoundHudView(input({ round: r }), 2000);
    expect(later.notice?.progress).toBeCloseTo(0.75);

    const mine = round({ action: { kind: 'defuse', player: 'me', remainingMs: 2000 } });
    expect(buildRoundHudView(input({ round: mine }), 1000).notice).toBeNull();
    const unknown = round({
      phase: 'planted',
      action: { kind: 'defuse', player: 'ghost', remainingMs: 7000 },
    });
    expect(buildRoundHudView(input({ round: unknown }), 1000).notice).toEqual({
      text: 'Someone is defusing',
      progress: 0,
    });
  });

  it('falls back to lobby scores before the first round snapshot', () => {
    const v = buildRoundHudView(input({ round: null, scores: [2, 1] }), 0);
    expect(v.bar.map((s) => s.text).join('')).toBe('RED 2 · ROUND 1/5 · BLUE 1');
    expect(v.sub).toBeNull();
    expect(v.timer).toBeNull();
  });

  it('shows the spectate label', () => {
    expect(buildRoundHudView(input({ spectating: 'Mate' }), 0).spectate).toBe('SPECTATING Mate');
  });
});

describe('element', () => {
  it('mounts once, renders each phase and counts down locally', () => {
    const now = vi.spyOn(performance, 'now').mockReturnValue(1000);
    const host = document.createElement('div');
    document.body.append(host);
    const hud = mountRoundHud(host);
    expect(mountRoundHud(host)).toBe(hud);
    expect(getRoundHud()).toBe(hud);
    hud.setMatch({ mode: 'bomb', myId: 'me', myTeam: 0, maxScore: 30 });
    hud.setLobby(input().players, [0, 0]);
    hud.setRound(round({ phase: 'pre', remainingMs: 5000 }), 1000);
    expect(hud.text).toContain('ROUND STARTS IN 5');
    expect(hud.text).toContain('ATTACK');

    hud.tick(3100);
    expect(hud.text).toContain('ROUND STARTS IN 3');

    now.mockReturnValue(10_000);
    hud.setRound(round({ phase: 'live', remainingMs: 300_000 }));
    expect(hud.text).toContain('5:00');
    hud.tick(70_000);
    expect(hud.text).toContain('4:00');

    hud.setRound(
      round({ phase: 'planted', remainingMs: 90_000, bomb: { site: 'A', x: 0, y: 0, z: 0 } }),
      70_000,
    );
    const timer = hud.shadowRoot!.querySelector('.timer')!;
    expect(timer.classList.contains('urgent')).toBe(true);
    expect(hud.text).toContain('BOMB PLANTED — SITE A');

    hud.setRound(round({ phase: 'post', winner: 0, reason: 'detonated' }), 80_000);
    expect(hud.text).toContain('RED WINS THE ROUND');
    expect(hud.text).toContain('Bomb detonated');
    expect(hud.text).not.toContain('BOMB PLANTED');

    hud.setSpectating('Mate');
    expect(hud.text).toContain('SPECTATING Mate');
    hud.setSpectating(null);
    expect(hud.text).not.toContain('SPECTATING');

    hud.setMyTeam(1);
    expect(hud.getInput().myTeam).toBe(1);
    hud.setScores([2, 2]);
    expect(hud.getInput().scores).toEqual([2, 2]);

    removeRoundHud();
    expect(getRoundHud()).toBeNull();
  });

  it('renders team deathmatch scores and moves to a new host', () => {
    const hud = mountRoundHud();
    hud.setMatch({ mode: 'tdm', myId: 'me', myTeam: 0, maxScore: 10 });
    hud.setLobby([], [3, 1]);
    expect(hud.text).toBe('RED 3 / 10 — BLUE 1');
    const other = document.createElement('div');
    document.body.append(other);
    expect(mountRoundHud(other).parentElement).toBe(other);
  });
});
