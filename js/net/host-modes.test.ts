import { afterEach, describe, expect, it, vi } from 'vitest';
import { Host } from './host.ts';
import type { HostConn, HostOptions } from './host.ts';
import {
  MAX_ARMOR_HP,
  PLATE_ARMOR,
  REGEN_DELAY_MS,
  REGEN_PER_SEC,
  RESPAWN_SECONDS,
  START_PLATES,
} from './protocol.ts';
import type { GameMode, HostMsg, PoseState, TeamId } from './protocol.ts';

type LogConn = HostConn & { log: HostMsg[] };

function conn(id: string): LogConn {
  const log: HostMsg[] = [];
  return { id, log, send: (m) => void log.push(m), close: () => undefined };
}

const pose: PoseState = {
  x: 0,
  y: 0,
  z: 0,
  yaw: 0,
  pitch: 0,
  moving: false,
  sprinting: false,
  crouched: false,
  prone: false,
  sliding: false,
  weapon: 'pistol',
};

function setup(
  mode: GameMode,
  peers: [string, TeamId][],
  opts: { maxScore?: number; options?: HostOptions } = {},
) {
  const clock = { now: 1000 };
  const h = new Host(
    'host',
    'Host',
    {
      name: 'Room',
      mode,
      maxScore: opts.maxScore ?? 30,
      maxPlayers: 8,
      map: 'foundry',
      camera: 'free',
    },
    { manualPoseFlush: true, now: () => clock.now, ...opts.options },
  );
  const conns: Record<string, LogConn> = {};
  for (const [id, team] of peers) {
    const c = conn(id);
    conns[id] = c;
    h.addConn(c);
    h.handleMessage(id, { t: 'join', name: id, team });
    h.setReady(id, true);
  }
  const local: HostMsg[] = [];
  for (const ev of ['damage', 'kill', 'end', 'ping', 'vitals', 'respawn'] as const)
    h.events.on(ev, (m: HostMsg) => void local.push(m));
  return { h, clock, conns, local };
}

const teamOf = (h: Host, id: string) => h.lobby.players.find((p) => p.id === id)?.team;

afterEach(() => {
  vi.useRealTimers();
});

describe('free for all', () => {
  it('allows damage between same-team players but never self damage', () => {
    const { h } = setup('ffa', [['a', 0]]);
    h.startMatch();
    expect(teamOf(h, 'a')).toBe(teamOf(h, 'host') === 0 ? 1 : 0);
    // force both onto the same team: teams are irrelevant in ffa
    const players = (h as unknown as { players: Map<string, { info: { team: TeamId } }> }).players;
    const a = players.get('a');
    if (a) a.info.team = 0;
    h.hit('host', 'a', 30);
    expect(h.armorOf('a')).toBe(MAX_ARMOR_HP - 30);
    h.hit('host', 'host', 30);
    expect(h.armorOf('host')).toBe(MAX_ARMOR_HP);
    h.stop();
  });

  it('ends when one player reaches the kill limit and names the winner', () => {
    const { h, conns, local } = setup(
      'ffa',
      [
        ['a', 1],
        ['b', 1],
      ],
      { maxScore: 2 },
    );
    h.startMatch();
    h.hit('host', 'a', 120);
    h.hit('host', 'a', 120);
    const kill = local.find((m) => m.t === 'kill');
    expect(kill).toMatchObject({ victim: 'a', killer: 'host', scores: [0, 0] });
    expect(h.lobby.phase).toBe('playing');
    h.hit('host', 'b', 120);
    h.hit('host', 'b', 120);
    expect(h.lobby.phase).toBe('ended');
    const end = conns.a?.log.find((m) => m.t === 'end');
    expect(end).toEqual({ t: 'end', winner: teamOf(h, 'host'), scores: [0, 0], winnerId: 'host' });
    expect(h.lobby.players.find((p) => p.id === 'host')?.kills).toBe(2);
    h.stop();
  });

  it('sends pings only to the sender, lets anyone be pinged, and ignores team changes', () => {
    const { h, conns, local } = setup('ffa', [['a', 0]]);
    h.setTeam('a', 0);
    h.setTeam('a', 1);
    const before = teamOf(h, 'a');
    h.handleMessage('a', { t: 'setTeam', team: before === 0 ? 1 : 0 });
    expect(teamOf(h, 'a')).toBe(before);
    h.startMatch();
    h.pose('host', pose);
    h.pose('a', { ...pose, z: -3 });
    h.ping('a', { kind: 'enemy', id: 'host' });
    h.ping('a', { kind: 'enemy', id: 'a' });
    expect(conns.a?.log.filter((m) => m.t === 'ping')).toHaveLength(1);
    expect(local.some((m) => m.t === 'ping')).toBe(false);
    h.stop();
  });

  it('spawns randomly in ffa and from team spawns in tdm', () => {
    const spawnFinder = vi.fn(() => ({ x: 5, y: 0, z: 5, yaw: 0 }));
    const teamSpawnFinder = vi.fn((team: TeamId, _rand: () => number, index: number) => ({
      x: team * 100 + index,
      y: 0,
      z: 0,
      yaw: 0,
    }));
    const ffa = setup('ffa', [['a', 1]], { options: { spawnFinder, teamSpawnFinder } });
    ffa.h.startMatch();
    expect(teamSpawnFinder).not.toHaveBeenCalled();
    const ffaSpawns = ffa.local.filter((m) => m.t === 'respawn');
    expect(ffaSpawns.length).toBeGreaterThan(0);
    expect(ffaSpawns.every((m) => m.t === 'respawn' && m.x === 5)).toBe(true);
    ffa.h.stop();

    spawnFinder.mockClear();
    const tdm = setup(
      'tdm',
      [
        ['a', 1],
        ['b', 0],
      ],
      { options: { spawnFinder, teamSpawnFinder } },
    );
    tdm.h.startMatch();
    const spawns = tdm.local.filter((m) => m.t === 'respawn');
    expect(spawns.map((m) => (m.t === 'respawn' ? [m.id, m.x] : null))).toEqual([
      ['host', 0],
      ['a', 100],
      ['b', 1],
    ]);
    expect(spawnFinder).not.toHaveBeenCalled();
    tdm.h.stop();

    const fallback = setup('tdm', [['a', 1]], {
      options: { spawnFinder, teamSpawnFinder: () => null },
    });
    fallback.h.startMatch();
    expect(spawnFinder).toHaveBeenCalled();
    fallback.h.stop();
  });
});

describe('vitals on the host', () => {
  it('absorbs damage with armor and flags the hit that breaks it', () => {
    const { h, conns } = setup('tdm', [['a', 1]]);
    h.startMatch();
    h.hit('host', 'a', 60);
    h.hit('host', 'a', 60);
    const damage = conns.a?.log.filter((m) => m.t === 'damage') ?? [];
    expect(damage[0]).toEqual({
      t: 'damage',
      target: 'a',
      attacker: 'host',
      hp: 100,
      zoneKill: false,
      armor: 40,
    });
    expect(damage[1]).toMatchObject({ hp: 80, armor: 0, armorBroke: true });
    h.hit('host', 'a', 10);
    expect(conns.a?.log.filter((m) => m.t === 'damage').at(-1)).not.toHaveProperty('armorBroke');
    h.stop();
  });

  it('regenerates health after the delay and throttles vitals to that player', () => {
    const { h, clock, conns, local } = setup('tdm', [['a', 1]]);
    h.startMatch();
    h.hit('host', 'a', 120); // armor 0, hp 80
    h.hit('host', 'a', 40); // hp 40
    expect(h.hpOf('a')).toBe(40);
    const vitals = () => conns.a?.log.filter((m) => m.t === 'vitals') ?? [];
    const baseline = vitals().length;
    clock.now += REGEN_DELAY_MS;
    h.tick();
    expect(h.hpOf('a')).toBe(40);
    clock.now += 1000;
    h.tick();
    expect(h.hpOf('a')).toBeCloseTo(40 + REGEN_PER_SEC);
    expect(vitals()).toHaveLength(baseline + 1);
    clock.now += 100;
    h.tick();
    expect(vitals()).toHaveLength(baseline + 1); // throttled
    clock.now += 10_000;
    h.tick();
    expect(h.hpOf('a')).toBe(100);
    expect(vitals().at(-1)).toEqual({ t: 'vitals', hp: 100, armor: 0, plates: START_PLATES });
    const sent = vitals().length;
    clock.now += 1000;
    h.tick();
    expect(vitals()).toHaveLength(sent); // nothing changes at full health
    expect(local.filter((m) => m.t === 'vitals')).toHaveLength(1); // host's own spawn vitals only
    h.stop();
  });

  it('applies plates only when the player has plates and missing armor', () => {
    const { h, conns } = setup('tdm', [['a', 1]]);
    h.handleMessage('a', { t: 'plate' });
    expect(h.platesOf('a')).toBe(START_PLATES);
    h.startMatch();
    h.handleMessage('a', { t: 'plate' });
    expect(h.platesOf('a')).toBe(START_PLATES); // armor already full
    h.hit('host', 'a', 90);
    h.handleMessage('a', { t: 'plate' });
    expect(h.armorOf('a')).toBe(10 + PLATE_ARMOR);
    h.handleMessage('a', { t: 'plate' });
    expect(h.armorOf('a')).toBe(MAX_ARMOR_HP);
    expect(h.platesOf('a')).toBe(0);
    h.hit('host', 'a', 50);
    h.handleMessage('a', { t: 'plate' });
    expect(h.armorOf('a')).toBe(50);
    expect(conns.a?.log.filter((m) => m.t === 'vitals').at(-1)).toEqual({
      t: 'vitals',
      hp: 100,
      armor: 50,
      plates: 0,
    });
    h.stop();
  });

  it('passes reported headshots through and resets vitals on respawn', () => {
    vi.useFakeTimers();
    const { h, conns, local } = setup('tdm', [['a', 1]]);
    h.startMatch();
    h.hit('host', 'a', 90);
    h.plate('a');
    h.handleMessage('a', { t: 'hit', target: 'host', damage: 120, headshot: true });
    h.handleMessage('a', { t: 'hit', target: 'host', damage: 120, headshot: true });
    expect(local.find((m) => m.t === 'kill')).toMatchObject({ victim: 'host', headshot: true });
    expect(h.platesOf('a')).toBe(START_PLATES - 1);
    h.hit('a', 'host', 10); // dead target
    vi.advanceTimersByTime(RESPAWN_SECONDS * 1000);
    expect(h.hpOf('host')).toBe(100);
    expect(h.armorOf('host')).toBe(MAX_ARMOR_HP);
    expect(local.filter((m) => m.t === 'vitals').at(-1)).toEqual({
      t: 'vitals',
      hp: 100,
      armor: MAX_ARMOR_HP,
      plates: START_PLATES,
    });
    expect(conns.a?.log.some((m) => m.t === 'respawn' && m.id === 'host')).toBe(true);
    h.stop();
  });
});
