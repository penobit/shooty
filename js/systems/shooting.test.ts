import { beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('./grenades.ts', () => ({ isThrowingGrenade: () => false }));
import { Group, Mesh, MeshBasicMaterial, PerspectiveCamera, SphereGeometry, Vector3 } from 'three';

const f = vi.hoisted(() => ({
  ray: vi.fn<(origin: Vector3) => unknown>(() => null),
  targets: vi.fn(() => []),
  kill: vi.fn(),
  impact: vi.fn(),
  react: vi.fn(),
  glass: vi.fn<(object: unknown) => boolean>(() => false),
  hud: vi.fn(),
  marker: vi.fn(),
  armorBreak: vi.fn(),
  sound: vi.fn(),
  empty: vi.fn(),
  hit: vi.fn(),
  killSound: vi.fn(),
  spawn: vi.fn(),
  register: vi.fn(),
  armor: vi.fn(() => false),
  record: vi.fn(),
  alert: vi.fn(),
  alertNear: vi.fn(),
  mpShot: vi.fn(),
  mpHit: vi.fn(),
  reload: vi.fn(),
  boltSound: vi.fn(),
  knifeSound: vi.fn(),
  weapon: vi.fn<() => 'ar' | 'knife' | 'elites'>(() => 'ar'),
  dual: vi.fn<() => unknown>(() => undefined),
}));
vi.mock('../core/scene.ts', () => ({ camera: new PerspectiveCamera() }));
vi.mock('../core/raycaster.ts', () => ({
  castImpactRay: f.ray,
  getImpactTargets: f.targets,
}));
vi.mock('../entities/player.ts', () => ({
  player: { pitch: 0, yaw: 0, pos: new Vector3(0, 1.6, 0) },
}));
vi.mock('../entities/glass.ts', () => ({ damageGlass: f.glass }));
vi.mock('./hit-reactions.ts', () => ({ applyHitReaction: f.react }));
vi.mock('./corpses.ts', () => ({ killEnemy: f.kill }));
vi.mock('../entities/enemies.ts', () => ({
  enemies: [],
  spawnEnemies: f.spawn,
}));
vi.mock('../entities/impacts.ts', () => ({ spawnImpact: f.impact }));
vi.mock('../state.ts', () => ({
  game: {
    gameOver: false,
    mode: 'solo',
    currentWeaponKey: 'ar',
    weapon: {
      ammo: 3,
      reloading: false,
      switching: false,
      boltCycleTimer: 0,
      shootCooldown: 0,
      recoilVel: 0,
      reloadOnRelease: false,
      knifeAttack: null,
    },
    magAmmo: { ar: 3 },
    score: 0,
  },
  getEquippedWeapon: () => f.weapon(),
}));
vi.mock('../weapons/definitions.ts', () => ({
  WEAPONS: {
    ar: {
      fireRate: 0.1,
      recoilKick: 1,
      hipSpread: 0,
      adsSpreadMul: 1,
      sound: f.sound,
      pellets: 1,
      boltAction: false,
      boltSound: f.boltSound,
      magSize: 30,
    },
    knife: {
      fireRate: 0.5,
      hipSpread: 0,
      adsSpreadMul: 1,
      sound: f.knifeSound,
      magSize: 0,
    },
    elites: {
      fireRate: 0.15,
      recoilKick: 0.5,
      hipSpread: 0,
      adsSpreadMul: 1,
      sound: f.sound,
      pellets: 1,
      magSize: 30,
    },
  },
  zoneDamage: () => 40,
}));
vi.mock('../audio/sounds.ts', () => ({
  sounds: { empty: f.empty, hit: f.hit, kill: f.killSound },
}));
vi.mock('../ui/hud.ts', () => ({
  updateHUD: f.hud,
  showHitMarker: f.marker,
  showArmorBreak: f.armorBreak,
}));
vi.mock('../models/weapons/viewmodel.ts', () => ({
  gunGroup: { userData: {} },
}));
vi.mock('../models/weapons/firearms.ts', () => ({ getDualPistols: f.dual }));
vi.mock('./armor.ts', () => ({
  registerKill: f.register,
  isUsingArmor: f.armor,
}));
vi.mock('./recoil.ts', () => ({
  recordShot: f.record,
  getViewAngles: () => ({ pitch: 0, yaw: 0 }),
  getSpreadScale: () => 1,
}));
vi.mock('./ads.ts', () => ({ getAds: () => 0, lerp: (a: number) => a }));
vi.mock('./enemy-ai.ts', () => ({
  alertEnemy: f.alert,
  alertEnemiesNear: f.alertNear,
}));
vi.mock('../net/remote-players.ts', () => ({ getAvatarHitMeshes: () => [] }));
vi.mock('./mp-game.ts', () => ({
  mpReportShot: f.mpShot,
  mpRegisterHit: f.mpHit,
}));
vi.mock('./weapon-actions.ts', () => ({ startReload: f.reload }));
import { camera } from '../core/scene.ts';
import { enemies } from '../entities/enemies.ts';
import { game } from '../state.ts';
import { WEAPONS } from '../weapons/definitions.ts';
import { gunGroup } from '../models/weapons/viewmodel.ts';
import { shoot } from './shooting.ts';
import { resetViewModeForSolo, setMatchCameraMode } from './view-mode.ts';
import { setLocalDownedFlag } from './downed-state.ts';

describe('shooting', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    f.ray.mockReturnValue(null);
    f.armor.mockReturnValue(false);
    enemies.length = 0;
    game.gameOver = false;
    game.mode = 'solo';
    game.weapon.ammo = 3;
    game.weapon.reloading = false;
    game.weapon.switching = false;
    game.weapon.boltCycleTimer = 0;
    game.weapon.shootCooldown = 0;
    game.weapon.reloadOnRelease = false;
    game.weapon.knifeAttack = null;
    game.score = 0;
    f.weapon.mockReturnValue('ar');
    WEAPONS.ar.boltAction = false;
    WEAPONS.ar.pellets = 1;
    f.dual.mockReturnValue(undefined);
    delete (gunGroup.userData as Record<string, unknown>).flash;
    delete (gunGroup.userData as Record<string, unknown>).activeModel;
  });

  it('refuses blocked shots and clicks on an empty magazine', () => {
    game.weapon.reloading = true;
    shoot();
    expect(f.sound).not.toHaveBeenCalled();
    game.weapon.reloading = false;
    game.weapon.ammo = 0;
    shoot();
    expect(f.empty).toHaveBeenCalledOnce();
    expect(game.weapon.reloadOnRelease).toBe(true);
    expect(f.ray).not.toHaveBeenCalled();
  });

  it('never fires while downed', () => {
    setLocalDownedFlag(true);
    shoot();
    setLocalDownedFlag(false);
    expect(game.weapon.ammo).toBe(3);
    expect(f.sound).not.toHaveBeenCalled();
  });

  it('fires a solo shot, records recoil, and spawns no impact on a miss', () => {
    shoot();
    expect(game.weapon.ammo).toBe(2);
    expect(game.weapon.shootCooldown).toBe(0.1);
    expect(f.record).toHaveBeenCalledWith('ar', 0);
    expect(f.alertNear).toHaveBeenCalledOnce();
    expect(f.impact).not.toHaveBeenCalled();
  });

  it('damages and kills a solo enemy', () => {
    const enemy = new Group();
    enemy.userData.hp = 30;
    const mesh = new Mesh(new SphereGeometry(), new MeshBasicMaterial());
    mesh.userData.zone = 'head';
    enemy.add(mesh);
    enemies.push(enemy);
    f.ray.mockImplementation(() => ({
      object: mesh,
      point: new Vector3(),
      face: null,
    }));
    shoot();
    expect(f.marker).toHaveBeenCalledWith(true, true);
    expect(f.register).toHaveBeenCalledOnce();
    expect(f.kill).toHaveBeenCalledOnce();
    expect(enemies).toHaveLength(0);
    expect(game.score).toBe(25);
  });

  it('lets enemy armor soak damage first and signals when it breaks', () => {
    const enemy = new Group();
    enemy.userData.hp = 100;
    enemy.userData.armor = 30;
    const mesh = new Mesh(new SphereGeometry(), new MeshBasicMaterial());
    mesh.userData.zone = 'chest';
    enemy.add(mesh);
    enemies.push(enemy);
    f.ray.mockImplementation(() => ({ object: mesh, point: new Vector3(), face: null }));
    shoot();
    expect(enemy.userData.armor).toBe(0);
    expect(enemy.userData.hp).toBe(90);
    expect(f.armorBreak).toHaveBeenCalledOnce();
    expect(f.marker).toHaveBeenCalledWith(false, false);
    enemies.length = 0;
  });

  it('shatters glass and keeps the bullet going to hit the enemy behind it', () => {
    const enemy = new Group();
    enemy.userData.hp = 30;
    const mesh = new Mesh(new SphereGeometry(), new MeshBasicMaterial());
    mesh.userData.zone = 'head';
    enemy.add(mesh);
    enemies.push(enemy);
    const pane = new Mesh(new SphereGeometry(), new MeshBasicMaterial());
    f.glass.mockImplementation((object: unknown) => object === pane);
    f.ray
      .mockReturnValueOnce({ object: pane, point: new Vector3(0, 1.6, -3), face: null })
      .mockReturnValueOnce({ object: mesh, point: new Vector3(0, 1.6, -8), face: null });
    shoot();
    expect(f.glass).toHaveBeenCalledWith(pane, expect.any(Vector3), expect.any(Vector3));
    const second = f.ray.mock.calls[1] as unknown as [Vector3, Vector3, unknown, number];
    expect(second[0].z).toBeLessThan(-3);
    expect(second[3]).toBeLessThan(100);
    expect(f.impact).toHaveBeenCalledWith(expect.any(Vector3), expect.any(Vector3), {
      kind: 'glass',
      dir: expect.any(Vector3),
    });
    expect(f.kill).toHaveBeenCalledOnce();
    f.glass.mockImplementation(() => false);
  });

  it('reports multiplayer shots and damage to remote players', () => {
    game.mode = 'mp';
    const target = new Mesh(new SphereGeometry(), new MeshBasicMaterial());
    target.userData.playerId = 'remote';
    f.ray.mockReturnValue({ object: target, point: new Vector3(), face: null });
    shoot();
    expect(f.mpShot).toHaveBeenCalledOnce();
    expect(f.mpHit).toHaveBeenCalledWith('remote', 40, false);
    expect(f.alertNear).not.toHaveBeenCalled();
  });

  it('reports multiplayer headshots so the hit marker can show them', () => {
    game.mode = 'mp';
    const target = new Mesh(new SphereGeometry(), new MeshBasicMaterial());
    target.userData.playerId = 'remote';
    target.userData.zone = 'head';
    f.ray.mockReturnValue({ object: target, point: new Vector3(), face: null });
    shoot();
    expect(f.mpHit).toHaveBeenCalledWith('remote', 40, true);
  });

  it('auto-reloads bolt actions on the last round and cycles after other shots', () => {
    WEAPONS.ar.boltAction = true;
    game.weapon.ammo = 1;
    shoot();
    expect(f.reload).toHaveBeenCalledWith(false);
    expect(game.weapon.reloadOnRelease).toBe(false);

    game.weapon.shootCooldown = 0;
    game.weapon.ammo = 2;
    f.reload.mockClear();
    shoot();
    expect(game.weapon.boltCycleTimer).toBe(0.7);
    expect(f.boltSound).toHaveBeenCalledOnce();
    expect(f.reload).not.toHaveBeenCalled();
  });

  it('queues a reload instead of the bolt path for the last auto round', () => {
    game.weapon.ammo = 1;
    shoot();
    expect(game.weapon.reloadOnRelease).toBe(true);
    expect(f.reload).not.toHaveBeenCalled();
  });

  it('shows the muzzle flash when one is attached to the gun', () => {
    const flash = { visible: false, material: { opacity: 0 } };
    (gunGroup.userData as Record<string, unknown>).flash = flash;
    shoot();
    expect(flash.visible).toBe(true);
    expect(flash.material.opacity).toBe(1);
  });

  it('uses melee attacks for the knife without recording a shot', () => {
    f.weapon.mockReturnValue('knife');
    shoot(false, true);
    expect(game.weapon.knifeAttack).toBe('stab');
    expect(f.knifeSound).toHaveBeenCalledOnce();
    expect(f.record).not.toHaveBeenCalled();
    expect(f.impact).not.toHaveBeenCalled();

    game.weapon.shootCooldown = 0;
    shoot();
    expect(game.weapon.knifeAttack).toBe('slash');
  });

  it('applies non-lethal damage to an enemy and plays the hit sound', () => {
    const enemy = new Group();
    enemy.userData.hp = 200;
    const mesh = new Mesh(new SphereGeometry(), new MeshBasicMaterial());
    enemy.add(mesh);
    enemies.push(enemy);
    f.ray.mockReturnValue({
      object: mesh,
      point: new Vector3(),
      face: { normal: new Vector3(1, 0, 0) },
    });
    shoot();
    expect(enemy.userData.hp).toBe(160);
    expect(f.hit).toHaveBeenCalledOnce();
    expect(f.marker).toHaveBeenCalledWith(false, false);
    expect(f.react).toHaveBeenCalledWith(enemy, expect.any(Vector3), 40, mesh);
    expect(f.impact).toHaveBeenCalledWith(
      expect.any(Vector3),
      expect.any(Vector3),
      expect.objectContaining({ kind: 'flesh' }),
    );
    expect(f.kill).not.toHaveBeenCalled();
    expect(game.score).toBe(0);
    enemies.length = 0;
  });

  it('accumulates multiple pellets that hit the same enemy', () => {
    WEAPONS.ar.pellets = 2;
    const enemy = new Group();
    enemy.userData.hp = 200;
    const mesh = new Mesh(new SphereGeometry(), new MeshBasicMaterial());
    enemy.add(mesh);
    enemies.push(enemy);
    f.ray.mockReturnValue({ object: mesh, point: new Vector3(), face: null });
    shoot();
    expect(enemy.userData.hp).toBe(120);
    expect(f.impact).toHaveBeenCalledTimes(2);
    enemies.length = 0;
  });

  it('recoils the alternate pistol and converges mp shots from its muzzle', () => {
    const muzzle = {
      getWorldPosition: (target: Vector3) => target.set(0.5, 1, 0.5),
    };
    const pistol = {
      recoil: 0,
      flash: { visible: false, material: { opacity: 0 } },
      muzzle,
    };
    f.dual.mockReturnValue({ left: pistol, right: pistol });
    (gunGroup.userData as Record<string, unknown>).activeModel = {};
    f.weapon.mockReturnValue('elites');
    game.mode = 'mp';
    game.weapon.ammo = 3;
    shoot();
    expect(pistol.recoil).toBe(1);
    expect(pistol.flash.visible).toBe(true);
    expect(pistol.flash.material.opacity).toBe(1);
    expect(f.mpShot).toHaveBeenCalledWith(
      'elites',
      expect.any(Vector3),
      expect.any(Vector3),
      expect.any(String),
    );
  });

  it('transforms the face normal into world space for a rotated mesh', () => {
    const wall = new Mesh(new SphereGeometry(), new MeshBasicMaterial());
    wall.rotation.y = Math.PI / 2;
    wall.updateMatrixWorld(true);
    f.ray.mockReturnValue({
      object: wall,
      point: new Vector3(),
      face: { normal: new Vector3(0, 0, 1) },
    });
    shoot();
    const normal = f.impact.mock.calls[0]![1] as Vector3;
    // local +z rotated 90 degrees about y is world +x, flipped against the -z shot
    expect(normal.x).toBeCloseTo(1);
    expect(normal.z).toBeCloseTo(0);
    expect(f.impact.mock.calls[0]![2]).toEqual(expect.objectContaining({ kind: 'world' }));
  });

  it('widens spread while sprinting or sliding', () => {
    shoot(true);
    expect(f.record).toHaveBeenCalledWith('ar', 0);
  });

  it('handles a killed enemy outside the active enemy list', () => {
    const enemy = new Group();
    enemy.userData.hp = 10;
    const mesh = new Mesh(new SphereGeometry(), new MeshBasicMaterial());
    mesh.userData.enemyRef = enemy;
    f.ray.mockReturnValue({ object: mesh, point: new Vector3(), face: null });
    shoot();
    expect(f.kill).toHaveBeenCalledOnce();
    expect(enemies).toHaveLength(0);
  });

  it('does not schedule a respawn while other enemies remain', () => {
    const enemy = new Group();
    enemy.userData.hp = 10;
    const mesh = new Mesh(new SphereGeometry(), new MeshBasicMaterial());
    enemy.add(mesh);
    const survivor = new Group();
    enemies.push(enemy, survivor);
    f.ray.mockReturnValue({ object: mesh, point: new Vector3(), face: null });
    shoot();
    expect(enemies).toEqual([survivor]);
    expect(f.spawn).not.toHaveBeenCalled();
  });

  it('ignores already dead enemies', () => {
    const enemy = new Group();
    enemy.userData.hp = 30;
    enemy.userData.dead = true;
    const mesh = new Mesh(new SphereGeometry(), new MeshBasicMaterial());
    enemy.add(mesh);
    enemies.push(enemy);
    f.ray.mockReturnValue({ object: mesh, point: new Vector3(), face: null });
    shoot();
    expect(enemy.userData.hp).toBe(30);
    expect(f.kill).not.toHaveBeenCalled();
    enemies.length = 0;
  });

  it('fires from the eye at the camera-ray hit in third person, and unchanged in first person', () => {
    camera.position.set(0, 2, 3);
    const hit = (z: number, tag: string): unknown => ({
      point: new Vector3(0, 1.6, z),
      object: { userData: { tag } },
      face: null,
    });
    f.ray.mockImplementation((origin: Vector3) =>
      // geometry between camera and player (z in 0..3) must be skipped; the far wall is hit
      origin.z >= 0.5 ? null : hit(-10, 'wall'),
    );
    setMatchCameraMode('tpp');
    shoot();
    const calls = f.ray.mock.calls as unknown as [Vector3, Vector3][];
    expect(calls[0]![0].z).toBeCloseTo(0, 1); // aim ray starts at the player plane
    const real = calls[1]!;
    expect(real[0].equals(new Vector3(0, 1.6, 0))).toBe(true);
    expect(real[1].z).toBeLessThan(-0.99);
    expect(f.impact).toHaveBeenCalledOnce();

    f.ray.mockClear();
    setMatchCameraMode('fpp');
    resetViewModeForSolo();
    game.weapon.shootCooldown = 0;
    game.weapon.ammo = 3;
    shoot();
    const fpp = f.ray.mock.calls as unknown as [Vector3, Vector3][];
    expect(fpp).toHaveLength(1);
    expect(fpp[0]![0].equals(camera.position)).toBe(true);
  });
});
