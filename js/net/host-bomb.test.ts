import { describe, expect, it } from 'vitest';
import { Host } from './host.ts';
import type { HostConn } from './host.ts';
import {
  BLEED_OUT_MS,
  BOMB_FUSE_MS,
  BOMB_ROUNDS_TO_WIN,
  DEFUSE_TIME_MS,
  DOWNED_HP,
  DOWNED_MAX_HIT,
  PLANT_TIME_MS,
  REVIVE_HP,
  REVIVE_TIME_MS,
  ROUND_POST_MS,
  ROUND_PRE_MS,
  ROUND_TIME_MS,
} from './protocol.ts';
import type { BombSite, HostMsg, PoseState, RoundState, TeamId } from './protocol.ts';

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

const SITES: BombSite[] = [
  { id: 'A', x: 10, z: 0, radius: 4 },
  { id: 'B', x: -10, z: 0, radius: 4 },
];

/** host is always team 0; `peers` join in order with the requested team. */
function setup(peers: [string, TeamId][]) {
  const clock = { now: 1000 };
  const h = new Host(
    'host',
    'Host',
    { name: 'S&D', mode: 'bomb', maxScore: 5, maxPlayers: 8, map: 'foundry', camera: 'free' },
    { manualPoseFlush: true, now: () => clock.now, bombSites: SITES },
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
  for (const ev of ['damage', 'kill', 'end', 'round', 'downed', 'revive', 'revived'] as const)
    h.events.on(ev, (m: HostMsg) => void local.push(m));
  const advance = (ms: number): void => {
    clock.now += ms;
    h.tick();
  };
  const round = (): RoundState => {
    const r = h.roundState();
    if (!r) throw new Error('no round');
    return r;
  };
  const info = (id: string) => h.lobby.players.find((p) => p.id === id);
  const goLive = (): void => {
    h.startMatch();
    advance(ROUND_PRE_MS);
  };
  /** Brings the target to 0 hp: a knock-down in bomb mode. */
  const down = (shooter: string, target: string): void => {
    h.hit(shooter, target, 120);
    h.hit(shooter, target, 120);
  };
  return { h, clock, conns, local, advance, round, info, goLive, down };
}

const kills = (log: HostMsg[]) => log.filter((m) => m.t === 'kill');

describe('bomb rounds', () => {
  it('runs pre -> live -> plant -> planted -> detonation and alternates attackers', () => {
    const t = setup([['a', 1]]);
    const { h, advance, round } = t;
    expect(h.lobby.round).toBeNull();
    h.startMatch();
    expect(h.lobby.round).toMatchObject({ round: 1, attackers: 0, phase: 'pre', sites: SITES });
    expect(round().remainingMs).toBe(ROUND_PRE_MS);
    h.hit('host', 'a', 50); // no damage during the pre-round freeze
    expect(h.armorOf('a')).toBe(100);
    advance(ROUND_PRE_MS);
    expect(round()).toMatchObject({ phase: 'live', remainingMs: ROUND_TIME_MS });

    h.pose('a', { ...pose, x: 10 });
    h.actionStart('a', 'plant'); // defenders cannot plant
    expect(round().action).toBeNull();
    h.pose('host', { ...pose, x: 30 });
    h.actionStart('host', 'plant'); // outside every site
    expect(round().action).toBeNull();
    h.pose('host', { ...pose, x: 11, z: 1 });
    h.handleMessage('a', { t: 'actionStart', kind: 'plant' });
    h.actionStart('host', 'plant');
    expect(round().action).toMatchObject({ kind: 'plant', player: 'host' });
    h.actionStart('host', 'plant'); // already running
    h.flushPoses();
    const relayed = t.conns.a?.log.filter((m) => m.t === 'poses').at(-1);
    expect(relayed).toMatchObject({ poses: { host: { action: 'plant' } } });
    advance(PLANT_TIME_MS);
    expect(round()).toMatchObject({
      phase: 'planted',
      remainingMs: BOMB_FUSE_MS,
      bomb: { site: 'A', x: 11, y: 0, z: 1 },
      action: null,
    });
    advance(BOMB_FUSE_MS);
    expect(round()).toMatchObject({ phase: 'post', winner: 0, reason: 'detonated', wins: [1, 0] });
    expect(h.lobby.scores).toEqual([1, 0]);
    const respawnsBefore = t.conns.a?.log.filter((m) => m.t === 'respawn').length ?? 0;
    advance(ROUND_POST_MS);
    expect(round()).toMatchObject({ round: 2, attackers: 1, phase: 'pre', bomb: null });
    expect(t.conns.a?.log.filter((m) => m.t === 'respawn').length).toBe(respawnsBefore + 2);
    expect(t.local.filter((m) => m.t === 'round').length).toBeGreaterThan(4);
    h.stop();
  });

  it('gives the round to the defenders when the clock runs out', () => {
    const { h, advance, round, goLive } = setup([['a', 1]]);
    goLive();
    advance(ROUND_TIME_MS - 1);
    expect(round().phase).toBe('live');
    advance(1);
    expect(round()).toMatchObject({ phase: 'post', winner: 1, reason: 'time' });
    h.stop();
  });

  it('lets defenders defuse and cancels when they move away', () => {
    const { h, advance, round, goLive } = setup([['a', 1]]);
    goLive();
    h.pose('host', { ...pose, x: -10 });
    h.actionStart('host', 'plant');
    advance(PLANT_TIME_MS);
    expect(round().bomb?.site).toBe('B');
    h.pose('host', { ...pose, x: -9 });
    h.actionStart('host', 'defuse'); // attackers cannot defuse
    expect(round().action).toBeNull();
    h.pose('a', { ...pose, x: -14 });
    h.actionStart('a', 'defuse'); // too far
    expect(round().action).toBeNull();
    h.pose('a', { ...pose, x: -11 });
    h.handleMessage('a', { t: 'actionStart', kind: 'defuse' });
    expect(round().action).toMatchObject({ kind: 'defuse', player: 'a' });
    h.handleMessage('a', { t: 'actionCancel' });
    expect(round().action).toBeNull();
    h.actionStart('a', 'defuse');
    advance(1000);
    h.pose('a', { ...pose, x: -20 });
    advance(100);
    expect(round().action).toBeNull();
    h.pose('a', { ...pose, x: -10.5 });
    h.actionStart('a', 'defuse');
    advance(DEFUSE_TIME_MS);
    expect(round()).toMatchObject({ phase: 'post', winner: 1, reason: 'defused' });
    h.stop();
  });

  it('cancels a plant when the planter leaves the site', () => {
    const { h, advance, round, goLive, local } = setup([['a', 1]]);
    goLive();
    h.pose('host', { ...pose, x: 10 });
    h.actionStart('host', 'plant');
    h.pose('host', { ...pose, x: 14.5 }); // inside the 0.75 tolerance
    advance(100);
    expect(round().action).not.toBeNull();
    h.pose('host', { ...pose, x: 20 });
    advance(100);
    expect(round().action).toBeNull();
    expect(local.filter((m) => m.t === 'round').at(-1)).toMatchObject({ round: { action: null } });
    advance(PLANT_TIME_MS);
    expect(round().phase).toBe('live');
    h.stop();
  });

  it('ends the match once a team wins enough rounds', () => {
    const { h, advance, round, conns } = setup([['a', 1]]);
    h.startMatch();
    for (let i = 0; i < BOMB_ROUNDS_TO_WIN; i++) {
      advance(ROUND_PRE_MS);
      if (round().attackers === 0) {
        h.pose('host', { ...pose, x: 10 });
        h.actionStart('host', 'plant');
        advance(PLANT_TIME_MS);
        advance(BOMB_FUSE_MS);
      } else {
        advance(ROUND_TIME_MS);
      }
      expect(round()).toMatchObject({ phase: 'post', winner: 0 });
      advance(ROUND_POST_MS);
    }
    expect(h.lobby.phase).toBe('ended');
    expect(conns.a?.log.find((m) => m.t === 'end')).toEqual({
      t: 'end',
      winner: 0,
      scores: [3, 0],
    });
    h.stop();
  });

  it('plays all rounds and picks the team with more wins', () => {
    const { h, advance, round, conns } = setup([['a', 1]]);
    h.startMatch();
    const attackers: TeamId[] = [];
    for (let i = 0; i < 5; i++) {
      advance(ROUND_PRE_MS);
      attackers.push(round().attackers);
      advance(ROUND_TIME_MS); // defenders win every round
      advance(ROUND_POST_MS);
    }
    expect(attackers).toEqual([0, 1, 0, 1, 0]);
    expect(conns.a?.log.find((m) => m.t === 'end')).toMatchObject({ winner: 1, scores: [2, 3] });
    h.stop();
  });

  it('does not respawn the dead and rejects joins mid-match', () => {
    const { h, advance, info, goLive, down } = setup([
      ['a', 1],
      ['b', 1],
    ]);
    goLive();
    down('host', 'a');
    for (let i = 0; i < 4; i++) h.hit('host', 'a', 30);
    expect(info('a')?.alive).toBe(false);
    advance(10_000);
    expect(info('a')?.alive).toBe(false);
    const late = conn('late');
    h.addConn(late);
    h.handleMessage('late', { t: 'join', name: 'late' });
    expect(late.log[0]).toMatchObject({ t: 'reject' });
    h.stop();
  });
});

describe('knock-down and revive', () => {
  it('downs instead of killing and needs several hits to finish', () => {
    const { h, conns, info, goLive, down, local } = setup([
      ['a', 1],
      ['b', 1],
    ]);
    goLive();
    down('host', 'a');
    expect(info('a')).toMatchObject({ alive: true, downed: true });
    expect(conns.a?.log.filter((m) => m.t === 'damage').at(-1)).toMatchObject({
      hp: DOWNED_HP,
      armor: 0,
      downed: true,
    });
    expect(local.find((m) => m.t === 'downed')).toEqual({
      t: 'downed',
      victim: 'a',
      attacker: 'host',
      bleedMs: BLEED_OUT_MS,
    });
    expect(kills(local)).toHaveLength(0);
    expect(h.bleedOf('a')).toBe(DOWNED_HP);

    // downed players cannot fight, plate, or start actions
    h.handleMessage('a', { t: 'hit', target: 'host', damage: 50 });
    expect(h.armorOf('host')).toBe(100);
    h.handleMessage('a', { t: 'plate' });
    expect(h.platesOf('a')).toBe(2);
    h.actionStart('a', 'plant');
    expect(h.roundState()?.action).toBeNull();

    const hits = Math.ceil(DOWNED_HP / DOWNED_MAX_HIT);
    for (let i = 0; i < hits - 1; i++) h.hit('host', 'a', 120);
    expect(info('a')?.alive).toBe(true);
    expect(h.bleedOf('a')).toBe(DOWNED_HP - (hits - 1) * DOWNED_MAX_HIT);
    h.hit('host', 'a', 120);
    expect(info('a')?.alive).toBe(false);
    expect(info('a')).not.toHaveProperty('downed');
    expect(kills(local).at(-1)).toMatchObject({ victim: 'a', killer: 'host', scores: [0, 0] });
    h.stop();
  });

  it('relays the host-authoritative downed flag in poses', () => {
    const { h, conns, goLive, down } = setup([
      ['a', 1],
      ['b', 1],
    ]);
    goLive();
    down('host', 'a');
    h.handleMessage('a', { t: 'pose', s: { ...pose, downed: false, action: 'plant' } });
    h.handleMessage('b', { t: 'pose', s: { ...pose, downed: true } });
    h.flushPoses();
    const poses = conns.b?.log.filter((m) => m.t === 'poses').at(-1);
    expect(poses).toMatchObject({ poses: { a: { downed: true } } });
    const relayedA = poses?.t === 'poses' ? poses.poses.a : undefined;
    expect(relayedA).not.toHaveProperty('action');
    const toA = conns.a?.log.filter((m) => m.t === 'poses').at(-1);
    expect(toA?.t === 'poses' ? toA.poses.b : undefined).not.toHaveProperty('downed');
    h.stop();
  });

  it('bleeds out and credits the player who downed them', () => {
    const { h, advance, info, goLive, down, local } = setup([
      ['a', 1],
      ['b', 1],
    ]);
    goLive();
    down('host', 'a');
    advance(BLEED_OUT_MS - 1);
    expect(info('a')?.downed).toBe(true);
    advance(1);
    expect(info('a')?.alive).toBe(false);
    expect(kills(local).at(-1)).toMatchObject({ victim: 'a', killer: 'host', headshot: false });
    expect(info('host')?.kills).toBe(1);
    h.stop();
  });

  it('revives a downed teammate and pauses the bleed-out meanwhile', () => {
    const { h, advance, info, goLive, down, local, conns } = setup([
      ['a', 1],
      ['b', 1],
    ]);
    goLive();
    h.pose('a', pose);
    h.pose('b', { ...pose, x: 5 });
    down('host', 'a');
    advance(BLEED_OUT_MS - 2000);
    h.actionStart('b', 'revive', 'a'); // out of range
    expect(local.some((m) => m.t === 'revive')).toBe(false);
    h.actionStart('host', 'revive', 'a'); // enemies cannot revive
    h.pose('b', { ...pose, x: 1.5 });
    h.handleMessage('b', { t: 'actionStart', kind: 'revive', target: 'a' });
    expect(local.filter((m) => m.t === 'revive').at(-1)).toEqual({
      t: 'revive',
      target: 'a',
      reviver: 'b',
      remainingMs: REVIVE_TIME_MS,
    });
    advance(REVIVE_TIME_MS - 1); // past the original bleed-out time
    expect(info('a')?.downed).toBe(true);
    advance(1);
    expect(info('a')).toMatchObject({ alive: true });
    expect(info('a')).not.toHaveProperty('downed');
    expect(h.hpOf('a')).toBe(REVIVE_HP);
    expect(h.armorOf('a')).toBe(0);
    expect(local.find((m) => m.t === 'revived')).toEqual({
      t: 'revived',
      target: 'a',
      reviver: 'b',
      hp: REVIVE_HP,
    });
    expect(conns.a?.log.filter((m) => m.t === 'vitals').at(-1)).toMatchObject({
      hp: REVIVE_HP,
      armor: 0,
    });
    h.stop();
  });

  it('cancels a revive when the reviver moves away and resumes the bleed-out', () => {
    const { h, advance, info, goLive, down, local } = setup([
      ['a', 1],
      ['b', 1],
    ]);
    goLive();
    h.pose('a', pose);
    h.pose('b', { ...pose, x: 1 });
    down('host', 'a');
    advance(BLEED_OUT_MS - 2000);
    h.actionStart('b', 'revive', 'a');
    advance(3000);
    h.pose('b', { ...pose, x: 10 });
    advance(100);
    expect(local.filter((m) => m.t === 'revive').at(-1)).toEqual({
      t: 'revive',
      target: 'a',
      reviver: null,
      remainingMs: 2000,
    });
    expect(info('a')?.downed).toBe(true);
    advance(1999);
    expect(info('a')?.downed).toBe(true);
    advance(1);
    expect(info('a')?.alive).toBe(false);
    h.stop();
  });

  it('kills downed members when their team is eliminated', () => {
    const { h, info, goLive, down, local, round } = setup([
      ['a', 1],
      ['b', 1],
    ]);
    goLive();
    down('host', 'a');
    down('host', 'b');
    expect(info('a')?.alive).toBe(false);
    expect(info('b')?.alive).toBe(false);
    expect(kills(local).map((m) => (m.t === 'kill' ? [m.victim, m.killer] : null))).toEqual([
      ['a', 'host'],
      ['b', 'host'],
    ]);
    expect(round()).toMatchObject({ phase: 'post', winner: 0, reason: 'eliminated' });
    h.stop();
  });

  it('keeps a planted round going after the attackers are eliminated', () => {
    const { h, advance, info, goLive, down, round } = setup([['a', 1]]);
    goLive();
    h.pose('host', { ...pose, x: 10 });
    h.actionStart('host', 'plant');
    advance(PLANT_TIME_MS);
    down('a', 'host');
    expect(info('host')?.alive).toBe(false);
    expect(round().phase).toBe('planted');
    h.pose('a', { ...pose, x: 10 });
    h.actionStart('a', 'defuse');
    advance(DEFUSE_TIME_MS);
    expect(round()).toMatchObject({ winner: 1, reason: 'defused' });
    h.stop();
  });

  it('detonates after the attackers are eliminated, even if the last defender leaves', () => {
    const { h, advance, info, goLive, down, round } = setup([['a', 1]]);
    goLive();
    h.pose('host', { ...pose, x: 10 });
    h.actionStart('host', 'plant');
    advance(PLANT_TIME_MS);
    down('a', 'host');
    expect(info('host')?.alive).toBe(false);
    expect(round()).toMatchObject({ phase: 'planted', wins: [0, 0] });
    h.removeConn('a');
    expect(round()).toMatchObject({ phase: 'planted', wins: [0, 0] });
    advance(BOMB_FUSE_MS - 1);
    expect(round().phase).toBe('planted');
    advance(1);
    expect(round()).toMatchObject({ phase: 'post', winner: 0, reason: 'detonated', wins: [1, 0] });
    h.stop();
  });

  it('gives the round to the defenders when attackers are eliminated before the plant', () => {
    const { h, goLive, down, round } = setup([['a', 1]]);
    goLive();
    down('a', 'host');
    expect(round()).toMatchObject({ phase: 'post', winner: 1, reason: 'eliminated' });
    h.stop();
  });

  it('decides the round when the last defender disconnects', () => {
    const { h, goLive, round } = setup([['a', 1]]);
    goLive();
    h.removeConn('a');
    expect(round()).toMatchObject({ phase: 'post', winner: 0, reason: 'eliminated' });
    h.stop();
  });
});
