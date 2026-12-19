import { afterEach, describe, expect, it, vi } from 'vitest';
import { Host } from './host.ts';
import type { HostConn } from './host.ts';
import { canStartLobby, RESPAWN_SECONDS } from './protocol.ts';
import type { HostMsg, LobbyState, PoseState, RoomConfig } from './protocol.ts';
import { loadoutWeapons, type Loadout } from '../weapons/loadout.ts';

type MockConn = HostConn & { log: HostMsg[] };

function conn(id: string): MockConn {
  const log: HostMsg[] = [];
  return { id, log, send: (m: HostMsg) => void log.push(m), close: vi.fn() };
}

let clock = 1000;
function makeHost(mode: RoomConfig['mode'] = 'tdm', maxScore = 5): Host {
  return new Host(
    'host',
    'Host',
    { name: 'Room', mode, maxScore, maxPlayers: 8, map: 'foundry', camera: 'free' },
    { manualPoseFlush: true, now: () => clock },
  );
}

function join(h: Host, c: MockConn, team?: 0 | 1): void {
  h.addConn(c);
  h.handleMessage(c.id, { t: 'join', name: c.id, ...(team === undefined ? {} : { team }) });
}

function lastLobby(c: MockConn): LobbyState | undefined {
  const msgs = c.log.filter(
    (m): m is Extract<HostMsg, { t: 'lobby' | 'welcome' }> => m.t === 'lobby' || m.t === 'welcome',
  );
  return msgs.at(-1)?.lobby;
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
  weapon: 'ar',
};

const recon: Loadout = { kit: 'recon', primary: 'sniper', secondary: 'pistol' };

afterEach(() => {
  clock = 1000;
});

it('allows grenade self-damage and friendly fire but not friendly bullets', () => {
  const host = makeHost();
  const teammate = conn('teammate');
  const enemy = conn('enemy');
  join(host, teammate, 0);
  join(host, enemy, 1);
  host.setReady('teammate', true);
  host.setReady('enemy', true);
  host.startMatch();
  host.pose('host', pose);
  host.hit('host', 'teammate', 30);
  expect(host.hpOf('teammate')).toBe(100);
  host.grenade('host', { kind: 'explosive', ox: 0, oy: 1.6, oz: 0, vx: 0, vy: 2, vz: -10 });
  host.hit('host', 'teammate', 30, false, true);
  host.hit('host', 'host', 30, false, true);
  expect(host.armorOf('teammate')).toBeLessThan(100);
  expect(host.armorOf('host')).toBeLessThan(100);
  host.stop();
});

describe('canStartLobby', () => {
  const base = (mode: RoomConfig['mode'], teams: (0 | 1)[]): LobbyState => ({
    config: { name: 'R', mode, maxScore: 5, maxPlayers: 8, map: 'foundry', camera: 'free' },
    players: teams.map((team, i) => ({
      id: `p${i}`,
      name: `p${i}`,
      team,
      kills: 0,
      deaths: 0,
      alive: true,
    })),
    scores: [0, 0],
    phase: 'lobby',
  });

  it('needs two players in ffa and both teams populated in team modes', () => {
    expect(canStartLobby(base('ffa', [0]))).toBe(false);
    expect(canStartLobby(base('ffa', [0, 0]))).toBe(true);
    expect(canStartLobby(base('tdm', [0, 0]))).toBe(false);
    expect(canStartLobby(base('tdm', [0, 1]))).toBe(true);
    expect(canStartLobby(base('bomb', [1, 1, 0]))).toBe(true);
    expect(canStartLobby({ ...base('tdm', [0, 1]), phase: 'playing' })).toBe(false);
  });
});

describe('ready-up and loadouts', () => {
  it('notifies only the host and unready players and starts when everyone is ready', () => {
    const h = makeHost('ffa');
    const a = conn('a');
    const b = conn('b');
    join(h, a);
    join(h, b);
    h.setReady('b', true);
    const notices: string[] = [];
    h.events.on('readyNotice', (message) => notices.push(message));
    h.startMatch();
    expect(h.lobby.phase).toBe('lobby');
    expect(notices[0]).toContain('a');
    expect(a.log.some((m) => m.t === 'readyNotice')).toBe(true);
    expect(b.log.some((m) => m.t === 'readyNotice')).toBe(false);
    h.setReady('a', true);
    clock += 20_000;
    h.tick();
    expect(h.lobby.phase).toBe('lobby');
    h.startMatch();
    expect(h.lobby.phase).toBe('playing');
    h.stop();
  });
  it('broadcasts valid skins in the lobby and locks them during a match', () => {
    const h = makeHost();
    const a = conn('a');
    join(h, a);
    h.handleMessage('a', { t: 'skin', skin: 'hello-kitty' });
    expect(lastLobby(a)?.players.find((p) => p.id === 'a')?.skin).toBe('hello-kitty');
    h.handleMessage('a', { t: 'skin', skin: 'invalid' });
    h.setReady('a', true);
    h.startMatch();
    h.handleMessage('a', { t: 'skin', skin: 'batman' });
    expect(h.lobby.players.find((p) => p.id === 'a')?.skin).toBe('hello-kitty');
    h.stop();
  });
  it('tracks ready and loadout per player in the lobby only', () => {
    const h = makeHost();
    const a = conn('a');
    join(h, a);
    h.handleMessage('a', { t: 'ready', ready: true });
    h.handleMessage('a', { t: 'loadout', loadout: recon });
    h.handleMessage('a', { t: 'loadout', loadout: { kit: 'recon', primary: 'ar' } }); // invalid
    const me = lastLobby(a)?.players.find((p) => p.id === 'a');
    expect(me).toMatchObject({ ready: true, loadout: recon });

    h.setReady('host', true);
    h.setLoadout('host', { kit: 'nope', primary: 'ar', secondary: 'pistol' } as unknown as Loadout);
    expect(h.lobby.players.find((p) => p.id === 'host')?.ready).toBe(true);
    expect(h.lobby.players.find((p) => p.id === 'host')?.loadout).toBeUndefined();

    // unchanged values do not rebroadcast
    const count = a.log.length;
    h.handleMessage('a', { t: 'ready', ready: true });
    h.handleMessage('a', { t: 'loadout', loadout: { ...recon } });
    expect(a.log.length).toBe(count);

    h.startMatch();
    h.handleMessage('a', { t: 'ready', ready: false }); // ready is lobby-only
    expect(h.lobby.players.find((p) => p.id === 'a')?.ready).toBe(true);
    h.stop();
  });

  it('starts players with their lobby loadout', () => {
    const h = makeHost();
    const a = conn('a');
    join(h, a);
    h.handleMessage('a', { t: 'loadout', loadout: recon });
    h.setReady('a', true);
    h.startMatch();
    const respawn = a.log.find(
      (m): m is Extract<HostMsg, { t: 'respawn' }> => m.t === 'respawn' && m.id === 'a',
    );
    expect(respawn?.loadout).toEqual(['pistol', 'sniper']);
    const hostSpawn = a.log.find(
      (m): m is Extract<HostMsg, { t: 'respawn' }> => m.t === 'respawn' && m.id === 'host',
    );
    expect(hostSpawn?.loadout).toBeUndefined(); // no lobby loadout: first pose decides
    h.stop();
  });

  it('derives the inventory from a pose loadout, falling back to the default when invalid', () => {
    const h = makeHost();
    const a = conn('a');
    const b = conn('b');
    join(h, a);
    join(h, b);
    h.setReady('a', true);
    h.setReady('b', true);
    h.startMatch();
    h.handleMessage('a', {
      t: 'pose',
      s: pose,
      weapons: {
        revision: 0,
        loadout: { kit: 'nope', primary: 'ar', secondary: 'pistol' },
        ammo: [5, 5],
      },
    });
    h.handleMessage('b', {
      t: 'pose',
      s: pose,
      weapons: { revision: 0, loadout: recon, ammo: [5, 5] },
    });
    h.flushPoses();
    const poses = (h as unknown as { players: Map<string, { pose: PoseState | null }> }).players;
    expect(poses.get('a')?.pose?.weapon).toBe('ar'); // unknown kit -> DEFAULT_LOADOUT (assault/ar)
    expect(poses.get('b')?.pose?.weapon).toBe('unarmed'); // recon has no ar
    h.stop();
  });
});

describe('mid-match loadout changes', () => {
  it('rearms only during the host-authoritative respawn window', () => {
    vi.useFakeTimers();
    try {
      const h = makeHost('ffa', 10);
      const a = conn('a');
      join(h, a);
      h.setReady('a', true);
      h.startMatch();
      expect(a.log.find((m) => m.t === 'respawn' && m.id === 'a')).not.toHaveProperty(
        'loadoutWindowMs',
      );
      h.hit('host', 'a', 120);
      h.hit('host', 'a', 120);
      vi.advanceTimersByTime(RESPAWN_SECONDS * 1000);
      const spawn = a.log.filter((m) => m.t === 'respawn' && m.id === 'a').at(-1);
      expect(spawn).toMatchObject({ loadoutWindowMs: 15000 });
      h.setLoadout('a', recon);
      expect(a.log.at(-2)).toMatchObject({ t: 'loadoutChange', loadout: recon });
      const players = (
        h as unknown as { players: Map<string, { inventory: { slots: unknown[] } }> }
      ).players;
      expect(players.get('a')?.inventory.slots).toEqual(loadoutWeapons(recon));
      clock += 15000;
      h.setLoadout('a', { kit: 'assault', primary: 'ar', secondary: 'pistol' });
      expect(players.get('a')?.inventory.slots).toEqual(loadoutWeapons(recon));
      h.stop();
    } finally {
      vi.useRealTimers();
    }
  });
  it('applies a loadout sent during the match on the next respawn only', () => {
    vi.useFakeTimers();
    try {
      const h = makeHost('ffa', 10);
      const a = conn('a');
      join(h, a);
      h.setReady('a', true);
      h.startMatch();
      h.handleMessage('a', {
        t: 'pose',
        s: pose,
        weapons: {
          revision: 0,
          loadout: { kit: 'assault', primary: 'ar', secondary: 'pistol' },
          ammo: [5, 5],
        },
      });
      h.handleMessage('a', { t: 'loadout', loadout: recon });
      expect(h.lobby.players.find((p) => p.id === 'a')?.loadout).toEqual(recon);
      const players = (
        h as unknown as {
          players: Map<string, { inventory: { slots: unknown[] } | null }>;
        }
      ).players;
      expect(players.get('a')?.inventory?.slots).toEqual(['pistol', 'ar']); // not mid-life

      h.hit('host', 'a', 120);
      h.hit('host', 'a', 120);
      vi.advanceTimersByTime(RESPAWN_SECONDS * 1000);
      const respawns = a.log.filter(
        (m): m is Extract<HostMsg, { t: 'respawn' }> => m.t === 'respawn' && m.id === 'a',
      );
      expect(respawns).toHaveLength(2);
      expect(respawns.at(-1)?.loadout).toEqual(loadoutWeapons(recon));
      expect(players.get('a')?.inventory?.slots).toEqual(['pistol', 'sniper']);
      h.stop();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('auto-start countdown', () => {
  it('waits for the host to start even after everyone is ready', () => {
    const h = makeHost();
    const a = conn('a');
    join(h, a);
    h.setReady('a', true);
    clock += 20_000;
    h.tick();
    expect(h.lobby.countdownMs).toBeNull();
    expect(h.lobby.phase).toBe('lobby');
    h.startMatch();
    expect(h.lobby.phase).toBe('playing');
    h.stop();
  });

  it('does not count down for a lone ready host', () => {
    const h = makeHost('ffa');
    h.setReady('host', true);
    expect(h.canStart).toBe(false);
    expect(h.lobby.countdownMs).toBeNull();
    h.stop();
  });

  it('resets readiness at match end and can return to the lobby', () => {
    const h = makeHost('ffa', 1);
    const a = conn('a');
    join(h, a);
    h.setReady('host', true);
    h.handleMessage('a', { t: 'ready', ready: true });
    h.returnToLobby(); // not ended: ignored
    h.startMatch();
    h.hit('host', 'a', 120);
    h.hit('host', 'a', 120);
    expect(h.lobby.phase).toBe('ended');
    expect(h.lobby.players.every((p) => p.ready === false)).toBe(true);
    expect(h.lobby.countdownMs).toBeNull();

    h.returnToLobby();
    const lobby = lastLobby(a);
    expect(lobby?.phase).toBe('lobby');
    expect(lobby?.players.map((p) => p.kills)).toEqual([0, 0]);
    // a new player may join again, and ready-up works for the next match
    join(h, conn('late'));
    expect(h.lobby.players).toHaveLength(3);
    h.stop();
  });

  it('returns all players to the lobby when a guest quits an active match', () => {
    const h = makeHost('ffa');
    const a = conn('a');
    join(h, a);
    h.setReady('a', true);
    h.startMatch();
    expect(h.lobby.phase).toBe('playing');
    h.handleMessage('a', { t: 'returnToLobby' });
    expect(h.lobby.phase).toBe('lobby');
    expect(h.lobby.players.map((p) => p.id)).toEqual(['host', 'a']);
    expect(h.lobby.players.every((p) => !p.ready)).toBe(true);
    expect(lastLobby(a)?.phase).toBe('lobby');
    h.stop();
  });
});
