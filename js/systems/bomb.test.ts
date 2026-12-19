// @vitest-environment jsdom
import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RoundState } from '../net/protocol.ts';

const f = vi.hoisted(() => ({
  add: vi.fn(),
  remove: vi.fn(),
  tone: vi.fn(),
  noise: vi.fn(),
  player: { pos: { x: 0, y: 1.6, z: 0 }, stanceHeight: 1.6 },
}));

vi.mock('../core/scene.ts', async () => {
  const three = await import('three');
  const camera = new three.PerspectiveCamera();
  return { scene: { add: f.add, remove: f.remove }, camera };
});
vi.mock('../entities/player.ts', () => ({ player: f.player }));
vi.mock('../world/collision.ts', () => ({ getGroundHeight: () => 0 }));
vi.mock('../audio/audio.ts', () => ({ playTone: f.tone, playNoise: f.noise }));
vi.mock('../audio/spatial.ts', () => ({
  toListenerSpace: (p: { x: number; y: number; z: number }) => ({ ...p }),
}));

import { camera } from '../core/scene.ts';
import {
  beepInterval,
  bindBombHold,
  bombHoldCandidate,
  clearBomb,
  detonateBomb,
  expireStaleBombAction,
  getBombHoldCandidate,
  getPlantedBombPosition,
  showBombSites,
  siteAt,
  syncBombHoldAction,
  syncBombRound,
  unbindBombHold,
  updateBombVisuals,
  type BombHoldState,
} from './bomb.ts';
import {
  beginHoldAction,
  getActiveHoldAction,
  getHoldActionCandidate,
  getHoldActionProgress,
  resetHoldActions,
  setHoldActionSender,
} from './hold-action.ts';

const SITES: RoundState['sites'] = [
  { id: 'A', x: 10, z: 0, radius: 4 },
  { id: 'B', x: -10, z: 0, radius: 4 },
];

const round = (patch: Partial<RoundState> = {}): RoundState => ({
  round: 1,
  attackers: 0,
  phase: 'live',
  remainingMs: 100_000,
  wins: [0, 0],
  sites: SITES,
  bomb: null,
  action: null,
  winner: null,
  reason: null,
  ...patch,
});

const hold = (patch: Partial<BombHoldState> = {}): BombHoldState => ({
  round: round(),
  myId: 'me',
  myTeam: 0,
  canAct: true,
  x: 10,
  y: 0,
  z: 0,
  active: null,
  ...patch,
});

const planted = (patch: Partial<RoundState> = {}): RoundState =>
  round({ phase: 'planted', bomb: { site: 'A', x: 10, y: 0, z: 0 }, ...patch });

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  resetHoldActions();
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    cb(0);
    return 0;
  });
});

afterEach(() => {
  clearBomb();
  resetHoldActions();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('plant / defuse offer', () => {
  it('finds the site under a position', () => {
    expect(siteAt(SITES, 12, 1)?.id).toBe('A');
    expect(siteAt(SITES, -10, 3.9)?.id).toBe('B');
    expect(siteAt(SITES, 0, 0)).toBeNull();
    expect(siteAt(SITES, 14.2, 0, 0.5)?.id).toBe('A');
  });

  it('offers planting to living attackers inside a site during the live phase', () => {
    expect(bombHoldCandidate(hold())).toEqual({ kind: 'plant', label: 'PLANT' });
    expect(bombHoldCandidate(hold({ x: 0 }))).toBeNull();
    expect(bombHoldCandidate(hold({ myTeam: 1 }))).toBeNull();
    expect(bombHoldCandidate(hold({ canAct: false }))).toBeNull();
    expect(bombHoldCandidate(hold({ round: round({ phase: 'pre' }) }))).toBeNull();
    expect(bombHoldCandidate(hold({ round: null }))).toBeNull();
  });

  it('starts just inside the zone but keeps a running plant offered a bit past it', () => {
    expect(bombHoldCandidate(hold({ x: 13.95 }))).toBeNull();
    expect(bombHoldCandidate(hold({ x: 14.2, active: 'plant' }))?.kind).toBe('plant');
  });

  it('hides the offer while someone else plants or defuses', () => {
    const busy = round({ action: { kind: 'plant', player: 'mate', remainingMs: 1000 } });
    expect(bombHoldCandidate(hold({ round: busy }))).toBeNull();
    const mine = round({ action: { kind: 'plant', player: 'me', remainingMs: 1000 } });
    expect(bombHoldCandidate(hold({ round: mine, active: 'plant' }))?.kind).toBe('plant');
  });

  it('offers defusing to defenders near the planted bomb', () => {
    const r = planted();
    expect(bombHoldCandidate(hold({ round: r, myTeam: 1, x: 11 }))).toEqual({
      kind: 'defuse',
      label: 'DEFUSE',
    });
    expect(bombHoldCandidate(hold({ round: r, myTeam: 1, x: 12 }))).toBeNull();
    expect(bombHoldCandidate(hold({ round: r, myTeam: 1, x: 12, active: 'defuse' }))?.kind).toBe(
      'defuse',
    );
    expect(bombHoldCandidate(hold({ round: r, myTeam: 1, x: 11, y: 3 }))).toBeNull();
    expect(bombHoldCandidate(hold({ round: r, myTeam: 0, x: 11 }))).toBeNull();
    expect(bombHoldCandidate(hold({ round: planted({ bomb: null }), myTeam: 1 }))).toBeNull();
  });

  it('registers with the hold-F registry while bound', () => {
    let current: RoundState | null = round();
    setHoldActionSender({ start: vi.fn(), cancel: vi.fn() });
    f.player.pos.x = 10;
    f.player.pos.z = 0;
    const off = bindBombHold({
      myId: 'me',
      getRound: () => current,
      getMyTeam: () => 0,
      canAct: () => true,
    });
    expect(getBombHoldCandidate()).toEqual({ kind: 'plant', label: 'PLANT' });
    expect(getHoldActionCandidate()?.kind).toBe('plant');
    current = null;
    expect(getHoldActionCandidate()).toBeNull();
    current = round();
    off();
    expect(getBombHoldCandidate()).toBeNull();
    expect(getHoldActionCandidate()).toBeNull();
  });
});

describe('host sync of the local plant / defuse', () => {
  function startPlant(now = 0): { start: ReturnType<typeof vi.fn> } {
    const start = vi.fn();
    setHoldActionSender({ start, cancel: vi.fn() });
    f.player.pos.x = 10;
    bindBombHold({ myId: 'me', getRound: () => round(), getMyTeam: () => 0, canAct: () => true });
    expect(beginHoldAction(now)).toBe(true);
    return { start };
  }

  it('follows the host progress for my action', () => {
    const { start } = startPlant(0);
    expect(start).toHaveBeenCalledWith('plant');
    syncBombHoldAction(
      round({ action: { kind: 'plant', player: 'me', remainingMs: 1000 } }),
      'me',
      100,
    );
    expect(getHoldActionProgress(100)).toBeCloseTo(0.75);
  });

  it('drops my action once planted, on round end or when the host forgot it', () => {
    startPlant(0);
    syncBombHoldAction(planted(), 'me', 4000);
    expect(getActiveHoldAction()).toBeNull();

    resetHoldActions();
    startPlant(0);
    syncBombHoldAction(round({ phase: 'post' }), 'me', 10);
    expect(getActiveHoldAction()).toBeNull();

    resetHoldActions();
    startPlant(0);
    // a snapshot right after the key press may predate the host accepting it
    syncBombHoldAction(round(), 'me', 100);
    expect(getActiveHoldAction()).not.toBeNull();
    syncBombHoldAction(round(), 'me', 1000);
    expect(getActiveHoldAction()).toBeNull();

    resetHoldActions();
    startPlant(0);
    syncBombHoldAction(
      round({ action: { kind: 'plant', player: 'mate', remainingMs: 1000 } }),
      'me',
      50,
    );
    expect(getActiveHoldAction()).toBeNull();
  });

  it('ignores snapshots without a local bomb action', () => {
    expect(() => syncBombHoldAction(round(), 'me', 0)).not.toThrow();
  });

  it('gives up on a start the host silently rejected', () => {
    const cancel = vi.fn();
    setHoldActionSender({ start: vi.fn(), cancel });
    f.player.pos.x = 10;
    bindBombHold({ myId: 'me', getRound: () => round(), getMyTeam: () => 0, canAct: () => true });
    beginHoldAction(0);
    expireStaleBombAction(4000);
    expect(getActiveHoldAction()).not.toBeNull();
    expireStaleBombAction(6000);
    expect(getActiveHoldAction()).toBeNull();
    expect(cancel).toHaveBeenCalledOnce();
    expect(() => expireStaleBombAction(7000)).not.toThrow();
  });
});

describe('visuals', () => {
  it('beeps faster as the fuse runs out', () => {
    expect(beepInterval(90_000)).toBeCloseTo(1);
    expect(beepInterval(0)).toBeCloseTo(0.12);
    expect(beepInterval(45_000)).toBeLessThan(1);
    expect(beepInterval(45_000)).toBeGreaterThan(0.12);
  });

  it('builds site markers once and removes them on clear', () => {
    showBombSites(SITES);
    expect(f.add).toHaveBeenCalledTimes(2);
    const group = f.add.mock.calls[0]![0] as THREE.Group;
    expect(group.name).toBe('bombSiteA');
    expect(group.position.x).toBe(10);
    const sprite = group.children.find((c) => c instanceof THREE.Sprite) as THREE.Sprite;
    expect((sprite.material as THREE.SpriteMaterial).depthTest).toBe(false);
    expect((sprite.material as THREE.SpriteMaterial).map).toBeNull();
    syncBombRound(round(), null, 0); // sites already shown
    expect(f.add).toHaveBeenCalledTimes(2);
    clearBomb();
    expect(f.remove).toHaveBeenCalledTimes(2);
  });

  it('draws the site letters when a canvas context is available', () => {
    const context = {
      beginPath: vi.fn(),
      arc: vi.fn(),
      fill: vi.fn(),
      stroke: vi.fn(),
      fillText: vi.fn(),
    };
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
      context as unknown as CanvasRenderingContext2D,
    );
    showBombSites(SITES);
    expect(context.fillText).toHaveBeenCalledWith('A', 64, 68);
    expect(context.fillText).toHaveBeenCalledWith('B', 64, 68);
    const group = f.add.mock.calls[0]![0] as THREE.Group;
    const sprite = group.children.find((child) => child instanceof THREE.Sprite) as THREE.Sprite;
    expect(sprite.material.map).toBeInstanceOf(THREE.CanvasTexture);
  });

  it('plants the bomb mesh, beeps and blinks while the fuse runs', () => {
    const r = planted({ remainingMs: 90_000 });
    syncBombRound(r, round(), 0);
    expect(getPlantedBombPosition()?.x).toBe(10);
    const adds = f.add.mock.calls.length;
    syncBombRound(r, r, 10); // same bomb: no rebuild
    expect(f.add.mock.calls.length).toBe(adds);

    updateBombVisuals(r, 90_000, 0);
    expect(f.tone).toHaveBeenCalledTimes(1);
    expect(f.tone.mock.calls[0]![5]).toEqual({ x: 10, y: 0, z: 0 });
    updateBombVisuals(r, 89_500, 500);
    expect(f.tone).toHaveBeenCalledTimes(1);
    updateBombVisuals(r, 89_000, 1000);
    expect(f.tone).toHaveBeenCalledTimes(2);
    // near the end the beeps come quickly and higher
    updateBombVisuals(r, 2000, 2000);
    updateBombVisuals(r, 1870, 2130);
    expect(f.tone).toHaveBeenCalledTimes(4);
    expect(f.tone.mock.calls[3]![0]).toBe(2100);

    syncBombRound(round({ round: 2, phase: 'pre' }), r, 3000);
    expect(getPlantedBombPosition()).toBeNull();
  });

  it('detonates with a flash, sound and camera shake when the round ends that way', () => {
    const r = planted();
    syncBombRound(r, round(), 0);
    camera.position.set(12, 1.6, 0);
    syncBombRound({ ...r, phase: 'post', winner: 0, reason: 'detonated' }, r, 100);
    expect(getPlantedBombPosition()).toBeNull();
    expect(f.noise).toHaveBeenCalled();
    expect(document.getElementById('bombFlash')).not.toBeNull();
    const before = camera.position.clone();
    updateBombVisuals(null, 0, 300);
    expect(camera.position.equals(before)).toBe(false);
    camera.position.copy(before);
    updateBombVisuals(null, 0, 5000); // effects over
    expect(camera.position.equals(before)).toBe(true);
    clearBomb();
    expect(document.getElementById('bombFlash')).toBeNull();
  });

  it('does not detonate for other round endings or without a planted bomb', () => {
    syncBombRound(round({ phase: 'post', winner: 1, reason: 'defused' }), planted(), 0);
    expect(f.noise).not.toHaveBeenCalled();
    syncBombRound(round({ phase: 'post', winner: 0, reason: 'detonated' }), round(), 0);
    expect(f.noise).not.toHaveBeenCalled();
  });

  it('skips the camera shake far from the explosion', () => {
    camera.position.set(500, 0, 0);
    detonateBomb(0, 0, 0, 0);
    const before = camera.position.clone();
    updateBombVisuals(null, 0, 100);
    expect(camera.position.equals(before)).toBe(true);
    unbindBombHold();
  });
});
