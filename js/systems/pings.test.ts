// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BoxGeometry, Group, Mesh, MeshBasicMaterial, PerspectiveCamera, Vector3 } from 'three';
import type { PingTarget } from '../net/protocol.ts';

const f = vi.hoisted(() => ({
  add: vi.fn(),
  remove: vi.fn(),
  ray: vi.fn<() => unknown>(() => null),
  targets: vi.fn(() => []),
  send: vi.fn(),
  feedShow: vi.fn(),
  feedClear: vi.fn(),
  avatar: vi.fn<() => { team: number; dead: boolean; group: Group } | null>(() => null),
}));
vi.mock('../core/scene.ts', () => ({
  camera: new PerspectiveCamera(),
  scene: { add: f.add, remove: f.remove },
}));
vi.mock('../entities/enemies.ts', () => ({ enemies: [] }));
vi.mock('../state.ts', () => ({ game: { mode: 'solo' } }));
vi.mock('../world/map.ts', () => ({ getGroundHeight: () => 0 }));
vi.mock('../core/raycaster.ts', () => ({ castImpactRay: f.ray, getImpactTargets: f.targets }));
vi.mock('../net/remote-players.ts', () => ({ getAvatar: f.avatar, getAvatarHitMeshes: () => [] }));
vi.mock('./mp-game.ts', () => ({
  isFriendlyTeam: (team: number) => team === 0,
  sendMultiplayerPing: f.send,
}));
vi.mock('../ui/components/ping-feed.ts', () => ({
  getSoloPingFeed: () => ({ show: f.feedShow, clear: f.feedClear }),
}));
import { camera } from '../core/scene.ts';
import { game } from '../state.ts';
import { acceptPing, clearPings, getPings, pingAtCrosshair, updatePings } from './pings.ts';

describe('ping markers', () => {
  beforeEach(() => {
    clearPings();
    vi.clearAllMocks();
    vi.spyOn(performance, 'now').mockReturnValue(0);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    game.mode = 'solo';
    camera.position.set(1, 2, 3);
  });

  it('creates, replaces, and expires a place ping', () => {
    const place: PingTarget = { kind: 'place', x: 2, y: 1, z: 4 };
    acceptPing(place);
    expect(getPings()).toEqual([place]);
    expect(f.add).toHaveBeenCalledTimes(2);
    vi.spyOn(performance, 'now').mockReturnValue(500);
    updatePings();
    acceptPing(place);
    expect(getPings()).toHaveLength(1);
    expect(f.remove).toHaveBeenCalledTimes(2);
    vi.spyOn(performance, 'now').mockReturnValue(7000);
    updatePings();
    expect(getPings()).toHaveLength(0);
  });

  it('pings empty space locally and sends it in multiplayer', () => {
    pingAtCrosshair();
    expect(getPings()[0]?.kind).toBe('place');
    expect(f.feedShow).toHaveBeenCalledWith('a place');
    clearPings();
    expect(f.feedClear).toHaveBeenCalledOnce();
    game.mode = 'mp';
    pingAtCrosshair();
    expect(f.send).toHaveBeenCalledWith(expect.objectContaining({ kind: 'place' }));
  });

  it('draws the marker icon when a canvas context is available', () => {
    const ctx = {
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 0,
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      closePath: vi.fn(),
      fill: vi.fn(),
      stroke: vi.fn(),
    };
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
      ctx as unknown as CanvasRenderingContext2D,
    );
    acceptPing({ kind: 'place', x: 1, y: 0, z: 1 });
    expect(ctx.fill).toHaveBeenCalledOnce();
    expect(ctx.stroke).toHaveBeenCalledOnce();
  });

  it('tags visible enemy meshes while resolving a solo crosshair ping', async () => {
    const { enemies } = await import('../entities/enemies.ts');
    const enemy = new Group();
    const mesh = new Mesh(new BoxGeometry(), new MeshBasicMaterial());
    enemy.add(mesh);
    enemies.push(enemy);
    f.ray.mockReturnValue(null);
    pingAtCrosshair();
    expect(mesh.userData.pingEnemy).toBe(enemy);
    expect(getPings()[0]?.kind).toBe('place');
    enemies.length = 0;
  });

  it('sends enemy pings for opposing avatars and falls back for allies', () => {
    game.mode = 'mp';
    f.avatar.mockReturnValue({ team: 1, dead: false, group: new Group() });
    f.ray.mockReturnValue({
      object: { userData: { playerId: 'remote' } },
      point: new Vector3(2, 1, 3),
    });
    pingAtCrosshair();
    expect(f.send).toHaveBeenCalledWith({ kind: 'enemy', id: 'remote' });
    expect(getPings()).toHaveLength(0);

    f.send.mockClear();
    f.avatar.mockReturnValue({ team: 0, dead: false, group: new Group() });
    pingAtCrosshair();
    expect(f.send).toHaveBeenCalledWith(expect.objectContaining({ kind: 'place' }));
  });

  it('hides enemy markers for invisible enemies and drops dead mp avatars', async () => {
    const { enemies } = await import('../entities/enemies.ts');
    const invisible = new Group();
    invisible.visible = false;
    const parent = new Group();
    parent.add(invisible);
    enemies.push(invisible);
    acceptPing({ kind: 'enemy', id: invisible.uuid });
    updatePings();
    expect(getPings()).toHaveLength(1);
    enemies.length = 0;

    game.mode = 'mp';
    f.avatar.mockReturnValue({ team: 1, dead: true, group: new Group() });
    acceptPing({ kind: 'enemy', id: 'dead' });
    updatePings();
    expect(getPings()).toHaveLength(0);
  });

  it('draws enemy markers in red and labels unnamed enemies', async () => {
    const ctx = {
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 0,
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      closePath: vi.fn(),
      fill: vi.fn(),
      stroke: vi.fn(),
    };
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
      ctx as unknown as CanvasRenderingContext2D,
    );
    acceptPing({ kind: 'enemy', id: 'plain' });
    expect(ctx.fillStyle).toBe('#df1025');

    const { enemies } = await import('../entities/enemies.ts');
    const enemy = new Group();
    const mesh = new Mesh(new BoxGeometry(), new MeshBasicMaterial());
    enemy.add(mesh);
    enemies.push(enemy);
    f.ray.mockReturnValue({ object: mesh, point: new Vector3(), face: null });
    pingAtCrosshair();
    expect(f.feedShow).toHaveBeenCalledWith('an enemy');
    enemies.length = 0;
  });

  it('falls back to a place ping for non-avatar mp hits and non-group targets', () => {
    game.mode = 'mp';
    f.ray.mockReturnValue({
      object: { userData: { playerId: 42 } },
      point: new Vector3(1, 2, 3),
    });
    pingAtCrosshair();
    expect(f.send).toHaveBeenCalledWith(expect.objectContaining({ kind: 'place' }));

    game.mode = 'solo';
    f.send.mockClear();
    const mesh = new Mesh(new BoxGeometry(), new MeshBasicMaterial());
    f.ray.mockReturnValue({ object: mesh, point: new Vector3(1, 2, 3), face: null });
    pingAtCrosshair();
    expect(getPings()[0]?.kind).toBe('place');
    expect(f.feedShow).toHaveBeenCalledWith('a place');
  });

  it('tracks a visible enemy and removes its marker when the enemy disappears', async () => {
    const { enemies } = await import('../entities/enemies.ts');
    const enemy = new Group();
    enemy.name = 'Guard';
    const parent = new Group();
    parent.add(enemy);
    enemies.push(enemy);
    f.ray.mockReturnValue({ object: { userData: { pingEnemy: enemy } }, point: new Vector3() });
    pingAtCrosshair();
    expect(getPings()).toEqual([{ kind: 'enemy', id: enemy.uuid }]);
    expect(f.feedShow).toHaveBeenCalledWith('Guard');
    parent.remove(enemy);
    updatePings();
    expect(getPings()).toHaveLength(0);
    enemies.length = 0;
  });
});
