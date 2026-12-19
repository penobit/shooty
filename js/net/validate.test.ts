import { describe, expect, it } from 'vitest';
import { cleanName, num, parseClientMsg, parseHostMsg, parseLobby, parsePose } from './validate.ts';

describe('network validation', () => {
  it('validates spectator presentation snapshots without trusting malformed values', () => {
    const view = {
      position: [0.2, -0.3, -0.5],
      rotation: [0, 0.1, 0],
      cameraOffset: [0, 0.1, 0],
      cameraRotation: [0.2, 1, 0],
      fov: 50,
      visible: true,
      ads: 0.7,
      reload: 0.4,
      bolt: 0,
      reloadBolt: true,
      knifeSwing: 0,
      hand: -1,
      grenade: { kind: 'smoke', t: 0.5 },
      grip: { obstacleTopY: 2, gripX: 1, gripZ: 2, dirX: 0, dirZ: -1 },
    };
    const pose = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, weapon: 'ar', view };
    expect(parsePose(pose)?.view).toEqual(view);
    expect(parsePose({ ...pose, view: { ...view, fov: Infinity } })?.view).toBeUndefined();
    expect(parsePose({ ...pose, view: { ...view, position: [0, 1] } })?.view).toBeUndefined();
  });
  it('validates grenade drop, inventory, and pickup messages', () => {
    const drop = { id: 1, kind: 'smoke', count: 2, x: 0, y: 1, z: 2 };
    expect(parseHostMsg({ t: 'grenadeDrops', drops: [drop] })).toEqual({
      t: 'grenadeDrops',
      drops: [drop],
    });
    expect(parseHostMsg({ t: 'grenadeDrops', drops: [{ ...drop, count: 3 }] })).toBeNull();
    expect(
      parseHostMsg({ t: 'grenadeInventory', explosive: 2, secondary: 1, kind: 'flash' }),
    ).not.toBeNull();
    expect(
      parseHostMsg({ t: 'grenadeInventory', explosive: 3, secondary: 1, kind: 'flash' }),
    ).toBeNull();
    expect(parseClientMsg({ t: 'grenadePickup', id: 1, automatic: true })).not.toBeNull();
    expect(parseClientMsg({ t: 'grenadePickup', id: -1, automatic: true })).toBeNull();
  });
  it('cleans names and clamps finite numbers', () => {
    expect(cleanName('  <Ada>\nLovelace  ')).toBe('AdaLovelace');
    expect(cleanName('   ')).toBe('Player');
    expect(cleanName('x'.repeat(20))).toHaveLength(16);
    expect(num(12000)).toBe(10000);
    expect(num(-8, 3)).toBe(-3);
    expect(num(Number.NaN)).toBeNull();
    expect(num('2')).toBeNull();
  });

  it('normalizes pose fields while rejecting malformed coordinates', () => {
    expect(parsePose({ x: 12000, y: 1, z: 2, yaw: 0, pitch: 0, weapon: 'rifle' })).toEqual({
      x: 10000,
      y: 1,
      z: 2,
      yaw: 0,
      pitch: 0,
      moving: false,
      sprinting: false,
      crouched: false,
      prone: false,
      sliding: false,
      weapon: 'rifle',
    });
    expect(parsePose({ x: 0, y: Infinity, z: 0, yaw: 0, pitch: 0, weapon: 'rifle' })).toBeNull();
  });

  it('validates client message variants and optional weapon pose', () => {
    expect(parseClientMsg({ t: 'join', name: '<Pilot>', team: 1 })).toEqual({
      t: 'join',
      name: 'Pilot',
      team: 1,
    });
    expect(parseClientMsg({ t: 'setTeam', team: 2 })).toBeNull();
    expect(
      parseClientMsg({
        t: 'weaponAction',
        revision: 3,
        targetId: null,
        automatic: true,
      }),
    ).toBeNull();
    expect(
      parseClientMsg({
        t: 'pose',
        s: { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, weapon: 'rifle' },
        weapons: { revision: 1, loadout: 'invalid', ammo: [10, 20] },
      }),
    ).toBeNull();
  });

  it('filters invalid lobby players and uses the default map for unknown keys', () => {
    const lobby = parseLobby({
      config: { name: 'Room', maxScore: 30, maxPlayers: 8, map: 'unknown' },
      players: [
        { id: 'p1', name: 'One', team: 0, kills: 1, deaths: 0 },
        { id: 'bad', name: 'Bad', team: 4, kills: 0, deaths: 0 },
      ],
      scores: [1, 0],
      phase: 'playing',
    });
    expect(lobby?.config.map).toBe('downtown');
    expect(lobby?.players.map((player) => player.id)).toEqual(['p1']);
    expect(parseLobby({ config: {}, players: [], scores: [0, 0], phase: 'lobby' })).toBeNull();
  });

  it('rejects malformed host weapon drops and accepts a valid reject message', () => {
    expect(parseHostMsg({ t: 'weaponDrops', drops: [{ id: -1 }] })).toBeNull();
    expect(parseHostMsg({ t: 'reject', reason: 'No room' })).toEqual({
      t: 'reject',
      reason: 'No room',
    });
  });

  it('normalizes optional pose fields and rejects non-objects', () => {
    const base = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, weapon: 'ar' };
    expect(parsePose(base)).not.toHaveProperty('eyeHeight');
    expect(parsePose({ ...base, eyeHeight: 0.1 })).toMatchObject({ eyeHeight: 0.4 });
    expect(parsePose({ ...base, eyeHeight: 'tall' })).not.toHaveProperty('eyeHeight');
    expect(
      parsePose({
        ...base,
        moving: true,
        sprinting: true,
        crouched: true,
        prone: true,
        sliding: true,
      }),
    ).toMatchObject({ moving: true, sprinting: true, crouched: true, prone: true, sliding: true });
    expect(parsePose({ ...base, weapon: '' })).toBeNull();
    expect(parsePose(null)).toBeNull();
  });

  it('validates every client message variant and its edge cases', () => {
    expect(parseClientMsg(null)).toBeNull();
    expect(parseClientMsg({ t: 'unknown' })).toBeNull();
    expect(parseClientMsg({ t: 'join', name: 42 })).toEqual({ t: 'join', name: 'Player' });
    expect(parseClientMsg({ t: 'join', name: 'A', team: 5 })).toEqual({
      t: 'join',
      name: 'A',
    });
    expect(parseClientMsg({ t: 'setTeam', team: 1 })).toEqual({ t: 'setTeam', team: 1 });
    expect(parseClientMsg({ t: 'start' })).toEqual({ t: 'start' });

    const s = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, weapon: 'ar' };
    expect(parseClientMsg({ t: 'pose', s })).toEqual({
      t: 'pose',
      s: expect.objectContaining({ weapon: 'ar' }),
    });
    expect(parseClientMsg({ t: 'pose', s, weapons: null })).toBeNull();
    expect(
      parseClientMsg({
        t: 'pose',
        s,
        weapons: {
          revision: 0,
          loadout: { kit: 'assault', primary: 'ar', secondary: 'pistol' },
          ammo: [1],
        },
      }),
    ).toBeNull();
    expect(
      parseClientMsg({
        t: 'pose',
        s,
        weapons: {
          revision: 0,
          loadout: { kit: 'assault', primary: 'ar', secondary: 'pistol' },
          ammo: [1, 2],
        },
      }),
    ).toEqual({
      t: 'pose',
      s: expect.any(Object),
      weapons: {
        revision: 0,
        loadout: { kit: 'assault', primary: 'ar', secondary: 'pistol' },
        ammo: [1, 2],
      },
    });

    // the buy menu is gone: purchase requests are no longer valid weapon actions
    expect(parseClientMsg({ t: 'weaponAction', revision: 0, purchase: 'pistol' })).toBeNull();
    expect(parseClientMsg({ t: 'weaponAction', revision: 0 })).toBeNull();
    expect(
      parseClientMsg({ t: 'weaponAction', revision: 0, targetId: null, automatic: false }),
    ).toEqual({ t: 'weaponAction', revision: 0, targetId: null, automatic: false });
    expect(
      parseClientMsg({ t: 'weaponAction', revision: 0, targetId: 4, automatic: false }),
    ).toEqual({ t: 'weaponAction', revision: 0, targetId: 4, automatic: false });
    expect(
      parseClientMsg({ t: 'weaponAction', revision: 0, targetId: -1, automatic: false }),
    ).toBeNull();

    const shot = { weapon: 'elites', hand: 'left', ox: 0, oy: 0, oz: 0, dx: 0, dy: 0, dz: 1 };
    expect(parseClientMsg({ t: 'shot', ...shot })).toEqual({ t: 'shot', ...shot });
    expect(parseClientMsg({ t: 'shot', ...shot, weapon: 'pistol' })).toBeNull();
    expect(parseClientMsg({ t: 'shot', ...shot, hand: 'sideways' })).toBeNull();
    expect(parseClientMsg({ t: 'shot', ...shot, hand: undefined, weapon: '' })).toBeNull();
    expect(parseClientMsg({ t: 'shot', ...shot, ox: Infinity })).toBeNull();

    expect(parseClientMsg({ t: 'hit', target: 'bob', damage: 10 })).toEqual({
      t: 'hit',
      target: 'bob',
      damage: 10,
    });
    expect(parseClientMsg({ t: 'hit', target: 'bob', damage: 10, headshot: true })).toEqual({
      t: 'hit',
      target: 'bob',
      damage: 10,
      headshot: true,
    });
    expect(parseClientMsg({ t: 'hit', target: '', damage: 10 })).toBeNull();

    expect(parseClientMsg({ t: 'ping', target: { kind: 'enemy', id: 'bob' } })).toEqual({
      t: 'ping',
      target: { kind: 'enemy', id: 'bob' },
    });
    expect(parseClientMsg({ t: 'ping', target: { kind: 'enemy', id: '' } })).toBeNull();
    expect(parseClientMsg({ t: 'ping', target: { kind: 'place', x: 1, y: 2, z: 3 } })).toEqual({
      t: 'ping',
      target: { kind: 'place', x: 1, y: 2, z: 3 },
    });
    expect(
      parseClientMsg({ t: 'ping', target: { kind: 'place', x: 1, y: Infinity, z: 3 } }),
    ).toBeNull();
    expect(parseClientMsg({ t: 'ping', target: { kind: 'other' } })).toBeNull();
    expect(parseClientMsg({ t: 'ping', target: null })).toBeNull();
  });

  it('validates weapon drops, changes, and respawn loadouts', () => {
    const drop = { id: 1, weapon: 'pistol', ammo: 5, x: 0, y: 0, z: 0, yaw: 0 };
    expect(parseHostMsg({ t: 'weaponDrops', drops: [drop] })).toEqual({
      t: 'weaponDrops',
      drops: [drop],
    });
    expect(parseHostMsg({ t: 'weaponDrops', drops: [{ ...drop, ammo: 999 }] })).toBeNull();
    expect(parseHostMsg({ t: 'weaponDrops', drops: [{ ...drop, weapon: 'knife' }] })).toBeNull();
    expect(parseHostMsg({ t: 'weaponDrops', drops: [{ ...drop, x: 'nope' }] })).toBeNull();
    expect(parseHostMsg({ t: 'weaponDrops', drops: 'x' })).toBeNull();
    expect(parseHostMsg({ t: 'weaponDrops', drops: new Array(129).fill(drop) })).toBeNull();

    const change = {
      slots: ['pistol', 'ar'],
      equipped: 'pistol',
      pickedUp: { weapon: 'pistol', ammo: 5 },
    };
    expect(parseHostMsg({ t: 'weaponAction', revision: 2, change })).toEqual({
      t: 'weaponAction',
      revision: 2,
      change,
    });
    expect(parseHostMsg({ t: 'weaponAction', revision: -1, change })).toBeNull();
    expect(parseHostMsg({ t: 'weaponAction', revision: 1, change: null })).toEqual({
      t: 'weaponAction',
      revision: 1,
      change: null,
    });
    expect(
      parseHostMsg({
        t: 'weaponAction',
        revision: 1,
        change: { slots: [null, null], equipped: 'knife', pickedUp: null },
      }),
    ).toEqual({
      t: 'weaponAction',
      revision: 1,
      change: { slots: [null, null], equipped: 'knife', pickedUp: null },
    });
    expect(parseHostMsg({ t: 'weaponAction', revision: 1, change: { slots: 'x' } })).toBeNull();
    expect(
      parseHostMsg({ t: 'weaponAction', revision: 1, change: { ...change, slots: ['ar', 'ar'] } }),
    ).toBeNull();
    expect(
      parseHostMsg({
        t: 'weaponAction',
        revision: 1,
        change: { ...change, slots: ['pistol', 'pistol'] },
      }),
    ).toBeNull();
    expect(
      parseHostMsg({ t: 'weaponAction', revision: 1, change: { ...change, equipped: 'mp5' } }),
    ).toBeNull();
    expect(
      parseHostMsg({ t: 'weaponAction', revision: 1, change: { ...change, equipped: 'knife' } }),
    ).toBeNull();
    expect(
      parseHostMsg({
        t: 'weaponAction',
        revision: 1,
        change: { ...change, pickedUp: { weapon: 'ar', ammo: 3 } },
      }),
    ).toBeNull();
    expect(
      parseHostMsg({
        t: 'weaponAction',
        revision: 1,
        change: { ...change, pickedUp: { weapon: 'pistol', ammo: 999 } },
      }),
    ).toBeNull();

    const respawn = { t: 'respawn', id: 'bob', x: 1, y: 0, z: 2, yaw: 0, weaponRevision: 0 };
    expect(parseHostMsg(respawn)).toEqual({
      t: 'respawn',
      id: 'bob',
      x: 1,
      y: 0,
      z: 2,
      yaw: 0,
      weaponRevision: 0,
    });
    expect(parseHostMsg({ ...respawn, weaponRevision: -1 })).toMatchObject({ weaponRevision: 0 });
    expect(parseHostMsg({ ...respawn, loadout: ['pistol', 'ar'] })).toMatchObject({
      loadout: ['pistol', 'ar'],
    });
    expect(parseHostMsg({ ...respawn, loadout: ['ar', 'ar'] })).toBeNull();
    expect(parseHostMsg({ ...respawn, loadout: ['pistol', 'pistol'] })).toBeNull();
    expect(parseHostMsg({ ...respawn, loadout: 'x' })).toBeNull();
    expect(parseHostMsg({ ...respawn, x: 'x' })).toBeNull();
  });

  it('parses remaining host messages and rejects malformed shapes', () => {
    expect(parseHostMsg(null)).toBeNull();
    expect(parseHostMsg({ t: 'unknown' })).toBeNull();
    expect(parseHostMsg({ t: 'reject' })).toEqual({ t: 'reject', reason: 'Rejected' });
    expect(parseHostMsg({ t: 'reject', reason: 'x'.repeat(200) })).toEqual({
      t: 'reject',
      reason: 'x'.repeat(100),
    });
    expect(parseHostMsg({ t: 'start' })).toEqual({ t: 'start' });

    const lobby = {
      config: {
        name: 'Arena',
        mode: 'tdm',
        maxScore: 30,
        maxPlayers: 8,
        map: 'foundry',
        camera: 'free',
      },
      players: [],
      scores: [0, 0] as [number, number],
      phase: 'lobby' as const,
    };
    expect(parseHostMsg({ t: 'welcome', you: 'bob', lobby })).toEqual({
      t: 'welcome',
      you: 'bob',
      lobby,
    });
    expect(parseHostMsg({ t: 'welcome', you: '', lobby })).toBeNull();
    expect(parseHostMsg({ t: 'welcome', you: 'bob', lobby: null })).toBeNull();
    expect(parseHostMsg({ t: 'lobby', lobby })).toEqual({ t: 'lobby', lobby });
    expect(parseHostMsg({ t: 'lobby', lobby: null })).toBeNull();

    const pose = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, weapon: 'ar' };
    expect(parseHostMsg({ t: 'poses', poses: { bob: pose } })).toMatchObject({
      t: 'poses',
      poses: { bob: expect.any(Object) },
    });
    expect(parseHostMsg({ t: 'poses', poses: { bob: null } })).toEqual({ t: 'poses', poses: {} });
    expect(parseHostMsg({ t: 'poses', poses: { ['x'.repeat(65)]: pose } })).toEqual({
      t: 'poses',
      poses: {},
    });
    expect(parseHostMsg({ t: 'poses', poses: null })).toBeNull();

    const shot = {
      t: 'shot',
      id: 'bob',
      weapon: 'pistol',
      ox: 0,
      oy: 0,
      oz: 0,
      dx: 0,
      dy: 0,
      dz: 1,
    };
    expect(parseHostMsg(shot)).toEqual(shot);
    expect(parseHostMsg({ ...shot, id: '' })).toBeNull();
    expect(parseHostMsg({ ...shot, dx: Infinity })).toBeNull();

    expect(
      parseHostMsg({ t: 'damage', target: 'bob', attacker: 'a', hp: 50, zoneKill: true }),
    ).toEqual({ t: 'damage', target: 'bob', attacker: 'a', hp: 50, zoneKill: true });
    expect(parseHostMsg({ t: 'damage', target: '', attacker: 'a', hp: 50 })).toBeNull();
    expect(parseHostMsg({ t: 'kill', victim: 'bob', killer: 'a', scores: [1, 0] })).toEqual({
      t: 'kill',
      victim: 'bob',
      killer: 'a',
      scores: [1, 0],
      weapon: null,
      headshot: false,
    });
    expect(parseHostMsg({ t: 'kill', victim: '', killer: 'a', scores: [1, 0] })).toBeNull();
    expect(
      parseHostMsg({
        t: 'kill',
        victim: 'bob',
        killer: 'a',
        scores: [1, 0],
        weapon: 'ar',
        headshot: true,
      }),
    ).toEqual({
      t: 'kill',
      victim: 'bob',
      killer: 'a',
      scores: [1, 0],
      weapon: 'ar',
      headshot: true,
    });
    expect(
      parseHostMsg({ t: 'ping', player: 'bob', target: { kind: 'place', x: 1, y: 0, z: 2 } }),
    ).toMatchObject({ t: 'ping', player: 'bob' });
    expect(
      parseHostMsg({ t: 'ping', player: '', target: { kind: 'place', x: 1, y: 0, z: 2 } }),
    ).toBeNull();
    expect(parseHostMsg({ t: 'ping', player: 'bob', target: null })).toBeNull();
    expect(parseHostMsg({ t: 'end', winner: 1, scores: [0, 5] })).toEqual({
      t: 'end',
      winner: 1,
      scores: [0, 5],
    });
    expect(parseHostMsg({ t: 'end', winner: 2, scores: [0, 5] })).toBeNull();
    expect(parseHostMsg({ t: 'end', winner: 0, scores: 'x' })).toBeNull();
    expect(parseHostMsg({ t: 'end', winner: 0, scores: [0, Infinity] })).toBeNull();
  });

  it('covers lobby parsing fallbacks and size limits', () => {
    expect(parseLobby(null)).toBeNull();
    expect(parseLobby({ config: {}, players: [] })).toBeNull();
    expect(parseLobby({ config: {}, players: {}, scores: [0, 0], phase: 'lobby' })).toBeNull();
    expect(parseLobby({ config: {}, players: [], scores: 'x', phase: 'lobby' })).toBeNull();
    expect(parseLobby({ config: {}, players: [], scores: [0, 0], phase: 'bad' })).toBeNull();
    expect(parseLobby({ config: {}, players: [], scores: [0, 0], phase: 'lobby' })).toBeNull();
    expect(
      parseLobby({ config: { maxScore: 30 }, players: [], scores: [0, 0], phase: 'lobby' }),
    ).toBeNull();
    expect(
      parseLobby({
        config: { maxScore: 30, maxPlayers: 8, name: 42, map: 'bad' },
        players: [],
        scores: [0, 0],
        phase: 'ended',
      }),
    ).toEqual({
      config: {
        name: 'Room',
        mode: 'tdm',
        maxScore: 30,
        maxPlayers: 8,
        map: 'downtown',
        camera: 'free',
      },
      players: [],
      scores: [0, 0],
      phase: 'ended',
    });
    const players = Array.from({ length: 65 }, (_, i) => ({
      id: `p${i}`,
      name: `P${i}`,
      team: 0,
      kills: 0,
      deaths: 0,
      alive: i !== 0,
    }));
    expect(
      parseLobby({
        config: { maxScore: 30, maxPlayers: 8 },
        players,
        scores: [0, 0],
        phase: 'playing',
      }),
    ).toMatchObject({
      players: expect.arrayContaining([expect.objectContaining({ alive: false })]),
    });
    expect(
      parseLobby({
        config: { maxScore: 30, maxPlayers: 8 },
        players,
        scores: [0, 0],
        phase: 'playing',
      })?.players,
    ).toHaveLength(64);
    expect(
      parseLobby({
        config: { maxScore: 30, maxPlayers: 8 },
        players: [null, { id: '', name: 'X', team: 0, kills: 0, deaths: 0 }],
        scores: [0, 0],
        phase: 'lobby',
      })?.players,
    ).toEqual([]);
  });
});

it('validates the optional traversal pose field', () => {
  const base = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, weapon: 'rifle' };
  expect(parsePose({ ...base, traversal: { kind: 'climb', t: 0.5 } })?.traversal).toEqual({
    kind: 'climb',
    t: 0.5,
  });
  expect(parsePose({ ...base, traversal: { kind: 'window', t: 9 } })?.traversal?.t).toBe(1);
  expect(parsePose({ ...base, traversal: { kind: 'vault', t: -3 } })?.traversal?.t).toBe(0);
  for (const bad of [
    { kind: 'fly', t: 0.5 },
    { kind: 'vault', t: NaN },
    { kind: 'vault' },
    'vault',
    null,
  ]) {
    const parsed = parsePose({ ...base, traversal: bad });
    expect(parsed).not.toBeNull();
    expect(parsed).not.toHaveProperty('traversal');
  }
  expect(parsePose(base)).not.toHaveProperty('traversal');
});
