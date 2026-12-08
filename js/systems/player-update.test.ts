import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PerspectiveCamera, Vector3 } from 'three';

const f = vi.hoisted(() => ({
  blockWorld: vi.fn(() => false),
  blockChar: vi.fn((..._args: unknown[]) => false),
  step: vi.fn(),
  jump: vi.fn(),
  land: vi.fn(),
  recoil: vi.fn(),
  ads: vi.fn(() => 0),
  armor: vi.fn(() => false),
  crosshair: vi.fn(),
  scope: vi.fn(),
  equipped: vi.fn<() => 'ar' | null>(() => 'ar'),
  avatars: vi.fn<() => unknown[]>(() => []),
}));
vi.mock('../core/scene.ts', () => ({ camera: new PerspectiveCamera(75) }));
vi.mock('../entities/player.ts', () => ({
  player: {
    pos: new Vector3(0, 1.6, 0),
    yaw: 0,
    pitch: 0,
    stance: 'standing',
    stanceHeight: 1.6,
    sliding: false,
    slideTimer: 0,
    slideCooldown: 0,
    slideDirection: new Vector3(),
    onGround: true,
    velY: 0,
    stepTimer: 0,
    sprintSpeed: 8,
    walkSpeed: 5,
    radius: 0.3,
    jumpForce: 5,
    gravity: 9.8,
  },
}));
vi.mock('./input.ts', () => ({
  input: {
    keys: {},
    crouchPressed: false,
    pronePressed: false,
    jumpBlockedUntilRelease: false,
    adsHeld: false,
  },
}));
vi.mock('../world/collision.ts', () => ({
  blocksWorldMove: f.blockWorld,
  getGroundHeight: () => 0,
}));
vi.mock('../world/map.ts', () => ({ getMapHalf: () => 20, mapColliders: [] }));
vi.mock('../audio/sounds.ts', () => ({
  sounds: { step: f.step, jump: f.jump, land: f.land },
}));
vi.mock('./recoil.ts', () => ({
  updateRecoil: f.recoil,
  getRecoilKick: () => 0,
  getViewAngles: (pitch: number, yaw: number) => ({ pitch, yaw }),
}));
vi.mock('../state.ts', () => ({
  game: { currentWeaponKey: 'ar', mode: 'solo' },
  getEquippedWeapon: () => f.equipped(),
}));
vi.mock('../weapons/definitions.ts', () => ({
  WEAPONS: {
    ar: { weight: 1, adsMoveMul: 0.5, scoped: false, adsFov: 50, scopeFov: 5 },
  },
  getWeaponSprintMultiplier: () => 1,
}));
vi.mock('./ads.ts', () => ({
  updateAds: f.ads,
  lerp: (a: number, b: number, t: number) => a + (b - a) * t,
  HIP_FOV: 75,
}));
vi.mock('./armor.ts', () => ({ isUsingArmor: f.armor }));
vi.mock('../ui/hud.ts', () => ({ updateCrosshair: f.crosshair }));
vi.mock('../ui/scope.ts', () => ({ updateScope: f.scope }));
vi.mock('../entities/enemies.ts', () => ({ enemies: [] }));
vi.mock('../net/remote-players.ts', () => ({ getAvatarColliders: f.avatars }));
vi.mock('../world/character-collision.ts', () => ({
  blocksCharacterMove: f.blockChar,
}));
import { Group } from 'three';
import { player } from '../entities/player.ts';
import { input } from './input.ts';
import { camera } from '../core/scene.ts';
import { enemies } from '../entities/enemies.ts';
import { game } from '../state.ts';
import { WEAPONS } from '../weapons/definitions.ts';
import { updatePlayer } from './player-update.ts';
import { resetViewModeForSolo, setMatchCameraMode } from './view-mode.ts';

describe('player movement update', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetViewModeForSolo();
    f.blockWorld.mockReturnValue(false);
    f.blockChar.mockReturnValue(false);
    f.ads.mockReturnValue(0);
    f.armor.mockReturnValue(false);
    input.keys = {};
    input.crouchPressed = false;
    input.pronePressed = false;
    input.jumpBlockedUntilRelease = false;
    input.adsHeld = false;
    player.pos.set(0, 1.6, 0);
    player.stance = 'standing';
    player.stanceHeight = 1.6;
    player.sliding = false;
    player.onGround = true;
    player.velY = 0;
    player.stepTimer = 0;
    player.slideTimer = 0;
    player.slideCooldown = 0;
    player.slideDirection.set(0, 0, -1);
    enemies.length = 0;
    WEAPONS.ar.scoped = false;
    f.equipped.mockReturnValue('ar');
    f.avatars.mockReturnValue([]);
    game.mode = 'solo';
    camera.fov = 75;
  });

  it('moves and sprints forward with footsteps', () => {
    input.keys = { w: true, shift: true };
    const result = updatePlayer(0.1);
    expect(result.sprinting).toBe(true);
    expect(result.moving).toBe(true);
    expect(player.pos.z).toBeLessThan(0);
    expect(f.step).toHaveBeenCalledOnce();
    expect(camera.position).toEqual(player.pos);
    expect(f.crosshair).toHaveBeenCalled();
  });

  it('blocks movement at a wall and toggles crouch and prone', () => {
    input.keys = { w: true };
    f.blockWorld.mockReturnValue(true);
    input.crouchPressed = true;
    expect(updatePlayer(0.1).crouched).toBe(true);
    expect(player.pos.z).toBe(0);
    input.pronePressed = true;
    expect(updatePlayer(0.1).prone).toBe(true);
    expect(input.pronePressed).toBe(false);
  });

  it('starts a slide while sprinting and jumps after it ends', () => {
    input.keys = { w: true, shift: true };
    input.crouchPressed = true;
    expect(updatePlayer(0.1).sliding).toBe(true);
    input.keys[' '] = true;
    const result = updatePlayer(0.1);
    expect(result.sliding).toBe(false);
    expect(input.jumpBlockedUntilRelease).toBe(true);
    input.jumpBlockedUntilRelease = false;
    updatePlayer(0.1);
    expect(f.jump).toHaveBeenCalledOnce();
    expect(player.onGround).toBe(false);
  });

  it('applies ADS zoom and prevents sprinting while aimed', () => {
    f.ads.mockReturnValue(1);
    input.adsHeld = true;
    input.keys = { w: true, shift: true };
    expect(updatePlayer(0.1).sprinting).toBe(false);
    expect(camera.fov).toBe(50);
  });

  it('does not restart an active slide when crouch is pressed again', () => {
    input.keys = { w: true, shift: true };
    input.crouchPressed = true;
    expect(updatePlayer(0.1).sliding).toBe(true);
    expect(player.slideTimer).toBeCloseTo(0.62);

    input.crouchPressed = true;
    expect(updatePlayer(0.1).sliding).toBe(true);
    expect(player.slideTimer).toBeCloseTo(0.52);
  });

  it('enforces a 0.75 second cooldown after a slide ends', () => {
    input.keys = { w: true, shift: true };
    input.crouchPressed = true;
    expect(updatePlayer(0.1).sliding).toBe(true);

    // Let the slide expire, which starts the cooldown.
    player.slideTimer = 0.05;
    expect(updatePlayer(0.1).sliding).toBe(false);
    expect(player.slideCooldown).toBeCloseTo(0.75);

    // A crouch press during the cooldown cannot start another slide.
    input.crouchPressed = true;
    expect(updatePlayer(0.1).sliding).toBe(false);
    expect(player.slideCooldown).toBeCloseTo(0.65);

    // Once the cooldown has elapsed a new slide is allowed.
    player.slideCooldown = 0.05;
    input.crouchPressed = true;
    expect(updatePlayer(0.1).sliding).toBe(true);
  });

  it('cancels a slide that leaves the ground', () => {
    player.sliding = true;
    player.onGround = false;
    player.stance = 'crouching';
    const result = updatePlayer(0.1);
    expect(result.sliding).toBe(false);
    expect(player.stance).toBe('crouching');
    expect(player.slideTimer).toBe(0);
  });

  it('ends a slide on its timer and stands up while sprint is held', () => {
    player.sliding = true;
    player.onGround = true;
    player.stance = 'crouching';
    player.slideTimer = 0.05;
    input.keys = { w: true, shift: true };
    const result = updatePlayer(0.1);
    expect(result.sliding).toBe(false);
    expect(result.sprinting).toBe(true);
    expect(player.stance).toBe('standing');
  });

  it('stays crouched when a slide ends without sprint held', () => {
    player.sliding = true;
    player.onGround = true;
    player.stance = 'crouching';
    player.slideTimer = 0.05;
    input.keys = { w: true };
    input.crouchPressed = true;
    const result = updatePlayer(0.1);
    expect(result.sliding).toBe(false);
    expect(result.crouched).toBe(true);
    expect(player.stance).toBe('crouching');
  });

  it('ignores dead enemies as movement blockers', () => {
    const live = new Group();
    live.position.set(1, 0, -2);
    const dead = new Group();
    dead.position.set(2, 0, -2);
    dead.userData.dead = true;
    enemies.push(live, dead);
    input.keys = { w: true };
    updatePlayer(0.1);
    const bodies = f.blockChar.mock.calls[0]?.[7] as unknown[];
    expect(bodies).toHaveLength(1);
    expect(bodies[0]).toEqual({ x: 1, y: 0, z: -2, radius: 0.5, height: 1.8 });
  });

  it('plays the landing sound after a hard fall', () => {
    player.onGround = false;
    player.velY = -4;
    player.pos.set(0, 1.6, 0);
    updatePlayer(0.1);
    expect(f.land).toHaveBeenCalledOnce();
    expect(player.onGround).toBe(true);
  });

  it('uses the scoped zoom blend while fully aimed', () => {
    WEAPONS.ar.scoped = true;
    f.ads.mockReturnValue(1);
    input.adsHeld = true;
    updatePlayer(0.1);
    expect(camera.fov).toBe(5);
  });

  it('handles every strafe direction', () => {
    input.keys = { a: true, d: true, s: true };
    const result = updatePlayer(0.1);
    expect(result.moving).toBe(true);
    expect(player.pos.x).toBe(0);
  });

  it('toggles prone and crouch back to standing', () => {
    player.stance = 'prone';
    input.pronePressed = true;
    updatePlayer(0.1);
    expect(player.stance).toBe('standing');

    player.stance = 'crouching';
    input.crouchPressed = true;
    updatePlayer(0.1);
    expect(player.stance).toBe('standing');
  });

  it('falls back to unarmed speed and uses mp avatar colliders', () => {
    f.equipped.mockReturnValue(null);
    input.keys = { w: true };
    updatePlayer(0.1);
    expect(player.pos.z).toBeLessThan(0);

    game.mode = 'mp';
    f.avatars.mockReturnValue([{ x: 1, y: 0, z: -1, radius: 0.5, height: 1.8 }]);
    updatePlayer(0.1);
    expect(f.blockChar).toHaveBeenCalled();
  });

  it('moves the camera behind the player in third person and closer while aiming', () => {
    setMatchCameraMode('tpp');
    f.ads.mockReturnValue(0);
    updatePlayer(0.1);
    const hipDistance = camera.position.distanceTo(player.pos);
    expect(hipDistance).toBeGreaterThan(2.5);
    expect(camera.position.z).toBeGreaterThan(player.pos.z);
    expect(camera.rotation.x).toBeCloseTo(0);

    f.ads.mockReturnValue(1);
    updatePlayer(0.1);
    expect(camera.position.distanceTo(player.pos)).toBeLessThan(hipDistance);
  });
});
