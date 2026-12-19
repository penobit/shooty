import { afterEach, describe, expect, it, vi } from 'vitest';
import { Host } from './host.ts';
import type { HostConn } from './host.ts';
import { canStartLobby, LOBBY_COUNTDOWN_MS, RESPAWN_SECONDS } from './protocol.ts';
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
  it('broadcasts valid skins in the lobby and locks them during a match', () => {
    const h = makeHost();
    const a = conn('a');
    join(h, a);
    h.handleMessage('a', { t: 'skin', skin: 'hello-kitty' });
    expect(lastLobby(a)?.players.find((p) => p.id === 'a')?.skin).toBe('hello-kitty');
    h.handleMessage('a', { t: 'skin', skin: 'invalid' });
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
  it('counts down once everyone is ready and starts on expiry', () => {
    const h = makeHost();
    const a = conn('a');
    join(h, a);
    expect(h.canStart).toBe(true);
    h.setReady('host', true);
    expect(h.lobby.countdownMs).toBeNull();
    h.handleMessage('a', { t: 'ready', ready: true });
    expect(lastLobby(a)?.countdownMs).toBe(LOBBY_COUNTDOWN_MS);

    const before = a.log.length;
    clock += 400;
    h.tick();
    expect(a.log.length).toBe(before); // same whole second: no rebroadcast
    clock += 700;
    h.tick();
    expect(lastLobby(a)?.countdownMs).toBe(LOBBY_COUNTDOWN_MS - 1100);

    clock += LOBBY_COUNTDOWN_MS;
    h.tick();
    expect(h.lobby.phase).toBe('playing');
    expect(h.lobby.countdownMs).toBeNull();
    expect(a.log.some((m) => m.t === 'start')).toBe(true);
    h.stop();
  });

  it('cancels when someone un-readies, joins, or leaves', () => {
    const h = makeHost();
    const a = conn('a');
    join(h, a);
    h.setReady('host', true);
    h.handleMessage('a', { t: 'ready', ready: true });
    expect(h.lobby.countdownMs).toBe(LOBBY_COUNTDOWN_MS);
    h.handleMessage('a', { t: 'ready', ready: false });
    expect(lastLobby(a)?.countdownMs).toBeNull();

    h.handleMessage('a', { t: 'ready', ready: true });
    expect(h.lobby.countdownMs).not.toBeNull();
    const b = conn('b');
    join(h, b); // not ready yet
    expect(h.lobby.countdownMs).toBeNull();
    h.handleMessage('b', { t: 'ready', ready: true });
    expect(h.lobby.countdownMs).toBe(LOBBY_COUNTDOWN_MS);

    // team modes: the only blue player leaving makes the lobby unstartable
    const blue = h.lobby.players.filter((p) => p.team === 1);
    expect(blue).toHaveLength(1);
    h.removeConn(blue[0]?.id ?? '');
    expect(h.lobby.countdownMs).toBeNull();
    clock += LOBBY_COUNTDOWN_MS * 2;
    h.tick();
    expect(h.lobby.phase).toBe('lobby');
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
});
