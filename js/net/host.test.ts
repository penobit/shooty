import { expect, it } from 'vitest';

import { Host } from './host.ts';
import type { HostConn } from './host.ts';
import type { HostMsg, PoseState } from './protocol.ts';
import { BUY_WINDOW_MS } from '../weapons/inventory.ts';

function conn(id: string): HostConn & { log: HostMsg[] } {
  const log: HostMsg[] = [];
  return {
    id,
    log,
    send: (m) => {
      log.push(m);
    },
    close: () => undefined,
  };
}
function ok(c: boolean, m: string): void {
  expect(c, m).toBe(true);
}

it('enforces match, ping, weapon drop, and buy rules', () => {
  const h = new Host(
    'tfps-AAAA',
    'host',
    { name: 'r', mode: 'tdm', maxScore: 2, maxPlayers: 3, map: 'foundry', camera: 'free' },
    { manualPoseFlush: true },
  );
  const a = conn('a'),
    b = conn('b'),
    c = conn('c');
  for (const x of [a, b, c]) {
    h.addConn(x);
    h.handleMessage(x.id, { t: 'join', name: x.id, team: 0 });
  }
  const l = h.lobby;
  ok(l.players.length === 3, 'full at 3');
  ok(c.log[0]?.t === 'reject', 'third rejected');
  ok(
    Math.abs(
      l.players.filter((p) => p.team === 0).length - l.players.filter((p) => p.team === 1).length,
    ) <= 1,
    'balanced',
  );
  h.handleMessage('zzz', { t: 'hit', target: 'a', damage: 5 });
  h.startMatch();
  const team = (id: string) => h.lobby.players.find((p) => p.id === id)!.team;
  const host = 'tfps-AAAA';
  const enemy = team('a') !== team(host) ? 'a' : null;
  ok(enemy !== null, 'a is enemy of host');
  h.hit(host, 'a', 50);
  ok(h.hpOf('a') === 100 && h.armorOf('a') === 50, 'armor absorbs damage first');
  h.hit(host, host, 50);
  ok(h.hpOf(host) === 100, 'no self damage');
  h.handleMessage('a', { t: 'hit', target: host, damage: 500 });
  ok(h.hpOf(host) === 80 && h.armorOf(host) === 0, 'clamped to 120');
  h.handleMessage('a', { t: 'hit', target: host, damage: 500 });
  ok(h.hpOf(host) === 0, 'second hit kills');
  h.hit(host, 'a', 50);
  ok(h.lobby.scores[team(host)] === 0, 'dead shooter cannot score');
  h.stop();

  const weaponsHost = new Host(
    host,
    'host',
    {
      name: 'weapon test',
      mode: 'tdm',
      maxScore: 5,
      maxPlayers: 3,
      map: 'foundry',
      camera: 'free',
    },
    { manualPoseFlush: true },
  );
  const victim = conn('victim');
  const rival = conn('rival');
  for (const peer of [victim, rival]) {
    weaponsHost.addConn(peer);
    weaponsHost.handleMessage(peer.id, { t: 'join', name: peer.id });
  }
  const hostLog: HostMsg[] = [];
  weaponsHost.events.on('weaponAction', (m) => hostLog.push(m));
  weaponsHost.startMatch();

  const playerPose: PoseState = {
    x: 0,
    y: 0,
    z: 0,
    yaw: 0,
    pitch: -Math.PI / 3,
    moving: false,
    sprinting: false,
    crouched: false,
    prone: false,
    sliding: false,
    weapon: 'ar',
  };
  weaponsHost.pose(host, playerPose, { revision: 0, kit: 'assault', ammo: [9, 18] });
  weaponsHost.handleMessage(victim.id, {
    t: 'pose',
    s: { ...playerPose, z: -1, weapon: 'mp5' },
    weapons: { revision: 0, kit: 'engineer', ammo: [4, 7] },
  });
  weaponsHost.handleMessage(rival.id, {
    t: 'pose',
    s: { ...playerPose, weapon: 'sniper' },
    weapons: { revision: 0, kit: 'recon', ammo: [7, 3] },
  });
  const pingLog: HostMsg[] = [];
  weaponsHost.events.on('ping', (m) => pingLog.push(m));
  weaponsHost.ping(host, { kind: 'enemy', id: victim.id });
  ok(pingLog.at(-1)?.t === 'ping', 'enemy ping reaches its sender');
  ok(rival.log.at(-1)?.t === 'ping', 'enemy ping reaches teammates');
  ok(victim.log.at(-1)?.t !== 'ping', 'enemy ping is hidden from opponents');
  const pingCount = pingLog.length;
  weaponsHost.ping(host, { kind: 'enemy', id: rival.id });
  ok(pingLog.length === pingCount, 'teammates cannot be marked as enemies');
  weaponsHost.ping(host, { kind: 'place', x: 4, y: 0, z: 2 });
  const placePing = pingLog.at(-1);
  ok(placePing?.t === 'ping' && placePing.target.kind === 'place', 'place ping relays');
  const placeCount = pingLog.length;
  weaponsHost.ping(host, { kind: 'place', x: 999, y: 0, z: 0 });
  ok(pingLog.length === placeCount, 'distant place ping is rejected');
  weaponsHost.hit(host, victim.id, 100); // strips the armor
  weaponsHost.hit(host, victim.id, 100);
  const deathDrop = victim.log.filter((m) => m.t === 'weaponDrops').at(-1)?.drops[0];
  ok(
    deathDrop?.weapon === 'mp5' && deathDrop.ammo === 7,
    'death after first pose drops equipped gun and its ammo',
  );

  if (deathDrop) {
    weaponsHost.weaponAction(host, 0, { targetId: deathDrop.id, automatic: false });
    weaponsHost.handleMessage(rival.id, {
      t: 'weaponAction',
      revision: 0,
      targetId: deathDrop.id,
      automatic: false,
    });
    const pickup = hostLog.filter((m) => m.t === 'weaponAction').at(-1);
    const rejected = rival.log.filter((m) => m.t === 'weaponAction').at(-1);
    const replaced = rival.log.filter((m) => m.t === 'weaponDrops').at(-1)?.drops[0];
    ok(
      pickup?.change?.pickedUp?.ammo === 7 && pickup.change.equipped === 'mp5',
      'winner equips the dropped gun',
    );
    ok(
      replaced?.weapon === 'ar' && replaced.ammo === 18,
      'swap drops the previous slot weapon with original ammo',
    );
    ok(rejected?.change === null, 'second client cannot claim the consumed drop');

    weaponsHost.pose(host, playerPose, { revision: 0, kit: 'assault', ammo: [9, 18] });
    weaponsHost.flushPoses();
    const relayed = rival.log.filter((m) => m.t === 'poses').at(-1)?.poses[host];
    ok(relayed?.weapon === 'mp5', 'late pose cannot restore the swapped-out gun on remote clients');
    weaponsHost.weaponAction(host, 0, { targetId: null, automatic: false });
    ok(
      hostLog.filter((m) => m.t === 'weaponAction').at(-1)?.change === null,
      'stale revision cannot drop the newly acquired gun',
    );
    weaponsHost.weaponAction(host, 1, { targetId: null, automatic: false });
    ok(
      hostLog.filter((m) => m.t === 'weaponAction').at(-1)?.change?.equipped === 'pistol',
      'dropping equips the remaining sidearm',
    );

    if (replaced) {
      weaponsHost.weaponAction(host, 2, { targetId: replaced.id, automatic: true });
      ok(
        hostLog.filter((m) => m.t === 'weaponAction').at(-1)?.change === null,
        'walkover requires proximity',
      );
      weaponsHost.pose(
        host,
        { ...playerPose, z: replaced.z, weapon: 'pistol' },
        {
          revision: 2,
          kit: 'assault',
          ammo: [9, 0],
        },
      );
      weaponsHost.weaponAction(host, 2, { targetId: replaced.id, automatic: true });
      ok(
        hostLog.filter((m) => m.t === 'weaponAction').at(-1)?.change?.pickedUp?.ammo === 18,
        'empty slot receives nearby weapon and its ammo',
      );
      weaponsHost.weaponAction(host, 3, { targetId: null, automatic: false });
      weaponsHost.weaponAction(host, 4, { targetId: null, automatic: false });
      ok(
        hostLog.filter((m) => m.t === 'weaponAction').at(-1)?.change?.equipped === 'knife',
        'dropping both firearms equips the permanent knife',
      );
      weaponsHost.weaponAction(host, 5, { targetId: null, automatic: false });
      ok(
        hostLog.filter((m) => m.t === 'weaponAction').at(-1)?.change === null,
        'knife cannot be dropped',
      );
    }
  }
  weaponsHost.stop();

  let openingClock = 1000;
  const buyHost = new Host(
    host,
    'host',
    { name: 'buy window', mode: 'tdm', maxScore: 5, maxPlayers: 3, map: 'foundry', camera: 'free' },
    { now: () => openingClock, manualPoseFlush: true, spawnLoadout: () => ['glock', 'famas'] },
  );
  const buyer = conn('buyer');
  buyHost.addConn(buyer);
  buyHost.handleMessage(buyer.id, { t: 'join', name: buyer.id });
  buyHost.startMatch();
  buyHost.handleMessage(buyer.id, {
    t: 'pose',
    s: { ...playerPose, weapon: 'famas' },
    weapons: { revision: 0, kit: 'assault', ammo: [20, 25] },
  });
  buyHost.handleMessage(buyer.id, { t: 'weaponAction', revision: 0, purchase: 'usp' });
  let purchase = buyer.log.filter((m) => m.t === 'weaponAction').at(-1);
  ok(
    purchase?.change?.slots[0] === 'usp' && purchase.change.slots[1] === 'famas',
    'opening buy replaces only the selected slot',
  );
  buyHost.handleMessage(buyer.id, { t: 'weaponAction', revision: 1, purchase: 'ar' });
  purchase = buyer.log.filter((m) => m.t === 'weaponAction').at(-1);
  ok(
    purchase?.change?.slots[0] === 'usp' && purchase.change.pickedUp?.ammo === 35,
    'buying a primary preserves the new sidearm',
  );
  buyHost.handleMessage(buyer.id, { t: 'weaponAction', revision: 2, purchase: 'p90' });
  purchase = buyer.log.filter((m) => m.t === 'weaponAction').at(-1);
  ok(purchase?.change === null && purchase.revision === 2, 'host rejects another kit’s primary');
  openingClock += BUY_WINDOW_MS;
  buyHost.handleMessage(buyer.id, { t: 'weaponAction', revision: 2, purchase: 'm249' });
  purchase = buyer.log.filter((m) => m.t === 'weaponAction').at(-1);
  ok(
    purchase?.change === null && purchase.revision === 2,
    'host rejects purchases after the first buy window',
  );
  buyHost.stop();
});
