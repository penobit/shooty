// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import type { PlayerInfo, Session } from '../net/protocol.ts';
import { BLEED_OUT_MS, REVIVE_TIME_MS } from '../net/protocol.ts';

const f = vi.hoisted(() => ({
  avatars: new Map<string, { dead: boolean; hasPose: boolean; group: { position: unknown } }>(),
  setAvatarDowned: vi.fn(),
  visual: vi.fn(),
  cancelArmor: vi.fn(),
  setVitals: vi.fn(),
  syncMarkers: vi.fn(),
  clearMarkers: vi.fn(),
  sendActionStart: vi.fn(),
  sendActionCancel: vi.fn(),
}));

vi.mock('../audio/audio.ts', () => ({ playTone: vi.fn(), playNoise: vi.fn() }));
vi.mock('../net/remote-players.ts', () => ({
  getAvatar: (id: string) => f.avatars.get(id),
  setAvatarDowned: f.setAvatarDowned,
}));
vi.mock('../ui/vitals-overlay.ts', () => ({ setLocalDownedVisual: f.visual }));
vi.mock('./armor.ts', () => ({ cancelArmorUse: f.cancelArmor }));
vi.mock('./player-vitals.ts', () => ({ setLocalVitals: f.setVitals }));
vi.mock('./input.ts', () => ({
  input: { adsHeld: false, mouseDown: false, secondaryDown: false, keys: {} },
}));
vi.mock('../state.ts', () => ({ game: { gameOver: false, weapon: { reloading: false } } }));
vi.mock('./revive-markers.ts', () => ({
  syncReviveMarkers: f.syncMarkers,
  clearReviveMarkers: f.clearMarkers,
}));

import { player } from '../entities/player.ts';
import { input } from './input.ts';
import {
  bindDowned,
  collectReviveMarkers,
  getDownedPlayers,
  getLocalDownedStatus,
  getReviveCandidate,
  isLocalDowned,
  pickReviveTarget,
  updateDowned,
} from './downed.ts';
import {
  beginHoldAction,
  endHoldAction,
  getActiveHoldAction,
  getHoldActionCandidate,
} from './hold-action.ts';

type Handler = (arg: unknown) => void;

const info = (id: string, team: 0 | 1, patch: Partial<PlayerInfo> = {}): PlayerInfo => ({
  id,
  name: id.toUpperCase(),
  team,
  kills: 0,
  deaths: 0,
  alive: true,
  ...patch,
});

function makeSession(mode: 'bomb' | 'tdm' = 'bomb') {
  const handlers = new Map<string, Handler[]>();
  const raw = {
    myId: 'me',
    lobby: {
      config: { mode },
      players: [info('me', 0), info('mate', 0), info('mate2', 0), info('foe', 1)],
      phase: 'playing',
    },
    on(ev: string, fn: Handler) {
      const list = handlers.get(ev) ?? [];
      list.push(fn);
      handlers.set(ev, list);
      return () => {
        const at = list.indexOf(fn);
        if (at >= 0) list.splice(at, 1);
      };
    },
    sendActionStart: f.sendActionStart,
    sendActionCancel: f.sendActionCancel,
  };
  return {
    session: raw as unknown as Session,
    raw,
    emit(ev: string, arg: unknown) {
      for (const fn of [...(handlers.get(ev) ?? [])]) fn(arg);
    },
    count(ev: string) {
      return handlers.get(ev)?.length ?? 0;
    },
  };
}

function avatarAt(id: string, x: number, z: number, y = 0): void {
  f.avatars.set(id, {
    dead: false,
    hasPose: true,
    group: { position: new THREE.Vector3(x, y, z) },
  });
}

let unbind: (() => void) | null = null;
let bombMode = true;

function bind(mode: 'bomb' | 'tdm' = 'bomb') {
  const fake = makeSession(mode);
  bombMode = mode === 'bomb';
  unbind = bindDowned(
    fake.session,
    () => 0,
    () => bombMode,
  );
  return fake;
}

beforeEach(() => {
  vi.clearAllMocks();
  f.avatars.clear();
  document.body.innerHTML = '<div id="hud"></div>';
  player.pos.set(0, 1.6, 0);
  player.stanceHeight = 1.6;
  player.yaw = 0; // facing -Z
  player.hp = 100;
  player.stance = 'standing';
  player.traversal = null;
  input.adsHeld = false;
  input.mouseDown = false;
});

afterEach(() => {
  unbind?.();
  unbind = null;
});

describe('local downed state', () => {
  it('goes down on the host downed message and recovers when revived', () => {
    const fake = bind();
    input.adsHeld = true;
    input.mouseDown = true;
    fake.emit('downed', { victim: 'me', attacker: 'foe', bleedMs: BLEED_OUT_MS });
    expect(isLocalDowned()).toBe(true);
    expect(f.visual).toHaveBeenLastCalledWith(true);
    expect(f.cancelArmor).toHaveBeenCalled();
    expect(player.stance).toBe('prone');
    expect(input.adsHeld).toBe(false);
    expect(input.mouseDown).toBe(false);
    expect(getLocalDownedStatus()?.bleedMs).toBeGreaterThan(BLEED_OUT_MS - 100);

    fake.emit('revived', { target: 'me', reviver: 'mate', hp: 50 });
    expect(isLocalDowned()).toBe(false);
    expect(f.visual).toHaveBeenLastCalledWith(false);
    expect(f.setVitals).toHaveBeenCalledWith(50, 0);
    expect(player.stance).toBe('prone'); // stays prone, can stand up again
  });

  it('goes down from a damage message flagged downed', () => {
    const fake = bind();
    fake.emit('damage', { target: 'me', attacker: 'foe', hp: 100, zoneKill: false, downed: true });
    expect(isLocalDowned()).toBe(true);
  });

  it('resets on death, respawn, new round and unbind', () => {
    const fake = bind();
    fake.emit('downed', { victim: 'me', attacker: 'foe', bleedMs: 1000 });
    fake.emit('kill', {
      victim: 'me',
      killer: 'foe',
      scores: [0, 1],
      weapon: null,
      headshot: false,
    });
    expect(isLocalDowned()).toBe(false);

    fake.emit('downed', { victim: 'me', attacker: 'foe', bleedMs: 1000 });
    fake.emit('respawn', { id: 'me', x: 0, y: 0, z: 0, yaw: 0, weaponRevision: 0 });
    expect(isLocalDowned()).toBe(false);

    fake.emit('downed', { victim: 'mate', attacker: 'foe', bleedMs: 1000 });
    fake.emit('downed', { victim: 'me', attacker: 'foe', bleedMs: 1000 });
    fake.emit('round', { round: { phase: 'pre' } });
    expect(isLocalDowned()).toBe(false);
    expect(getDownedPlayers().size).toBe(0);

    fake.emit('downed', { victim: 'me', attacker: 'foe', bleedMs: 1000 });
    unbind?.();
    unbind = null;
    expect(isLocalDowned()).toBe(false);
    expect(fake.count('downed')).toBe(0);
  });

  it('tracks downed players and mirrors them on the avatars', () => {
    const fake = bind();
    fake.emit('downed', { victim: 'mate', attacker: 'foe', bleedMs: 20_000 });
    expect(getDownedPlayers().has('mate')).toBe(true);
    expect(f.setAvatarDowned).toHaveBeenCalledWith('mate', true);
    fake.emit('kill', {
      victim: 'mate',
      killer: 'foe',
      scores: [0, 1],
      weapon: null,
      headshot: false,
    });
    expect(getDownedPlayers().has('mate')).toBe(false);
    expect(f.setAvatarDowned).toHaveBeenCalledWith('mate', false);
  });

  it('pauses the bleed-out while being revived and shows the progress', () => {
    const fake = bind();
    fake.emit('downed', { victim: 'me', attacker: 'foe', bleedMs: 10_000 });
    fake.emit('revive', { target: 'me', reviver: 'mate', remainingMs: REVIVE_TIME_MS });
    const status = getLocalDownedStatus(performance.now() + REVIVE_TIME_MS / 2);
    expect(status?.reviver).toBe('mate');
    expect(status?.reviveProgress).toBeGreaterThan(0.4);
    expect(status?.bleedMs).toBeGreaterThan(9000); // paused
    updateDowned();
    const prompt = document.querySelector('hold-action-prompt') as HTMLElement & { text: string };
    expect(prompt.text).toContain('BEING REVIVED');

    fake.emit('revive', { target: 'me', reviver: null, remainingMs: 4000 });
    const after = getLocalDownedStatus();
    expect(after?.reviveProgress).toBeNull();
    expect(after?.bleedMs).toBeLessThanOrEqual(4000);
    updateDowned();
    expect(prompt.text).toContain('YOU ARE DOWN');
  });
});

describe('revive target selection', () => {
  const viewer = { x: 0, y: 0, z: 0, yaw: 0, team: 0 as const };

  it('only picks downed teammates within range', () => {
    expect(
      pickReviveTarget(viewer, [
        { id: 'foe', team: 1, x: 0, y: 0, z: -1, downed: true },
        { id: 'up', team: 0, x: 0, y: 0, z: -1, downed: false },
        { id: 'far', team: 0, x: 0, y: 0, z: -5, downed: true },
        { id: 'busy', team: 0, x: 0, y: 0, z: -1, downed: true, busy: true },
      ]),
    ).toBeNull();
    expect(
      pickReviveTarget(viewer, [{ id: 'm', team: 0, x: 0, y: 0, z: -1.5, downed: true }]),
    ).toBe('m');
  });

  it('prefers the teammate being looked at over a nearer one', () => {
    const picked = pickReviveTarget(viewer, [
      { id: 'behind', team: 0, x: 0, y: 0, z: 1, downed: true },
      { id: 'ahead', team: 0, x: 0, y: 0, z: -1.8, downed: true },
    ]);
    expect(picked).toBe('ahead');
    expect(
      pickReviveTarget(viewer, [
        { id: 'left', team: 0, x: -1.5, y: 0, z: 0, downed: true },
        { id: 'right', team: 0, x: 1, y: 0, z: 0, downed: true },
      ]),
    ).toBe('right');
  });

  it('offers a revive only in bomb mode, alive and not downed', () => {
    const fake = bind();
    avatarAt('mate', 0, -1);
    avatarAt('foe', 0, -1.2);
    fake.emit('downed', { victim: 'foe', attacker: 'mate', bleedMs: 20_000 });
    expect(getReviveCandidate()).toBeNull(); // enemies are never revived
    fake.emit('downed', { victim: 'mate', attacker: 'foe', bleedMs: 20_000 });
    expect(getReviveCandidate()).toEqual({ kind: 'revive', target: 'mate', label: 'REVIVE MATE' });
    expect(getHoldActionCandidate()?.target).toBe('mate');

    bombMode = false;
    expect(getReviveCandidate()).toBeNull();
    bombMode = true;

    fake.emit('downed', { victim: 'me', attacker: 'foe', bleedMs: 20_000 });
    expect(getReviveCandidate()).toBeNull();
  });

  it('ignores teammates out of range', () => {
    const fake = bind();
    avatarAt('mate', 0, -4);
    fake.emit('downed', { victim: 'mate', attacker: 'foe', bleedMs: 20_000 });
    expect(getReviveCandidate()).toBeNull();
  });
});

describe('revive hold action', () => {
  it('starts on F and cancels on release, damage or leaving range', () => {
    const fake = bind();
    avatarAt('mate', 0, -1);
    fake.emit('downed', { victim: 'mate', attacker: 'foe', bleedMs: 20_000 });

    expect(beginHoldAction()).toBe(true);
    expect(f.sendActionStart).toHaveBeenCalledWith('revive', 'mate');
    expect(getActiveHoldAction()?.target).toBe('mate');
    endHoldAction();
    expect(f.sendActionCancel).toHaveBeenCalledTimes(1);
    expect(getActiveHoldAction()).toBeNull();

    beginHoldAction();
    fake.emit('damage', { target: 'me', attacker: 'foe', hp: 60, zoneKill: false });
    expect(f.sendActionCancel).toHaveBeenCalledTimes(2);

    beginHoldAction();
    avatarAt('mate', 0, -5);
    updateDowned();
    expect(f.sendActionCancel).toHaveBeenCalledTimes(3);
    expect(getActiveHoldAction()).toBeNull();
  });

  it('follows host progress and clears when the revive completes', () => {
    const fake = bind();
    avatarAt('mate', 0, -1);
    fake.emit('downed', { victim: 'mate', attacker: 'foe', bleedMs: 20_000 });
    beginHoldAction();
    fake.emit('revive', { target: 'mate', reviver: 'me', remainingMs: 1000 });
    expect(getActiveHoldAction()?.endsAt).toBeLessThan(performance.now() + 1100);
    updateDowned();
    const prompt = document.querySelector('hold-action-prompt') as HTMLElement & { text: string };
    expect(prompt.text).toContain('REVIVE MATE');
    fake.emit('revived', { target: 'mate', reviver: 'me', hp: 50 });
    expect(getActiveHoldAction()).toBeNull();
    expect(f.sendActionCancel).not.toHaveBeenCalled();
  });

  it('shows the hold prompt when a revive is available', () => {
    const fake = bind();
    avatarAt('mate', 0, -1);
    fake.emit('downed', { victim: 'mate', attacker: 'foe', bleedMs: 20_000 });
    updateDowned();
    const prompt = document.querySelector('hold-action-prompt') as HTMLElement & { text: string };
    expect(prompt.hidden).toBe(false);
    expect(prompt.text).toContain('HOLD F TO REVIVE MATE');
  });
});

describe('revive markers', () => {
  it('marks downed teammates only, in bomb mode', () => {
    const fake = bind();
    avatarAt('mate', 3, 3);
    avatarAt('foe', 5, 5);
    fake.emit('downed', { victim: 'mate', attacker: 'foe', bleedMs: 15_000 });
    fake.emit('downed', { victim: 'foe', attacker: 'mate', bleedMs: 15_000 });
    fake.emit('downed', { victim: 'me', attacker: 'foe', bleedMs: 15_000 });
    const entries = collectReviveMarkers();
    expect(entries.map((e) => e.id)).toEqual(['mate']);
    expect(entries[0]?.bleedSeconds).toBeGreaterThan(14);
    updateDowned();
    expect(f.syncMarkers).toHaveBeenLastCalledWith(
      [expect.objectContaining({ id: 'mate' })],
      expect.any(Number),
    );
    bombMode = false;
    expect(collectReviveMarkers()).toEqual([]);
  });

  it('clears markers when unbound', () => {
    bind();
    unbind?.();
    unbind = null;
    expect(f.clearMarkers).toHaveBeenCalled();
  });
});
