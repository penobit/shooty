import { afterEach, describe, expect, it, vi } from 'vitest';

import { Host } from './host.ts';
import type { HostConn } from './host.ts';
import type { HostMsg, PoseState } from './protocol.ts';
import { RESPAWN_SECONDS } from './protocol.ts';
import { BUY_WINDOW_MS, RESPAWN_BUY_WINDOW_MS } from '../weapons/inventory.ts';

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

function lastWeaponAction(c: ReturnType<typeof conn>): Extract<HostMsg, { t: 'weaponAction' }> {
  const m = c.log.filter((x) => x.t === 'weaponAction').at(-1);
  if (!m || m.t !== 'weaponAction') throw new Error('no weaponAction reply');
  return m;
}

afterEach(() => {
  vi.useRealTimers();
});

describe('respawn buy window', () => {
  it('reopens a short buy window for each new life', () => {
    vi.useFakeTimers();
    const clock = { now: 1000 };
    const { host, guest } = setup(clock);
    const weapons = { revision: 0, kit: 'assault' as const, ammo: [20, 25] as [number, number] };
    host.handleMessage(guest.id, { t: 'pose', s: pose, weapons });

    clock.now += BUY_WINDOW_MS;
    host.handleMessage(guest.id, { t: 'weaponAction', revision: 0, purchase: 'ak47' });
    expect(lastWeaponAction(guest).change).toBeNull();

    host.hit(HOST, guest.id, 120); // dies, respawn timer starts
    vi.advanceTimersByTime(RESPAWN_SECONDS * 1000);
    const respawn = guest.log.filter((m) => m.t === 'respawn').at(-1);
    expect(respawn?.t === 'respawn' && respawn.id === guest.id).toBe(true);
    const revision = respawn?.t === 'respawn' ? respawn.weaponRevision : -1;

    host.handleMessage(guest.id, { t: 'pose', s: pose, weapons: { ...weapons, revision } });
    host.handleMessage(guest.id, { t: 'weaponAction', revision, purchase: 'ak47' });
    expect(lastWeaponAction(guest).change?.slots[1]).toBe('ak47');

    clock.now += RESPAWN_BUY_WINDOW_MS;
    host.handleMessage(guest.id, { t: 'weaponAction', revision: revision + 1, purchase: 'ar' });
    expect(lastWeaponAction(guest).change).toBeNull();
    host.stop();
  });
});
