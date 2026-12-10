import { describe, expect, it } from 'vitest';

import { Host } from './host.ts';
import type { HostConn } from './host.ts';
import type { GrenadeThrow, HostMsg, PoseState } from './protocol.ts';
import { HE_MAX_DAMAGE } from '../weapons/grenades.ts';

const HOST = 'tfps-HOST';

function conn(id: string): HostConn & { log: HostMsg[] } {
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
  weapon: 'famas',
};

function setup(clock: { now: number }): { host: Host; guest: ReturnType<typeof conn> } {
  const host = new Host(
    HOST,
    'host',
    { name: 'room', maxScore: 10, maxPlayers: 4, map: 'foundry', camera: 'free' },
    { now: () => clock.now, manualPoseFlush: true, spawnLoadout: () => ['glock', 'famas'] },
  );
  const guest = conn('guest'); // joins the other team (host is RED)
  host.addConn(guest);
  host.handleMessage(guest.id, { t: 'join', name: 'guest' });
  host.startMatch();
  return { host, guest };
}

describe('grenades', () => {
  const he: GrenadeThrow = { kind: 'he', ox: 0, oy: 1.5, oz: 0, vx: 0, vy: 2, vz: -15 };

  it('relays throws to the other players and enforces the per-life count', () => {
    const clock = { now: 0 };
    const { host, guest } = setup(clock);
    const relayed: HostMsg[] = [];
    host.events.on('grenade', (m) => relayed.push(m));

    host.handleMessage(guest.id, { t: 'grenade', ...he });
    expect(relayed).toHaveLength(1);
    expect(relayed[0]).toMatchObject({ t: 'grenade', id: guest.id, kind: 'he', vz: -15 });
    expect(guest.log.some((m) => m.t === 'grenade')).toBe(false); // not echoed back

    host.handleMessage(guest.id, { t: 'grenade', ...he });
    expect(relayed).toHaveLength(1); // only one HE per life

    host.handleMessage(guest.id, { t: 'grenade', ...he, kind: 'flash' });
    host.handleMessage(guest.id, { t: 'grenade', ...he, kind: 'flash' });
    host.handleMessage(guest.id, { t: 'grenade', ...he, kind: 'flash' });
    expect(relayed.filter((m) => m.t === 'grenade' && m.kind === 'flash')).toHaveLength(2);
    host.stop();
  });

  it('rejects implausible throws', () => {
    const clock = { now: 0 };
    const { host, guest } = setup(clock);
    const relayed: HostMsg[] = [];
    host.events.on('grenade', (m) => relayed.push(m));
    host.handleMessage(guest.id, { t: 'pose', s: { ...pose, x: 10, z: 10 } });

    host.handleMessage(guest.id, { t: 'grenade', ...he, ox: 10, oz: 10, vz: -90 }); // too fast
    host.handleMessage(guest.id, { t: 'grenade', ...he }); // far from the thrower
    expect(relayed).toHaveLength(0);
    host.handleMessage(guest.id, { t: 'grenade', ...he, ox: 10, oz: 10 });
    expect(relayed).toHaveLength(1);
    host.stop();
  });

  it('accepts HE damage only shortly after an HE throw and labels the kill', () => {
    const clock = { now: 0 };
    const { host, guest } = setup(clock);
    const kills: HostMsg[] = [];
    host.events.on('kill', (m) => kills.push(m));

    host.hit(HOST, guest.id, 50, false, true);
    expect(host.hpOf(guest.id)).toBe(100); // no HE thrown yet

    host.grenade(HOST, he);
    host.hit(HOST, guest.id, HE_MAX_DAMAGE + 1, false, true);
    expect(host.hpOf(guest.id)).toBe(100); // more than a blast can do
    host.hit(HOST, guest.id, 60, false, true);
    expect(host.hpOf(guest.id)).toBe(40);

    clock.now += 10_000;
    host.hit(HOST, guest.id, 60, false, true);
    expect(host.hpOf(guest.id)).toBe(40); // blast window over

    clock.now -= 9_000;
    host.handleMessage(guest.id, { t: 'grenade', ...he });
    host.handleMessage(guest.id, { t: 'hit', target: HOST, damage: 30, grenade: true });
    expect(host.hpOf(HOST)).toBe(70); // remote reports work too

    host.hit(HOST, guest.id, 40, false, true);
    expect(kills.at(-1)).toMatchObject({
      t: 'kill',
      victim: guest.id,
      weapon: null,
      grenade: true,
    });
    host.stop();
  });
});
