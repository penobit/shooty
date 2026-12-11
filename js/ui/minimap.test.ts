// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { updateMinimap } from './minimap.ts';

interface AvatarFixture {
  id: string;
  alive: boolean;
  team: 0 | 1;
  group: {
    position: { x: number; z: number };
    visible: boolean;
    userData: { lastShotAt?: number };
  };
}

const fixtures = vi.hoisted(() => ({
  game: { started: false, mode: 'solo' as 'solo' | 'mp' },
  player: { pos: { x: 0, z: 0 }, yaw: 0 },
  enemies: [] as Array<{
    uuid: string;
    position: { x: number; z: number };
    userData: { lastShotAt?: number };
  }>,
  pings: [] as Array<{ kind: 'place' | 'enemy'; id?: string; x?: number; z?: number }>,
  avatars: [] as AvatarFixture[],
  ffa: false,
  round: null as null | {
    phase: 'live' | 'planted';
    sites: { id: 'A' | 'B'; x: number; z: number; radius: number }[];
    bomb: { site: 'A' | 'B'; x: number; y: number; z: number } | null;
  },
}));

vi.mock('../state.ts', () => ({ game: fixtures.game }));
vi.mock('../entities/player.ts', () => ({ player: fixtures.player }));
vi.mock('../entities/enemies.ts', () => ({ enemies: fixtures.enemies }));
vi.mock('../world/map.ts', () => ({ walls: [[0, 0, 2, 2]] }));
vi.mock('../net/remote-players.ts', () => ({
  getAvatar: (id: string | undefined) => fixtures.avatars.find((a) => a.id === id),
  getAvatarList: () => fixtures.avatars,
}));
vi.mock('../systems/mp-game.ts', () => ({
  getMpRound: () => fixtures.round,
  isFriendlyTeam: (team: number) => !fixtures.ffa && team === 0,
}));
vi.mock('../systems/pings.ts', () => ({ getPings: () => fixtures.pings }));

const context = {
  setTransform: vi.fn(),
  clearRect: vi.fn(),
  save: vi.fn(),
  translate: vi.fn(),
  scale: vi.fn(),
  rotate: vi.fn(),
  fillRect: vi.fn(),
  restore: vi.fn(),
  beginPath: vi.fn(),
  arc: vi.fn(),
  fill: vi.fn(),
  stroke: vi.fn(),
  moveTo: vi.fn(),
  lineTo: vi.fn(),
  closePath: vi.fn(),
  fillText: vi.fn(),
  strokeText: vi.fn(),
  strokeRect: vi.fn(),
  globalAlpha: 1,
  font: '',
  textAlign: '',
  textBaseline: '',
  fillStyle: '',
  strokeStyle: '',
  lineWidth: 0,
};

function connectMinimap(): HTMLElement {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
    context as unknown as CanvasRenderingContext2D,
  );
  const minimap = document.createElement('game-minimap');
  document.body.append(minimap);
  return minimap;
}

function avatar(overrides: Partial<AvatarFixture> & Pick<AvatarFixture, 'id'>): AvatarFixture {
  return {
    alive: true,
    team: 0,
    group: {
      position: { x: 1, z: 2 },
      visible: true,
      userData: {},
    },
    ...overrides,
  };
}

afterEach(() => {
  document.body.replaceChildren();
  fixtures.game.started = false;
  fixtures.game.mode = 'solo';
  fixtures.enemies.length = 0;
  fixtures.pings.length = 0;
  fixtures.avatars.length = 0;
  fixtures.ffa = false;
  fixtures.round = null;
  fixtures.player.pos.x = 0;
  fixtures.player.pos.z = 0;
  fixtures.player.yaw = 0;
  vi.restoreAllMocks();
});

it('requires a connected minimap and hides it before the game starts', () => {
  expect(() => updateMinimap()).toThrow('Minimap component is not connected');
  const minimap = connectMinimap();
  updateMinimap();
  expect(minimap.querySelector('canvas')?.style.display).toBe('none');
});

it('reuses its canvas when reconnected', () => {
  const minimap = connectMinimap();
  minimap.remove();
  document.body.append(minimap);
  expect(minimap.querySelectorAll('canvas')).toHaveLength(1);
});

it('draws the world, enemies, pings, and player arrow', () => {
  const minimap = connectMinimap();
  fixtures.game.started = true;
  fixtures.enemies.push(
    {
      uuid: 'enemy',
      position: { x: 2, z: 3 },
      userData: { lastShotAt: performance.now() / 1000 },
    },
    { uuid: 'quiet', position: { x: 4, z: 5 }, userData: {} },
    { uuid: 'stale', position: { x: 6, z: 7 }, userData: { lastShotAt: 0 } },
  );
  fixtures.pings.push(
    { kind: 'enemy', id: 'enemy' },
    { kind: 'enemy', id: 'missing' },
    { kind: 'place', x: 3, z: 3 },
  );
  updateMinimap();
  expect(minimap.querySelector('canvas')?.style.display).toBe('block');
  expect(context.fillRect).toHaveBeenCalled();
  expect(context.arc).toHaveBeenCalled();
  expect(context.moveTo).toHaveBeenCalled();
  expect(context.restore).toHaveBeenCalled();
});

it('always shows solo enemies, pinning distant ones to the minimap edge', () => {
  const minimap = connectMinimap();
  fixtures.game.started = true;

  fixtures.enemies.push({ uuid: 'near', position: { x: 5, z: 0 }, userData: {} });
  updateMinimap();
  expect(context.arc).toHaveBeenCalledWith(100, 80, 4, 0, Math.PI * 2);

  context.arc.mockClear();
  fixtures.enemies.length = 0;
  fixtures.enemies.push({ uuid: 'edge', position: { x: 50, z: 0 }, userData: {} });
  updateMinimap();
  expect(context.arc).toHaveBeenCalledWith(152, 80, 4, 0, Math.PI * 2);

  context.arc.mockClear();
  fixtures.enemies.length = 0;
  fixtures.enemies.push({ uuid: 'far', position: { x: 200, z: 0 }, userData: { lastShotAt: 0 } });
  updateMinimap();
  expect(context.arc).toHaveBeenCalledWith(152, 80, 4, 0, Math.PI * 2);
  expect(minimap.querySelector('canvas')?.style.display).toBe('block');
});

it('skips multiplayer opponent shots that are out of reveal range', () => {
  connectMinimap();
  fixtures.game.started = true;
  fixtures.game.mode = 'mp';
  const now = performance.now() / 1000;

  fixtures.avatars.push(
    avatar({
      id: 'edge',
      team: 1,
      group: { position: { x: 50, z: 0 }, visible: true, userData: { lastShotAt: now } },
    }),
  );
  updateMinimap();
  expect(context.arc).toHaveBeenCalledWith(152, 80, 4, 0, Math.PI * 2);

  context.arc.mockClear();
  fixtures.avatars.length = 0;
  fixtures.avatars.push(
    avatar({
      id: 'far',
      team: 1,
      group: { position: { x: 61, z: 0 }, visible: true, userData: { lastShotAt: now } },
    }),
  );
  updateMinimap();
  expect(context.arc).not.toHaveBeenCalled();
});

it('draws teammates and revealed opponents in multiplayer', () => {
  const minimap = connectMinimap();
  fixtures.game.started = true;
  fixtures.game.mode = 'mp';
  const now = performance.now() / 1000;
  fixtures.avatars.push(
    avatar({ id: 'dead', alive: false }),
    avatar({ id: 'mate', team: 0 }),
    avatar({
      id: 'visible-enemy',
      team: 1,
      group: { position: { x: 4, z: 4 }, visible: true, userData: { lastShotAt: now } },
    }),
    avatar({
      id: 'quiet-enemy',
      team: 1,
      group: { position: { x: 5, z: 5 }, visible: true, userData: {} },
    }),
    avatar({
      id: 'hidden-enemy',
      team: 1,
      group: { position: { x: 6, z: 6 }, visible: false, userData: { lastShotAt: now } },
    }),
  );
  fixtures.pings.push(
    { kind: 'place', x: 2, z: 2 },
    { kind: 'enemy', id: 'mate' },
    { kind: 'enemy', id: 'visible-enemy' },
    { kind: 'enemy', id: 'hidden-enemy' },
    { kind: 'enemy', id: 'unknown' },
  );
  updateMinimap();
  expect(minimap.querySelector('canvas')?.style.display).toBe('block');
  expect(context.arc).toHaveBeenCalled();
  expect(context.fill).toHaveBeenCalled();
});

it('treats every other player as an opponent in free for all', () => {
  connectMinimap();
  fixtures.game.started = true;
  fixtures.game.mode = 'mp';
  fixtures.ffa = true;
  fixtures.avatars.push(avatar({ id: 'same-team', team: 0 }));
  context.arc.mockClear();
  updateMinimap();
  // a quiet opponent is not revealed, unlike a teammate dot
  expect(context.arc).not.toHaveBeenCalled();
});

it('draws bomb sites with letters and the planted bomb', () => {
  connectMinimap();
  fixtures.game.started = true;
  fixtures.game.mode = 'mp';
  fixtures.round = {
    phase: 'planted',
    sites: [
      { id: 'A', x: 5, z: 0, radius: 4 },
      { id: 'B', x: -80, z: 0, radius: 4 },
    ],
    bomb: { site: 'A', x: 5, y: 0, z: 0 },
  };
  context.arc.mockClear();
  context.fillText.mockClear();
  context.strokeRect.mockClear();
  updateMinimap();
  expect(context.arc).toHaveBeenCalledWith(5, 0, 4, 0, Math.PI * 2);
  expect(context.fillText).toHaveBeenCalledWith('A', expect.any(Number), expect.any(Number));
  // the far site is pinned inside the minimap
  const b = context.fillText.mock.calls.find((call) => call[0] === 'B')!;
  expect(b[1]).toBeGreaterThanOrEqual(0);
  expect(b[1]).toBeLessThanOrEqual(160);
  expect(context.strokeRect).toHaveBeenCalledOnce();
});
