// @vitest-environment jsdom
import * as THREE from 'three';
import { camera, scene } from '../core/scene.ts';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { TEAM_COLORS, type PoseState } from './protocol.ts';
import {
  avatarDamaged,
  avatarShot,
  clearAvatars,
  ensureAvatar,
  getAvatar,
  getAvatarColliders,
  getAvatarHitMeshes,
  getAvatarList,
  getAvatarPosition,
  getAvatarTeam,
  getAvatarWeapon,
  pushPoses,
  isAvatarDowned,
  isFfaMode,
  removeAvatar,
  setAvatarDead,
  setAvatarDowned,
  setFfaMode,
  setTeammateTagsVisible,
  syncRoster,
  teleportAvatar,
  updateAvatars,
} from './remote-players.ts';

vi.mock('../core/scene.ts', () => ({
  scene: new THREE.Scene(),
  camera: new THREE.PerspectiveCamera(),
}));
vi.mock('../core/raycaster.ts', () => ({
  getImpactTargets: (actors: THREE.Object3D[]) => actors,
  castImpactRay: (
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    targets: THREE.Object3D[],
    far: number,
  ) => new THREE.Raycaster(origin, direction, 0, far).intersectObjects(targets, false)[0],
}));
const traversalMocks = vi.hoisted(() => ({ apply: vi.fn(), shatter: vi.fn(() => true) }));
vi.mock('../systems/traversal-pose.ts', () => ({ applyTraversalPose: traversalMocks.apply }));
vi.mock('../entities/glass.ts', () => ({ shatterGlassAt: traversalMocks.shatter }));
vi.mock('../audio/audio.ts', () => ({
  playTone: vi.fn(),
  playNoise: vi.fn(),
  playGunshot: vi.fn(),
}));
vi.mock('../audio/sounds.ts', () => {
  const sound = (): void => undefined;
  return {
    sounds: {
      pistolShot: vi.fn(sound),
      arShot: vi.fn(sound),
      sniperShot: vi.fn(sound),
      shotgunShot: vi.fn(sound),
      enemyShot: vi.fn(sound),
      hit: vi.fn(sound),
      kill: vi.fn(sound),
      damage: vi.fn(sound),
      reloadStart: vi.fn(sound),
      reloadEnd: vi.fn(sound),
      switchWeapon: vi.fn(sound),
      pistolBolt: vi.fn(sound),
      arBolt: vi.fn(sound),
      sniperBolt: vi.fn(sound),
      mp5Bolt: vi.fn(sound),
      step: vi.fn(sound),
      enemyStep: vi.fn(sound),
      jump: vi.fn(sound),
      land: vi.fn(sound),
      empty: vi.fn(sound),
    },
  };
});
vi.mock('../models/weapons/firearms.ts', () => ({
  displayHeldFirearm: vi.fn(),
  selectWorldPistolMuzzle: vi.fn(),
}));
vi.mock('../systems/enemy-ai.ts', () => ({
  animateWalk: vi.fn(),
  poseUpper: vi.fn(),
  triggerShotFx: vi.fn(),
  PRONE_BODY_ANGLE: 1.42,
  PRONE_BODY_LIFT: 0.3,
}));

function joint(): THREE.Group {
  return new THREE.Group();
}

function buildTestBody(): THREE.Group {
  const body = new THREE.Group();
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
  body.add(mesh);
  const hitMaterial = new THREE.MeshBasicMaterial({ map: new THREE.Texture() });
  body.userData = {
    handR: joint(),
    eyes: [new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial())],
    muzzleFlash: joint(),
    gun: joint(),
    hips: joint(),
    upper: joint(),
    head: joint(),
    armL: joint(),
    armR: joint(),
    elbowL: joint(),
    elbowR: joint(),
    legL: joint(),
    legR: joint(),
    kneeL: joint(),
    kneeR: joint(),
    footL: joint(),
    footR: joint(),
    hitMaterial,
    flashT: 0,
    recoilT: 0,
    sinceShot: 0,
    aimBlend: 1,
  };
  return body;
}

function hitMaterialsFor(body: THREE.Group): THREE.MeshBasicMaterial[] {
  return [body.userData.hitMaterial as THREE.MeshBasicMaterial, new THREE.MeshBasicMaterial()];
}

vi.mock('../models/characters/enemy.ts', () => ({
  buildEnemyModel: () => buildTestBody(),
  disposeEnemyModel: vi.fn(),
  getEnemyRenderResources: (body: THREE.Group) => ({ hitMaterials: hitMaterialsFor(body) }),
  setEnemyHitFlash: vi.fn(),
}));
vi.mock('../models/weapons/knife.ts', () => ({
  buildKnife: () => {
    const knife = new THREE.Group();
    knife.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial()));
    return knife;
  },
}));

const pose: PoseState = {
  x: 2,
  y: 1,
  z: 3,
  yaw: 0,
  pitch: 0,
  moving: false,
  sprinting: false,
  crouched: false,
  prone: false,
  sliding: false,
  weapon: 'pistol',
};

beforeAll(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
});

afterEach(() => clearAvatars());

it('creates, reuses, updates, and removes remote avatars with the roster', () => {
  const info = { id: 'alice', name: 'Alice', team: 0 as const };
  const first = ensureAvatar(info);
  expect(ensureAvatar(info)).toBe(first);
  expect(getAvatarTeam('alice')).toBe(0);
  expect(getAvatarList()).toHaveLength(1);
  syncRoster([info, { id: 'self', name: 'Me', team: 0 }], 'self');
  expect(getAvatar('self')).toBeUndefined();
  const changed = ensureAvatar({ ...info, name: 'Alice 2' });
  expect(changed).not.toBe(first);
  syncRoster([], 'self');
  expect(getAvatar('alice')).toBeUndefined();
  removeAvatar('missing');
});

it('tracks poses, deaths, teleports, tags, and collision bodies', () => {
  const avatar = ensureAvatar({ id: 'bob', name: 'Bob', team: 1 });
  pushPoses({ bob: pose, missing: pose });
  expect(avatar.buffer).toHaveLength(1);
  teleportAvatar('bob', 4, 2, 6, 0, 'pistol');
  expect(getAvatarPosition('bob')?.toArray()).toEqual([4, 2, 6]);
  expect(getAvatarWeapon('bob')).toBe('pistol');
  expect(getAvatarColliders()).toHaveLength(1);
  setTeammateTagsVisible(1);
  expect(avatar.tag.renderOrder).toBe(0);
  avatarDamaged('bob');
  expect(avatar.hitFlash).toBeGreaterThan(0);
  setAvatarDead('bob', true);
  expect(avatar.group.visible).toBe(false);
  expect(avatar.buffer).toHaveLength(0);
  expect(getAvatarColliders()).toHaveLength(0);
  pushPoses({ bob: pose });
  expect(avatar.buffer).toHaveLength(0);
  teleportAvatar('bob', 0, 0, 0, 0);
  expect(avatar.group.visible).toBe(true);
});

it('clears stale body and waist offsets on respawn and regular posing', () => {
  const avatar = ensureAvatar({ id: 'bob', name: 'Bob', team: 1 });
  const { hips, upper, kneeL } = avatar.body.userData;
  avatar.proneBlend = 1;
  avatar.crouchBlend = 1;
  avatar.slideBlend = 1;
  avatar.body.rotation.x = 1.42;
  hips.position.y = -0.5;
  kneeL.rotation.x = 1.3;
  upper.position.set(0.2, 0.5, -0.8);
  teleportAvatar('bob', 4, 2, 6, 0);
  expect(avatar.body.rotation.x).toBe(0);
  expect(avatar.proneBlend + avatar.crouchBlend + avatar.slideBlend).toBe(0);
  expect(upper.position.toArray()).toEqual([0, 0, 0]);
  expect(hips.position.y).toBe(0);
  expect(kneeL.rotation.x).toBe(0);

  upper.position.z = -0.8;
  hips.position.y = -0.08;
  updateAvatars(0.016);
  expect(upper.position.toArray()).toEqual([0, -0.08, 0]);
});

it('draws name tags with a 2d canvas context', () => {
  const ctx = {
    fillStyle: '',
    font: '',
    textAlign: '',
    textBaseline: '',
    fillRect: vi.fn(),
    fillText: vi.fn(),
  };
  const getContext = vi.mocked(HTMLCanvasElement.prototype['getContext']);
  getContext.mockReturnValue(ctx as unknown as CanvasRenderingContext2D);
  syncRoster(
    [
      { id: 'long', name: 'A very long player name indeed', team: 1 },
      { id: 'short', name: 'Short', team: 0 },
      { id: 'self', name: 'Me', team: 1 },
    ],
    'self',
  );
  getContext.mockReturnValue(null);
  expect(ctx.fillText).toHaveBeenCalledWith('A very long pla…', 128, 28);
  expect(ctx.fillText).toHaveBeenCalledWith('TEAMMATE', 128, 50);
  expect(ctx.fillText).toHaveBeenCalledWith('Short', 128, 28);
  expect(ctx.fillText).toHaveBeenCalledWith('ENEMY', 128, 50);
});

it('keeps a bounded pose buffer and ignores missing or dead players', () => {
  const avatar = ensureAvatar({ id: 'buf', name: 'Buf', team: 0 });
  for (let i = 0; i < 30; i++) pushPoses({ buf: pose });
  expect(avatar.buffer).toHaveLength(24);
  pushPoses({ unknown: pose });
  setAvatarDead('buf', true);
  pushPoses({ buf: pose });
  expect(avatar.buffer).toHaveLength(0);
  setAvatarDead('missing', true);
  setAvatarDead('buf', false);
  avatarDamaged('missing');
  teleportAvatar('missing', 0, 0, 0, 0);
});

it('renders teammates blue and enemies red from the viewer perspective', () => {
  const blue = ensureAvatar({ id: 'blue', name: 'Blue', team: 1 });
  ensureAvatar({ id: 'red', name: 'Red', team: 0 });
  setTeammateTagsVisible(1);
  expect(blue.friendly).toBe(true);
  expect(blue.body.userData.eyes[0].material.color.getHex()).toBe(TEAM_COLORS[1]);
  expect(blue.tag.material.depthTest).toBe(true);
  expect(blue.tag.renderOrder).toBe(0);
  const red = getAvatar('red');
  expect(red?.friendly).toBe(false);
  expect(red?.body.userData.eyes[0].material.color.getHex()).toBe(TEAM_COLORS[0]);
  expect(red?.tag.material.depthTest).toBe(true);
  expect(red?.tag.renderOrder).toBe(0);

  // Switch sides: the same avatars now render with the opposite relation.
  setTeammateTagsVisible(0);
  expect(blue.friendly).toBe(false);
  expect(blue.tag.material.depthTest).toBe(true);
  expect(blue.tag.renderOrder).toBe(0);
  expect(red?.friendly).toBe(true);
  expect(red?.tag.material.depthTest).toBe(true);
  expect(red?.tag.renderOrder).toBe(0);

  blue.lastWeapon = 'unarmed';
  expect(getAvatarWeapon('blue')).toBeNull();
});

it('shows tags only for nearby or aimed-at players, without revealing players behind cover', () => {
  camera.position.set(0, 0, 0);
  camera.rotation.set(0, 0, 0);
  const target = ensureAvatar({ id: 'target', name: 'Target', team: 0 });
  const other = ensureAvatar({ id: 'other', name: 'Other', team: 1 });
  teleportAvatar('target', 0, 0, -10, 0);
  teleportAvatar('other', 3, 0, -10, 0);
  expect(target.tag.visible).toBe(false);
  updateAvatars(0.01);
  expect(target.tag.visible).toBe(true);
  expect(other.tag.visible).toBe(false);
  camera.rotation.y = Math.PI / 2;
  updateAvatars(0.01);
  expect(target.tag.visible).toBe(false);
  teleportAvatar('other', 2, 0, 0, 0);
  updateAvatars(0.01);
  expect(other.tag.visible).toBe(true);
  expect(other.tag.material.depthTest).toBe(true);
  setAvatarDead('other', true);
  updateAvatars(0.01);
  expect(other.tag.visible).toBe(false);
  camera.rotation.set(0, 0, 0);
  scene.updateMatrixWorld(true);
});

it('plays shot effects for visible avatars and falls back for unknown weapons', () => {
  const avatar = ensureAvatar({ id: 'shooter', name: 'Shooter', team: 0 });
  avatarShot('missing', 'pistol');
  avatarShot('shooter', 'pistol');

  teleportAvatar('shooter', 0, 0, 0, 0, 'pistol');
  avatarShot('shooter', 'knife');
  expect(avatar.knifeSwing).toBe(0.3);

  teleportAvatar('shooter', 100, 0, 0, 0, 'pistol');
  avatarShot('shooter', 'knife');

  teleportAvatar('shooter', 0, 0, 0, 0, 'pistol');
  avatarShot('shooter', 'elites');
  expect(avatar.firingHand).toBe('right');
  avatarShot('shooter', 'elites');
  expect(avatar.firingHand).toBe('left');
  avatarShot('shooter', 'elites', 'right');
  expect(avatar.firingHand).toBe('right');

  avatarShot('shooter', 'mystery');
  expect(avatar.body.userData.flashT).toBeGreaterThan(0);
  expect(avatar.group.userData.lastShotAt).toBeTypeOf('number');

  teleportAvatar('shooter', 100, 0, 0, 0, 'pistol');
  avatarShot('shooter', 'pistol');
});

it('reports hit meshes only for living, visible avatars', () => {
  ensureAvatar({ id: 'target', name: 'Target', team: 0 });
  teleportAvatar('target', 0, 0, 0, 0);
  const meshes = getAvatarHitMeshes();
  expect(meshes.length).toBeGreaterThan(0);
  expect(meshes.every((mesh) => mesh.userData.playerId === 'target')).toBe(true);
  setAvatarDead('target', true);
  expect(getAvatarHitMeshes()).toHaveLength(0);
});

it('samples raw pose buffers and interpolates between snapshots', () => {
  const avatar = ensureAvatar({ id: 'samples', name: 'Samples', team: 0 });
  const t = performance.now() / 1000;
  const mk = (overrides: Partial<PoseState>): PoseState => ({ ...pose, ...overrides });

  avatar.buffer = [{ t: t - 10, s: mk({}) }];
  updateAvatars(0.01);
  expect(avatar.group.position.x).toBe(2);

  avatar.buffer = [
    { t: t - 10, s: mk({ x: 1 }) },
    { t: t - 5, s: mk({ x: 2 }) },
    { t: t - 0.05, s: mk({ x: 3 }) },
    { t: t + 1, s: mk({ x: 4 }) },
  ];
  updateAvatars(0.01);
  expect(avatar.buffer.length).toBeLessThan(4);

  avatar.buffer = [
    { t: t - 10, s: mk({ x: 1 }) },
    { t: t - 5, s: mk({ x: 2 }) },
  ];
  updateAvatars(0.01);
  expect(avatar.group.position.x).toBe(2);

  avatar.buffer = [
    { t: t - 1, s: mk({ x: 10, sprinting: false }) },
    { t: t + 1, s: mk({ x: 20, sprinting: true }) },
  ];
  updateAvatars(0.01);
  expect(avatar.sprinting).toBe(false);

  avatar.buffer = [
    { t: t - 5, s: mk({ x: 10, sprinting: true }) },
    { t: t - 0.05, s: mk({ x: 20, sprinting: false }) },
  ];
  updateAvatars(0.01);
  expect(avatar.sprinting).toBe(false);

  avatar.buffer = [
    { t: t - 1, s: mk({ yaw: 0 }) },
    { t: t + 1, s: mk({ yaw: Math.PI * 1.5 }) },
  ];
  updateAvatars(0.01);
  expect(avatar.group.rotation.y).toBeCloseTo(0 + (Math.PI * 1.5 - Math.PI * 2) * 0.45 + Math.PI);

  avatar.buffer = [
    { t: t - 1, s: mk({ yaw: 0 }) },
    { t: t + 1, s: mk({ yaw: -Math.PI * 1.5 }) },
  ];
  updateAvatars(0.01);
  expect(avatar.group.rotation.y).toBeCloseTo(0 + Math.PI * 0.5 * 0.45 + Math.PI);
});

it('animates movement states, weapon models, muzzle flash, and hit flash', () => {
  const avatar = ensureAvatar({ id: 'anim', name: 'Anim', team: 0 });
  updateAvatars(0.05);
  expect(avatar.group.visible).toBe(false);
  teleportAvatar('anim', 0, 0, 0, 0);
  updateAvatars(0.05);

  const step = (overrides: Partial<PoseState>): void => {
    avatar.buffer.length = 0;
    pushPoses({ anim: { ...pose, ...overrides } });
    updateAvatars(0.05);
  };

  step({ moving: true, sprinting: true, weapon: 'pistol' });
  expect(avatar.speed).toBeGreaterThan(0);

  step({ moving: true, prone: true, weapon: 'unarmed' });
  step({ moving: true, crouched: true, weapon: 'knife' });
  step({ moving: false, sliding: true, weapon: 'elites' });
  step({ moving: true, sliding: true, weapon: 'knife' });
  step({ moving: true, weapon: 'knife' });
  step({ moving: true, weapon: 'unarmed' });
  step({ moving: true, weapon: 'elites' });

  avatarShot('anim', 'elites');
  updateAvatars(0.05);
  expect(avatar.body.userData.muzzleFlash.visible).toBe(true);

  avatarDamaged('anim');
  updateAvatars(0.05);
  expect(avatar.hitFlash).toBeGreaterThan(0);

  setAvatarDead('anim', true);
  updateAvatars(0.05);
  expect(avatar.group.visible).toBe(false);
});

it('plays remote traversal with non-decreasing progress and breaks window glass once', () => {
  traversalMocks.apply.mockClear();
  traversalMocks.shatter.mockClear();
  const avatar = ensureAvatar({ id: 'climber', name: 'Climber', team: 0 });
  const t = performance.now() / 1000;
  const mk = (tt: number, y: number): PoseState => ({
    ...pose,
    y,
    traversal: { kind: 'window', t: tt },
  });
  avatar.buffer = [
    { t: t - 0.3, s: mk(0.1, 0) },
    { t: t - 0.2, s: mk(0.2, 0.2) },
    { t: t + 5, s: mk(0.9, 1) },
  ];
  const seen: number[] = [];
  for (let i = 0; i < 8; i++) {
    updateAvatars(0.05);
    const call = traversalMocks.apply.mock.calls.at(-1);
    if (call) seen.push(call[2] as number);
  }
  expect(seen.length).toBeGreaterThan(2);
  for (let i = 1; i < seen.length; i++) expect(seen[i]!).toBeGreaterThanOrEqual(seen[i - 1]!);
  expect(traversalMocks.apply.mock.calls[0]![1]).toBe('window');
  expect(traversalMocks.shatter).toHaveBeenCalledTimes(1);
  expect(getAvatarColliders()[0]!.height).toBeLessThan(1.8);
  avatar.buffer = [{ t: t - 1, s: pose }];
  for (let i = 0; i < 40; i++) updateAvatars(0.05);
  expect(avatar.traversalBlend).toBe(0);
});

it('keeps downed avatars hittable and exposes them as downed', () => {
  const avatar = ensureAvatar({ id: 'down', name: 'Down', team: 1 });
  teleportAvatar('down', 0, 0, 0, 0, 'pistol');
  setAvatarDowned('down', true);
  expect(isAvatarDowned('down')).toBe(true);
  for (let i = 0; i < 30; i++) updateAvatars(0.05);
  expect(getAvatarHitMeshes().length).toBeGreaterThan(0);
  expect(getAvatarColliders()).toHaveLength(1);
  expect(getAvatarList()[0]).toMatchObject({ id: 'down', alive: true, downed: true });
  // put away the weapon, lying prone and rolled onto the side
  expect(avatar.body.userData.gun.visible).toBe(false);
  expect(avatar.proneBlend).toBeGreaterThan(0.9);
  expect(avatar.body.rotation.y).toBeGreaterThan(0.3);

  setAvatarDowned('down', false);
  expect(getAvatarList()[0]?.downed).toBe(false);
  setAvatarDowned('down', true);
  setAvatarDead('down', true);
  expect(isAvatarDowned('down')).toBe(false);
  expect(getAvatarHitMeshes()).toHaveLength(0);
});

it('mirrors the host-relayed downed flag and the revive action from poses', () => {
  const avatar = ensureAvatar({ id: 'medic', name: 'Medic', team: 0 });
  pushPoses({ medic: { ...pose, downed: true } });
  expect(avatar.downed).toBe(true);
  pushPoses({ medic: { ...pose } });
  expect(avatar.downed).toBe(false);
  const t = performance.now() / 1000;
  avatar.buffer = [{ t: t - 1, s: { ...pose, action: 'revive' } }];
  for (let i = 0; i < 20; i++) updateAvatars(0.05);
  expect(avatar.actionBlend).toBeGreaterThan(0.9);
  expect(avatar.body.userData.gun.visible).toBe(false);
  expect(avatar.body.userData.hips.position.y).toBeLessThan(-0.3); // kneeling
  avatar.buffer = [{ t: t - 1, s: { ...pose } }];
  for (let i = 0; i < 40; i++) updateAvatars(0.05);
  expect(avatar.actionBlend).toBe(0);
});

it('renders everyone as an enemy in free for all', () => {
  const mate = ensureAvatar({ id: 'mate', name: 'Mate', team: 1 });
  setTeammateTagsVisible(1);
  expect(mate.friendly).toBe(true);
  setFfaMode(true);
  expect(isFfaMode()).toBe(true);
  expect(mate.friendly).toBe(false);
  expect(mate.tag.material.depthTest).toBe(true);
  expect(mate.tag.renderOrder).toBe(0);
  const late = ensureAvatar({ id: 'late', name: 'Late', team: 1 });
  expect(late.friendly).toBe(false);
  setFfaMode(false);
  expect(mate.friendly).toBe(true);
  setFfaMode(true);
  clearAvatars();
  expect(isFfaMode()).toBe(false);
});
vi.mock('../systems/execution-coordinator.ts', () => ({ getExecutionActor: () => null }));
