import { describe, expect, it } from 'vitest';
import type { RoundState } from './protocol.ts';
import {
  parseClientMsg,
  parseHostMsg,
  parseLobby,
  parsePose,
  parseRoundState,
} from './validate.ts';

const round: RoundState = {
  round: 1,
  attackers: 0,
  phase: 'planted',
  remainingMs: 5000,
  wins: [0, 1],
  sites: [
    { id: 'A', x: 1, z: 2, radius: 4 },
    { id: 'B', x: -1, z: -2, radius: 3 },
  ],
  bomb: { site: 'A', x: 1, y: 0, z: 2 },
  action: { kind: 'defuse', player: 'p2', remainingMs: 3000 },
  winner: null,
  reason: null,
};

describe('game mode message validation', () => {
  it('parses hold action, cancel, and plate client messages', () => {
    expect(parseClientMsg({ t: 'actionStart', kind: 'plant' })).toEqual({
      t: 'actionStart',
      kind: 'plant',
    });
    expect(parseClientMsg({ t: 'actionStart', kind: 'defuse', target: 'x' })).toEqual({
      t: 'actionStart',
      kind: 'defuse',
    });
    expect(parseClientMsg({ t: 'actionStart', kind: 'revive', target: 'p1' })).toEqual({
      t: 'actionStart',
      kind: 'revive',
      target: 'p1',
    });
    expect(parseClientMsg({ t: 'actionStart', kind: 'revive' })).toBeNull();
    expect(parseClientMsg({ t: 'actionStart', kind: 'revive', target: '' })).toBeNull();
    expect(parseClientMsg({ t: 'actionStart', kind: 'dance' })).toBeNull();
    expect(parseClientMsg({ t: 'actionCancel', extra: 1 })).toEqual({ t: 'actionCancel' });
    expect(parseClientMsg({ t: 'plate' })).toEqual({ t: 'plate' });
  });

  it('keeps downed and action pose flags only when valid', () => {
    const base = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, weapon: 'ar' };
    expect(parsePose({ ...base, downed: true, action: 'revive' })).toMatchObject({
      downed: true,
      action: 'revive',
    });
    const plain = parsePose({ ...base, downed: 'yes', action: 'jump' });
    expect(plain).not.toHaveProperty('downed');
    expect(plain).not.toHaveProperty('action');
  });

  it('parses damage armor fields and vitals', () => {
    expect(
      parseHostMsg({
        t: 'damage',
        target: 'a',
        attacker: 'b',
        hp: 80,
        zoneKill: false,
        armor: 0,
        armorBroke: true,
        downed: true,
      }),
    ).toEqual({
      t: 'damage',
      target: 'a',
      attacker: 'b',
      hp: 80,
      zoneKill: false,
      armor: 0,
      armorBroke: true,
      downed: true,
    });
    expect(parseHostMsg({ t: 'damage', target: 'a', attacker: 'b', hp: 80 })).toEqual({
      t: 'damage',
      target: 'a',
      attacker: 'b',
      hp: 80,
      zoneKill: false,
    });
    expect(parseHostMsg({ t: 'vitals', hp: 40.5, armor: 50, plates: 1.7 })).toEqual({
      t: 'vitals',
      hp: 40.5,
      armor: 50,
      plates: 1,
    });
    expect(parseHostMsg({ t: 'vitals', hp: 40, armor: 'x', plates: 1 })).toBeNull();
  });

  it('parses downed, revive, and revived messages', () => {
    expect(parseHostMsg({ t: 'downed', victim: 'a', attacker: 'b', bleedMs: 30000 })).toEqual({
      t: 'downed',
      victim: 'a',
      attacker: 'b',
      bleedMs: 30000,
    });
    expect(parseHostMsg({ t: 'downed', victim: 'a', bleedMs: 1 })).toBeNull();
    expect(parseHostMsg({ t: 'revive', target: 'a', reviver: 'c', remainingMs: 5000 })).toEqual({
      t: 'revive',
      target: 'a',
      reviver: 'c',
      remainingMs: 5000,
    });
    expect(parseHostMsg({ t: 'revive', target: 'a', reviver: null, remainingMs: 1 })).toEqual({
      t: 'revive',
      target: 'a',
      reviver: null,
      remainingMs: 1,
    });
    expect(parseHostMsg({ t: 'revive', target: 'a', reviver: 5, remainingMs: 1 })).toBeNull();
    expect(parseHostMsg({ t: 'revived', target: 'a', reviver: 'c', hp: 50 })).toEqual({
      t: 'revived',
      target: 'a',
      reviver: 'c',
      hp: 50,
    });
    expect(parseHostMsg({ t: 'revived', target: 'a', hp: 50 })).toBeNull();
  });

  it('parses round state and rejects malformed rounds', () => {
    expect(parseHostMsg({ t: 'round', round })).toEqual({ t: 'round', round });
    const post = { ...round, phase: 'post', winner: 1, reason: 'defused', action: null };
    expect(parseRoundState(post)).toEqual(post);
    expect(parseRoundState({ ...round, phase: 'nope' })).toBeNull();
    expect(parseRoundState({ ...round, attackers: 3 })).toBeNull();
    expect(parseRoundState({ ...round, sites: [{ id: 'C', x: 0, z: 0, radius: 1 }] })).toBeNull();
    expect(parseRoundState({ ...round, sites: [{ id: 'A', x: 0, z: 0, radius: 0 }] })).toBeNull();
    expect(parseRoundState({ ...round, bomb: { site: 'A', x: 0, y: 'x', z: 0 } })).toBeNull();
    expect(parseRoundState({ ...round, action: { kind: 'revive', player: 'p' } })).toBeNull();
    expect(parseRoundState({ ...round, winner: 7 })).toBeNull();
    expect(parseRoundState({ ...round, reason: 'bogus' })).toMatchObject({ reason: null });
    expect(parseHostMsg({ t: 'round', round: null })).toBeNull();
  });

  it('parses the ffa winner id and lobby mode/round/downed fields', () => {
    expect(parseHostMsg({ t: 'end', winner: 1, scores: [0, 0], winnerId: 'p3' })).toEqual({
      t: 'end',
      winner: 1,
      scores: [0, 0],
      winnerId: 'p3',
    });
    expect(parseHostMsg({ t: 'end', winner: 0, scores: [3, 1] })).toEqual({
      t: 'end',
      winner: 0,
      scores: [3, 1],
    });
    const lobby = parseLobby({
      config: { name: 'R', mode: 'bomb', maxScore: 5, maxPlayers: 8, map: 'foundry' },
      players: [{ id: 'p', name: 'P', team: 1, kills: 0, deaths: 0, alive: true, downed: true }],
      scores: [0, 1],
      phase: 'playing',
      round,
    });
    expect(lobby?.config.mode).toBe('bomb');
    expect(lobby?.round).toEqual(round);
    expect(lobby?.players[0]?.downed).toBe(true);
    const fallback = parseLobby({
      config: { name: 'R', mode: 'ctf', maxScore: 5, maxPlayers: 8 },
      players: [],
      scores: [0, 0],
      phase: 'lobby',
      round: { bogus: true },
    });
    expect(fallback?.config.mode).toBe('tdm');
    expect(fallback).not.toHaveProperty('round');
  });
});
