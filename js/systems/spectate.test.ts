// @vitest-environment jsdom
import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FirstPersonView, PlayerInfo } from '../net/protocol.ts';

interface AvatarFixture {
  id: string;
  group: THREE.Group;
  team: 0 | 1;
  alive: boolean;
  downed: boolean;
  body: THREE.Group;
  tag: THREE.Sprite;
  pitch: number;
  eyeHeight: number;
  view?: FirstPersonView;
}

const f = vi.hoisted(() => ({ avatars: [] as AvatarFixture[] }));

vi.mock('../core/scene.ts', async () => {
  const three = await import('three');
  return { camera: new three.PerspectiveCamera() };
});
vi.mock('../net/remote-players.ts', () => ({
  getAvatarList: () => f.avatars,
  getAvatar: (id: string) => f.avatars.find((a) => a.id === id),
  getAvatarPose: (id: string) => f.avatars.find((a) => a.id === id),
}));
vi.mock('../world/map.ts', () => ({ mapColliders: [], getMapHalf: () => 30 }));
vi.mock('./spectate-viewmodel.ts', () => ({
  resetSpectatorViewmodel: vi.fn(),
  spectateShot: vi.fn(),
  updateSpectatorViewmodel: vi.fn(),
}));

import { camera } from '../core/scene.ts';
import { spectateShot, updateSpectatorViewmodel } from './spectate-viewmodel.ts';
import {
  cycleSpectateTarget,
  getSpectateTargetId,
  isSpectating,
  nextSpectateTarget,
  notifySpectateShot,
  spectateCandidates,
  startSpectating,
  stopSpectating,
  updateSpectate,
} from './spectate.ts';

const info = (id: string, team: 0 | 1, alive = true): PlayerInfo => ({
  id,
  name: id.toUpperCase(),
  team,
  kills: 0,
  deaths: 0,
  alive,
});

function avatar(id: string, team: 0 | 1, x: number, z: number, yaw = 0): AvatarFixture {
  const group = new THREE.Group();
  group.position.set(x, 0, z);
  group.rotation.y = yaw + Math.PI;
  return {
    id,
    group,
    team,
    alive: true,
    downed: false,
    body: new THREE.Group(),
    tag: new THREE.Sprite(),
    pitch: 0,
    eyeHeight: 1.6,
  };
}

let players: PlayerInfo[] = [];
const onTargetChange = vi.fn();

function start(): void {
  startSpectating({ myId: 'me', getMyTeam: () => 0, getPlayers: () => players, onTargetChange });
}

beforeEach(() => {
  onTargetChange.mockClear();
  players = [info('me', 0, false), info('m1', 0), info('m2', 0), info('e1', 1)];
  f.avatars = [avatar('m1', 0, 5, 0), avatar('m2', 0, -5, 0), avatar('e1', 1, 0, 9)];
  camera.position.set(0, 2, 0);
});

afterEach(() => stopSpectating());

describe('target selection', () => {
  it('prefers living teammates and falls back to anyone alive', () => {
    const visible = new Set(['m1', 'm2', 'e1']);
    expect(spectateCandidates(players, visible, 'me', 0).map((c) => c.id)).toEqual(['m1', 'm2']);
    const noMates = [info('me', 0), info('m1', 0, false), info('e1', 1)];
    expect(spectateCandidates(noMates, visible, 'me', 0).map((c) => c.id)).toEqual(['e1']);
    expect(spectateCandidates(players, new Set(['e1']), 'me', 0).map((c) => c.id)).toEqual(['e1']);
    expect(spectateCandidates(players, new Set(), 'me', 0)).toEqual([]);
  });

  it('cycles forwards and backwards with wrap-around', () => {
    const list = [
      { id: 'a', name: 'A', team: 0 as const },
      { id: 'b', name: 'B', team: 0 as const },
      { id: 'c', name: 'C', team: 0 as const },
    ];
    expect(nextSpectateTarget(list, null)).toBe('a');
    expect(nextSpectateTarget(list, null, -1)).toBe('c');
    expect(nextSpectateTarget(list, 'a')).toBe('b');
    expect(nextSpectateTarget(list, 'c')).toBe('a');
    expect(nextSpectateTarget(list, 'a', -1)).toBe('c');
    expect(nextSpectateTarget(list, 'gone')).toBe('a');
    expect(nextSpectateTarget([], 'a')).toBeNull();
  });
});

describe('spectating', () => {
  it('follows the first teammate and cycles with clicks and Space', () => {
    expect(isSpectating()).toBe(false);
    start();
    expect(isSpectating()).toBe(true);
    expect(getSpectateTargetId()).toBe('m1');
    expect(onTargetChange).toHaveBeenLastCalledWith('M1');

    document.dispatchEvent(new MouseEvent('mousedown', { button: 0 }));
    expect(getSpectateTargetId()).toBe('m2');
    document.dispatchEvent(new MouseEvent('mousedown', { button: 2 }));
    expect(getSpectateTargetId()).toBe('m1');
    document.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', key: ' ' }));
    expect(getSpectateTargetId()).toBe('m2');
    document.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', key: ' ', repeat: true }));
    document.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW', key: 'w' }));
    document.dispatchEvent(new MouseEvent('mousedown', { button: 1 }));
    expect(getSpectateTargetId()).toBe('m2');

    start(); // already spectating: no reset
    expect(getSpectateTargetId()).toBe('m2');
  });

  it('follows the target eye position and look direction, hiding its body', () => {
    f.avatars[0]!.pitch = 0.4;
    f.avatars[0]!.eyeHeight = 1.05;
    start();
    updateSpectate(0.016);
    expect(camera.position.x).toBeCloseTo(5);
    expect(camera.position.z).toBeCloseTo(0);
    expect(camera.position.y).toBeCloseTo(1.05);
    const dir = new THREE.Vector3();
    camera.getWorldDirection(dir);
    expect(dir.z).toBeLessThan(0);
    expect(dir.y).toBeCloseTo(Math.sin(0.4));
    expect(f.avatars[0]!.body.visible).toBe(false);
    cycleSpectateTarget();
    updateSpectate(0.016);
    expect(f.avatars[0]!.body.visible).toBe(true);
    expect(f.avatars[1]!.body.visible).toBe(false);
    stopSpectating();
    expect(f.avatars[1]!.body.visible).toBe(true);
  });

  it('uses the relayed camera effects and forwards only the watched player shots', () => {
    f.avatars[0]!.view = {
      position: [0, 0, 0],
      rotation: [0, 0, 0],
      cameraOffset: [0.1, 0.2, 0.3],
      cameraRotation: [0.3, 0.7, 0.1],
      fov: 40,
      visible: true,
      ads: 1,
      reload: 0,
      bolt: 0,
      reloadBolt: false,
      knifeSwing: 0,
      hand: 1,
    };
    start();
    updateSpectate(0.016);
    expect(camera.position.toArray()).toEqual([5.1, 1.8, 0.3]);
    expect(camera.rotation.x).toBeCloseTo(0.3);
    expect(camera.rotation.y).toBeCloseTo(0.7);
    expect(updateSpectatorViewmodel).toHaveBeenLastCalledWith(f.avatars[0], 0.016);
    vi.mocked(spectateShot).mockClear();
    notifySpectateShot('m2', 'left');
    expect(spectateShot).not.toHaveBeenCalled();
    notifySpectateShot('m1', 'left');
    expect(spectateShot).toHaveBeenCalledWith('left');
  });

  it('moves on when the target dies and uses an overview when nobody is left', () => {
    start();
    players = players.map((p) => (p.id === 'm1' ? { ...p, alive: false } : p));
    updateSpectate(0.1);
    expect(getSpectateTargetId()).toBe('m2');
    expect(onTargetChange).toHaveBeenLastCalledWith('M2');

    players = players.map((p) => (p.id === 'm2' ? { ...p, alive: false } : p));
    updateSpectate(0.1);
    expect(getSpectateTargetId()).toBe('e1');

    players = players.map((p) => ({ ...p, alive: false }));
    updateSpectate(0.1);
    expect(getSpectateTargetId()).toBeNull();
    expect(onTargetChange).toHaveBeenLastCalledWith(null);
    updateSpectate(1);
    expect(camera.position.y).toBeGreaterThan(10);
  });

  it('stops listening for input when stopped', () => {
    start();
    stopSpectating();
    expect(isSpectating()).toBe(false);
    expect(getSpectateTargetId()).toBeNull();
    expect(onTargetChange).toHaveBeenLastCalledWith(null);
    document.dispatchEvent(new MouseEvent('mousedown', { button: 0 }));
    cycleSpectateTarget(1);
    updateSpectate(0.1);
    expect(getSpectateTargetId()).toBeNull();
    stopSpectating();
  });
});
