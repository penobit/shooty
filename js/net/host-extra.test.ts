import { afterEach, expect, it, vi } from 'vitest';
import { getPoseEyeY, Host } from './host.ts';
import type { HostConn } from './host.ts';
import type { HostMsg, PoseState, RoomConfig } from './protocol.ts';
import { KNIFE_SLASH, KNIFE_STAB } from '../weapons/melee.ts';
import { MAX_PLAYERS, RESPAWN_SECONDS } from './protocol.ts';
import { DEFAULT_MAP } from '../maps/definitions.ts';

type MockConn = HostConn & {
  log: HostMsg[];
  send: ReturnType<typeof vi.fn>;
  close: ReturnType<typeof vi.fn>;
};

function conn(id: string): MockConn {
  const log: HostMsg[] = [];
  const send = vi.fn((m: HostMsg) => {
    log.push(m);
  });
  return { id, log, send, close: vi.fn() } as MockConn;
}

function makeHost(
  opts: {
    id?: string;
    maxScore?: number;
    maxPlayers?: number;
    mode?: RoomConfig['mode'];
    options?: ConstructorParameters<typeof Host>[3];
  } = {},
): Host {
  return new Host(
    opts.id ?? 'host',
    'Host',
    {
      name: 'Room',
      mode: opts.mode ?? 'tdm',
      maxScore: opts.maxScore ?? 5,
      maxPlayers: opts.maxPlayers ?? 8,
      map: 'foundry',
      camera: 'free',
    },
    { manualPoseFlush: true, ...opts.options },
  );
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

/** Strips armor so legacy hp assertions stay simple. */
function noArmor(h: Host, ...ids: string[]): void {
  const players = (h as unknown as { players: Map<string, { armor: number }> }).players;
  for (const id of ids) {
    const p = players.get(id);
    if (p) p.armor = 0;
  }
}

function join(h: Host, c: ReturnType<typeof conn>, team?: 0 | 1): void {
  h.addConn(c);
  h.handleMessage(c.id, { t: 'join', name: c.id, ...(team === undefined ? {} : { team }) });
  h.setReady(c.id, true);
}

afterEach(() => {
  vi.useRealTimers();
});

it('manages pending, duplicate, full, in-progress, and dropped connections', () => {
  vi.useFakeTimers();
  const hostId = 'host';
  const h = makeHost({ id: hostId, maxPlayers: 2 });

  const a = conn('a');
  h.addConn(a);
  h.addConn(a);
  expect(a.close.mock.calls).toHaveLength(1);

  const self = conn(hostId);
  h.addConn(self);
  expect(self.close.mock.calls).toHaveLength(1);

  h.removeConn('a');
  const timed = conn('timed');
  h.addConn(timed);
  vi.advanceTimersByTime(10000);
  expect(timed.close.mock.calls).toHaveLength(1);
  h.handleMessage('timed', { t: 'join', name: 'Late' });

  const b = conn('b');
  join(h, b);
  expect(b.log[0]).toMatchObject({ t: 'welcome' });

  const c = conn('c');
  h.addConn(c);
  h.handleMessage('c', { t: 'join', name: 'C', team: 0 });
  expect(c.log[0]).toMatchObject({ t: 'reject', reason: 'Room is full' });
  vi.advanceTimersByTime(200);
  expect(c.close.mock.calls.length).toBeGreaterThan(0);

  h.stop();
  const stopped = conn('stopped');
  h.addConn(stopped);
  expect(stopped.close.mock.calls.length).toBeGreaterThan(0);
  h.stop();

  const h2 = makeHost();
  const pending = conn('pending');
  h2.addConn(pending);
  h2.removeConn('pending');
  h2.removeConn('missing');
  const active = conn('active');
  join(h2, active);
  h2.removeConn('active');
  expect(h2.lobby.players.map((p) => p.id)).not.toContain('active');
  const kept = conn('kept');
  h2.addConn(kept);
  h2.stop();
  expect(kept.close.mock.calls.length).toBeGreaterThan(0);

  const h3 = makeHost({ maxPlayers: 4 });
  join(h3, conn('guest'));
  h3.startMatch();
  const late = conn('late');
  h3.addConn(late);
  h3.handleMessage('late', { t: 'join', name: 'Late' });
  expect(late.log[0]).toMatchObject({ t: 'reject', reason: 'Match already in progress' });
  vi.advanceTimersByTime(200);
  expect(late.close.mock.calls.length).toBeGreaterThan(0);
  h3.stop();
});

it('normalizes room config, eye heights, direct joins, and single-player pose flush', () => {
  const h = new Host(
    'host',
    'Host',
    {
      name: '',
      mode: 'nope' as RoomConfig['mode'],
      maxScore: 0,
      maxPlayers: 0,
      map: 'nope' as RoomConfig['map'],
      camera: 'free',
    },
    { manualPoseFlush: true },
  );
  expect(h.lobby.config).toEqual({
    name: 'Room',
    mode: 'tdm',
    maxScore: 1,
    maxPlayers: MAX_PLAYERS,
    map: DEFAULT_MAP,
    camera: 'free',
    visibility: 'public',
  });
  expect(getPoseEyeY({ ...pose, eyeHeight: 1.7 })).toBe(1.7);
  expect(getPoseEyeY({ ...pose, prone: true })).toBe(0.52);
  expect(getPoseEyeY({ ...pose, crouched: true })).toBe(1.05);
  expect(getPoseEyeY(pose)).toBe(1.6);

  const direct = conn('direct');
  (h as unknown as { handleJoin(c: HostConn, m: unknown): void }).handleJoin(direct, {
    t: 'join',
    name: 'Direct',
  });
  expect(direct.log[0]).toMatchObject({ t: 'welcome' });

  h.startMatch();
  h.pose('host', pose);
  h.flushPoses();
  h.stop();
});

it('falls back to a zero spawn when randomness is unusable', () => {
  const h = makeHost({ options: { random: () => Number.NaN } });
  join(h, conn('guest'));
  const respawns: HostMsg[] = [];
  h.events.on('respawn', (m) => respawns.push(m));
  h.startMatch();
  expect(respawns[0]).toMatchObject({ x: 0, y: 0, z: 0, yaw: 0 });
  h.stop();
});

it('balances teams and only changes teams in the lobby', () => {
  const h = makeHost({ maxPlayers: 8 });
  const ids = ['a', 'b', 'c', 'd'] as const;
  for (const id of ids) join(h, conn(id), 0);

  h.setTeam('missing', 0);
  h.setTeam('host', 1);
  expect(h.lobby.players.find((p) => p.id === 'host')?.team).toBe(1);
  h.setTeam('b', 1);
  expect(h.lobby.players.find((p) => p.id === 'b')?.team).toBe(0);
  h.setTeam('host', 1);

  h.startMatch();
  h.setTeam('host', 0);
  expect(h.lobby.players.find((p) => p.id === 'host')?.team).toBe(1);
  h.stop();
});

it('routes every player message type and ignores malformed or stopped input', () => {
  const h = makeHost();
  const a = conn('a');
  const b = conn('b');
  join(h, a);
  join(h, b);
  h.handleMessage('a', { t: 'setTeam', team: 1 });
  h.handleMessage('a', { t: 'pose', s: pose });
  h.handleMessage('a', { t: 'weaponAction', revision: 0, targetId: null, automatic: false });
  h.handleMessage('a', { t: 'shot', weapon: 'pistol', ox: 0, oy: 0, oz: 0, dx: 0, dy: 0, dz: 1 });
  h.handleMessage('a', { t: 'hit', target: 'host', damage: 5 });
  h.handleMessage('a', { t: 'ping', target: { kind: 'place', x: 1, y: 0, z: 1 } });
  h.handleMessage('a', { t: 'join', name: 'Again' });
  h.handleMessage('a', { t: 'start' });
  h.handleMessage('unknown', { t: 'bogus' });
  h.handleMessage('unknown', { t: 'join', name: 'Nobody' });

  h.startMatch();
  h.handleMessage('a', { t: 'setTeam', team: 0 });
  h.handleMessage('a', { t: 'pose', s: pose });
  h.handleMessage('a', { t: 'weaponAction', revision: 0, targetId: null, automatic: false });
  h.handleMessage('a', { t: 'shot', weapon: 'pistol', ox: 0, oy: 0, oz: 0, dx: 0, dy: 0, dz: 1 });
  h.handleMessage('a', { t: 'hit', target: 'host', damage: 5 });
  h.handleMessage('a', { t: 'ping', target: { kind: 'place', x: 1, y: 0, z: 1 } });
  h.handleMessage('a', { t: 'start' });
  h.stop();
  h.handleMessage('a', { t: 'setTeam', team: 0 });

  vi.useFakeTimers();
  const ticking = new Host(
    'tick',
    'Tick',
    { name: 'Tick', mode: 'tdm', maxScore: 5, maxPlayers: 4, map: 'foundry', camera: 'free' },
    {},
  );
  vi.advanceTimersByTime(150);
  ticking.stop();
});

it('tracks pose inventories, drop ownership, and weapon action edge cases', () => {
  vi.useFakeTimers();
  const hostId = 'host';
  const h = makeHost({
    id: hostId,
    maxScore: 99,
    options: {
      now: () => 1000,
      spawnLoadout: () => ['pistol', 'ar'],
      placeWeaponDrop: () => ({ x: 0, y: 0, z: 0, yaw: 0 }),
    },
  });
  const rival = conn('rival');
  join(h, rival, 1);
  h.startMatch();

  h.pose(hostId, pose, {
    revision: 0,
    loadout: { kit: 'assault', primary: 'ar', secondary: 'pistol' },
    ammo: [10, 20],
  });
  h.weaponAction(hostId, 0, { targetId: null, automatic: false });

  h.pose(hostId, { ...pose, x: 50 });
  h.pose(
    hostId,
    { ...pose, weapon: 'knife' },
    { revision: 1, loadout: { kit: 'assault', primary: 'ar', secondary: 'pistol' }, ammo: [0, 35] },
  );
  h.pose(
    hostId,
    { ...pose, weapon: 'sniper' },
    { revision: 1, loadout: { kit: 'assault', primary: 'ar', secondary: 'pistol' }, ammo: [0, 35] },
  );
  h.weaponAction(hostId, 1, { targetId: null, automatic: false });

  h.pose(
    hostId,
    { ...pose, weapon: 'ar' },
    { revision: 1, loadout: { kit: 'assault', primary: 'ar', secondary: 'pistol' }, ammo: [0, 35] },
  );
  h.weaponAction(hostId, 1, { targetId: null, automatic: false });
  h.weaponAction(hostId, 2, { targetId: null, automatic: false });
  h.weaponAction(hostId, 2, { targetId: null, automatic: true });
  h.weaponAction('missing', 0, { targetId: null, automatic: false });
  h.weaponAction(hostId, 99, { targetId: null, automatic: false });

  h.pose(
    hostId,
    { ...pose, weapon: 'pistol' },
    { revision: 2, loadout: { kit: 'assault', primary: 'ar', secondary: 'pistol' }, ammo: [0, 0] },
  );
  h.weaponAction(hostId, 2, { targetId: 999, automatic: false });
  h.weaponAction(hostId, 2, { targetId: 1, automatic: true });

  h.pose('rival', pose, {
    revision: 0,
    loadout: { kit: 'assault', primary: 'ar', secondary: 'pistol' },
    ammo: [5, 5],
  });
  h.weaponAction('rival', 0, { targetId: null, automatic: false });
  h.weaponAction(hostId, 3, { targetId: 3, automatic: true });
  h.weaponAction(hostId, 3, { targetId: 2, automatic: true });
  h.pose(hostId, { ...pose, x: 50 });
  h.weaponAction(hostId, 3, { targetId: 2, automatic: true });
  h.pose(hostId, pose);
  h.weaponAction(hostId, 3, { targetId: 2, automatic: true });
  h.weaponAction(hostId, 4, { targetId: null, automatic: false });
  h.weaponAction(hostId, 5, { targetId: null, automatic: true });

  const drops = (h as unknown as { weaponDrops: Map<number, unknown> }).weaponDrops;
  drops.clear();
  for (let i = 0; i < 128; i++) drops.set(10000 + i, { id: 10000 + i });
  h.weaponAction(hostId, 5, { targetId: null, automatic: false });
  expect(drops.size).toBe(128);
  expect(drops.has(10000)).toBe(false);
  h.removeConn('rival');
  h.stop();
});

it('rejects invisible or untargeted drops and defaults to line-of-sight targeting', () => {
  const hidden = makeHost({ options: { isWeaponDropVisible: () => false } });
  const hider = conn('hider');
  join(hidden, hider, 1);
  hidden.startMatch();
  hidden.pose('host', pose, {
    revision: 0,
    loadout: { kit: 'assault', primary: 'ar', secondary: 'pistol' },
    ammo: [10, 20],
  });
  hidden.weaponAction('host', 0, { targetId: null, automatic: false });
  hidden.weaponAction('host', 1, { targetId: 1, automatic: false });
  hidden.stop();

  const untargeted = makeHost({ options: { isWeaponDropTargeted: () => false } });
  const guest = conn('guest');
  join(untargeted, guest, 1);
  untargeted.startMatch();
  untargeted.pose('host', pose, {
    revision: 0,
    loadout: { kit: 'assault', primary: 'ar', secondary: 'pistol' },
    ammo: [10, 20],
  });
  untargeted.weaponAction('host', 0, { targetId: null, automatic: false });
  untargeted.weaponAction('host', 1, { targetId: 1, automatic: false });
  untargeted.stop();

  const defaultTargeting = makeHost();
  const foe = conn('foe');
  join(defaultTargeting, foe, 1);
  defaultTargeting.startMatch();
  defaultTargeting.pose('host', pose, {
    revision: 0,
    loadout: { kit: 'assault', primary: 'ar', secondary: 'pistol' },
    ammo: [10, 20],
  });
  defaultTargeting.weaponAction('host', 0, { targetId: null, automatic: false });
  defaultTargeting.pose('host', { ...pose, x: 100, z: 100 });
  defaultTargeting.weaponAction('host', 1, { targetId: 1, automatic: false });
  defaultTargeting.pose('host', { ...pose, pitch: -0.6 });
  defaultTargeting.weaponAction('host', 1, { targetId: 1, automatic: false });
  defaultTargeting.stop();
});

it('validates shots, hits, knife range, kills, respawns, and pings', () => {
  vi.useFakeTimers();
  const hostId = 'host';
  const h = makeHost({ id: hostId, maxScore: 99 });
  const a = conn('a');
  const b = conn('b');
  join(h, a, 1);
  join(h, b, 1);

  h.shot(hostId, { weapon: 'pistol', ox: 0, oy: 0, oz: 0, dx: 0, dy: 0, dz: 1 });
  h.hit(hostId, 'a', 10);
  h.ping(hostId, { kind: 'place', x: 0, y: 0, z: 0 });
  h.flushPoses();

  h.startMatch();
  noArmor(h, 'a', 'b');
  h.flushPoses();
  h.shot(hostId, { weapon: 'pistol', hand: 'left', ox: 0, oy: 0, oz: 0, dx: 0, dy: 0, dz: 1 });
  expect(a.log.some((m) => m.t === 'shot' && m.hand === 'left')).toBe(true);
  h.shot('a', { weapon: 'pistol', ox: 0, oy: 0, oz: 0, dx: 0, dy: 0, dz: 1 });
  h.shot('missing', { weapon: 'pistol', ox: 0, oy: 0, oz: 0, dx: 0, dy: 0, dz: 1 });

  h.hit(hostId, 'missing', 10);
  h.hit('missing', 'a', 10);
  h.hit(hostId, hostId, 10);
  h.hit('a', 'b', 10);
  h.hit(hostId, 'b', 10);
  h.hit(hostId, 'a', 0);
  h.hit(hostId, 'a', Infinity);

  h.pose(hostId, pose, {
    revision: 0,
    loadout: { kit: 'assault', primary: 'ar', secondary: 'pistol' },
    ammo: [10, 20],
  });
  h.pose(
    hostId,
    { ...pose, weapon: 'knife' },
    {
      revision: 0,
      loadout: { kit: 'assault', primary: 'ar', secondary: 'pistol' },
      ammo: [10, 20],
    },
  );
  h.pose('a', { ...pose, z: -1 });
  h.hit(hostId, 'a', KNIFE_SLASH.damage);
  expect(h.hpOf('a')).toBe(45);
  h.hit(hostId, 'b', KNIFE_STAB.damage);
  h.pose('b', { ...pose, z: -1 });
  h.hit(hostId, 'b', KNIFE_STAB.damage);
  expect(h.hpOf('b')).toBe(0);
  h.hit(hostId, 'a', KNIFE_STAB.damage + 1);
  h.pose('a', { ...pose, y: 5, z: -1 });
  h.hit(hostId, 'a', KNIFE_SLASH.damage);
  h.pose('a', { ...pose, x: 100, z: -1 });
  h.hit(hostId, 'a', KNIFE_SLASH.damage);

  h.pose(hostId, pose, {
    revision: 1,
    loadout: { kit: 'assault', primary: 'ar', secondary: 'pistol' },
    ammo: [10, 20],
  });
  h.pose(
    'a',
    { ...pose, z: -1 },
    { revision: 0, loadout: { kit: 'assault', primary: 'ar', secondary: 'pistol' }, ammo: [5, 10] },
  );
  h.pose('b', { ...pose, z: -1 });
  h.removeConn('b');
  h.ping(hostId, { kind: 'enemy', id: 'a' });
  h.ping(hostId, { kind: 'enemy', id: 'b' });
  h.ping(hostId, { kind: 'enemy', id: 'missing' });
  h.ping(hostId, { kind: 'place', x: 1000, y: 0, z: 0 });
  h.ping('missing', { kind: 'place', x: 0, y: 0, z: 0 });
  h.ping('a', { kind: 'place', x: 0, y: 0, z: 0 });
  h.ping(hostId, { kind: 'enemy', id: 'b' });

  h.flushPoses();
  expect(a.log.some((m) => m.t === 'poses')).toBe(true);

  h.hit(hostId, 'a', 120);
  expect(h.hpOf('a')).toBe(0);
  expect(h.lobby.players.find((p) => p.id === 'a')?.alive).toBe(false);
  const victimDrop = a.log.filter((m) => m.t === 'weaponDrops').at(-1);
  expect(victimDrop).toBeDefined();
  h.ping('b', { kind: 'place', x: 0, y: 0, z: 0 });

  const pings = conn('pings');
  join(h, pings, 1);
  h.ping(hostId, { kind: 'enemy', id: 'pings' });
  h.ping('pings', { kind: 'place', x: 0, y: 0, z: 0 });
  vi.advanceTimersByTime(RESPAWN_SECONDS * 1000);
  expect(h.lobby.players.find((p) => p.id === 'a')?.alive).toBe(true);
  h.stop();
});

it('reports the killing weapon and headshot state in kill messages', () => {
  const h = makeHost({ maxScore: 99 });
  const a = conn('a');
  join(h, a, 1);
  h.startMatch();
  noArmor(h, 'a');
  h.pose(
    'host',
    { ...pose, weapon: 'ar' },
    {
      revision: 0,
      loadout: { kit: 'assault', primary: 'ar', secondary: 'pistol' },
      ammo: [12, 30],
    },
  );
  h.pose('a', { ...pose, z: -1 });
  h.hit('host', 'a', 120, true);
  const kill = a.log.filter((m) => m.t === 'kill').at(-1);
  expect(kill).toMatchObject({
    t: 'kill',
    killer: 'host',
    victim: 'a',
    weapon: 'ar',
    headshot: true,
  });
  h.stop();
});

it('rate limits hits per second', () => {
  vi.useFakeTimers();
  const h = makeHost({ maxScore: 99, options: { now: () => 0 } });
  const a = conn('a');
  join(h, a, 1);
  h.startMatch();
  noArmor(h, 'a');
  h.pose('host', pose, {
    revision: 0,
    loadout: { kit: 'assault', primary: 'ar', secondary: 'pistol' },
    ammo: [10, 20],
  });
  h.pose('a', { ...pose, z: -1 });
  for (let i = 0; i < 20; i++) h.hit('host', 'a', 1);
  expect(h.hpOf('a')).toBe(80);
  h.hit('host', 'a', 1);
  expect(h.hpOf('a')).toBe(80);
  h.stop();
});

it('ends the match at the score limit and emits every local event', () => {
  vi.useFakeTimers();
  const hostId = 'host';
  const h = makeHost({ id: hostId, maxScore: 1 });
  const a = conn('a');
  join(h, a, 1);
  h.startMatch();
  h.startMatch();
  noArmor(h, 'a');
  h.pose(hostId, pose, {
    revision: 0,
    loadout: { kit: 'assault', primary: 'ar', secondary: 'pistol' },
    ammo: [10, 20],
  });
  h.pose(
    'a',
    { ...pose, z: -1 },
    {
      revision: 0,
      loadout: { kit: 'engineer', primary: 'mp5', secondary: 'pistol' },
      ammo: [5, 10],
    },
  );

  const local: HostMsg[] = [];
  h.events.on('start', () => local.push({ t: 'start' }));
  h.events.on('respawn', (m) => local.push(m));
  h.events.on('shot', (m) => local.push(m));
  h.events.on('damage', (m) => local.push(m));
  h.events.on('kill', (m) => local.push(m));
  h.events.on('end', (m) => local.push(m));

  h.shot('a', { weapon: 'pistol', ox: 0, oy: 0, oz: 0, dx: 0, dy: 0, dz: 1 });
  h.hit(hostId, 'a', 120);
  expect(h.lobby.phase).toBe('ended');
  expect(local.some((m) => m.t === 'end')).toBe(true);
  expect(local.some((m) => m.t === 'shot')).toBe(true);
  expect(local.some((m) => m.t === 'kill')).toBe(true);
  expect(local.some((m) => m.t === 'damage')).toBe(true);

  h.hit(hostId, 'a', 120);
  const players = (h as unknown as { players: Map<string, unknown> }).players;
  (h as unknown as { respawn(p: unknown): void }).respawn(players.get('a'));
  h.stop();
});

it('logs failed sends and handles remote-only local messages', () => {
  const h = makeHost();
  const a = conn('a');
  a.send.mockImplementation((m: HostMsg) => {
    if (m.t !== 'welcome') throw new Error('send failed');
  });
  join(h, a);
  const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  h.startMatch();
  expect(error).toHaveBeenCalledWith('[host] send failed', expect.any(Error));
  error.mockRestore();

  const emitLocal = (h as unknown as { emitLocal(m: unknown): void }).emitLocal.bind(h);
  emitLocal({ t: 'welcome', you: 'a', lobby: h.lobby });
  emitLocal({ t: 'reject', reason: 'no' });
  h.stop();
});
