import { describe, expect, it, vi } from 'vitest';
import { Host, type HostConn } from './host.ts';
import type { HostMsg, PoseState } from './protocol.ts';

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

function room(now: () => number): Host {
  return new Host(
    'host',
    'Host',
    { name: 'Room', mode: 'tdm', maxScore: 20, maxPlayers: 4, map: 'foundry', camera: 'free' },
    {
      manualPoseFlush: true,
      now,
      teamSpawnFinder: (team) => ({ x: team * 4, y: 0, z: 0, yaw: 0 }),
    },
  );
}

describe('host bots', () => {
  it('manages ready bots in team slots only in the lobby', () => {
    const h = room(() => 0);
    h.addBot(1);
    h.addBot(1);
    h.addBot(1);
    expect(h.lobby.players.filter((p) => p.bot)).toHaveLength(2);
    expect(h.lobby.players[1]).toMatchObject({ team: 1, ready: true, bot: true });
    h.removeBot(1);
    expect(h.lobby.players.filter((p) => p.bot)).toHaveLength(1);
    h.startMatch();
    h.removeBot(1);
    h.addBot(0);
    expect(h.lobby.players.filter((p) => p.bot)).toHaveLength(1);
    h.stop();
  });

  it('relays bot poses once and damages opponents without damaging teammates', () => {
    let now = 1000;
    const h = room(() => now);
    const log: HostMsg[] = [];
    const c: HostConn = { id: 'guest', send: (m) => log.push(m), close: vi.fn() };
    h.addConn(c);
    h.handleMessage('guest', { t: 'join', name: 'guest' });
    h.setReady('guest', true);
    h.addBot(0);
    let localPoses = 0;
    h.events.on('poses', () => localPoses++);
    h.startMatch();
    h.pose('guest', { ...pose, x: 4 });
    h.pose('host', pose);
    now += 100;
    h.tick();
    h.flushPoses();
    expect(h.armorOf('guest')).toBeLessThan(100);
    expect(h.armorOf('host')).toBe(100);
    expect(localPoses).toBe(1);
    expect(
      log.some((m) => m.t === 'poses' && Object.keys(m.poses).some((id) => id.startsWith('bot-'))),
    ).toBe(true);
    h.stop();
  });

  it('does not shoot through blocked terrain', () => {
    let now = 1000;
    const h = new Host(
      'host',
      'Host',
      { name: 'Room', mode: 'tdm', maxScore: 20, maxPlayers: 4, map: 'foundry', camera: 'free' },
      {
        manualPoseFlush: true,
        now: () => now,
        teamSpawnFinder: (team) => ({ x: team * 4, y: 0, z: 0, yaw: 0 }),
        botBlocked: (x) => x > 1 && x < 3,
      },
    );
    h.addBot(1);
    h.startMatch();
    h.pose('host', pose);
    now += 100;
    h.tick();
    expect(h.armorOf('host')).toBe(100);
    h.stop();
  });
});
