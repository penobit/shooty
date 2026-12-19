// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameMode, PlayerInfo, PoseState, RoundState, Session } from '../net/protocol.ts';
vi.mock('./grenade-drops.ts', () => ({
  clearGrenadeDrops: vi.fn(),
  setGrenadePickupSender: vi.fn(),
  syncGrenadeDrops: vi.fn(),
}));
vi.mock('./grenades.ts', () => ({
  cancelGrenadeThrow: vi.fn(),
  refillGrenades: vi.fn(),
  resetGrenades: vi.fn(),
  spawnRemoteGrenade: vi.fn(),
  getGrenadeView: vi.fn(),
}));
vi.mock('./ads.ts', () => ({ getAds: () => 0 }));
vi.mock('./weapon-update.ts', () => ({ getViewmodelKnifeSwing: () => 0 }));
vi.mock('../weapons/equipped.ts', () => ({ getWeaponDefinition: () => ({ reloadTime: 2 }) }));
vi.mock('../models/weapons/viewmodel.ts', () => ({
  gunGroup: { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, visible: true },
  getWeaponHandScale: () => 1,
}));

// ------------------------------------------------------------------ module mocks

const f = vi.hoisted(() => {
  const vec = () => {
    const v = {
      x: 0,
      y: 0,
      z: 0,
      set(x: number, y: number, z: number) {
        v.x = x;
        v.y = y;
        v.z = z;
        return v;
      },
    };
    return v;
  };

  return {
    vec,
    playerPos: vec(),
    slideDirection: vec(),
    sceneRemove: vi.fn(),
    cameraCopy: vi.fn(),
    cameraRotate: vi.fn(),
    worldDirection: vi.fn((v: { set: (x: number, y: number, z: number) => void }) => {
      v.set(0, 0, -1);
    }),
    clearCorpses: vi.fn(),
    clearImpacts: vi.fn(),
    applyStoredLoadout: vi.fn(),
    storedLoadout: vi.fn(() => ({ kit: 'recon', primary: 'scout', secondary: 'usp' })),
    storeListeners: [] as ((section: string) => void)[],
    setLoadout: vi.fn(),
    hit: vi.fn(),
    damage: vi.fn(),
    kill: vi.fn(),
    hideLegs: vi.fn(),
    hud: vi.fn(),
    showDamageDir: vi.fn(),
    clearDamageDirs: vi.fn(),
    showHitMarker: vi.fn(),
    showMenu: vi.fn(),
    collides: vi.fn(),
    ground: vi.fn(),
    applyMap: vi.fn(),
    getActiveMap: vi.fn(),
    getMapHalf: vi.fn(),
    startDeathCam: vi.fn(),
    updateDeathCam: vi.fn(),
    resetDeathCam: vi.fn(),
    deathCamComplete: vi.fn(() => false),
    resetArmor: vi.fn(),
    cancelArmor: vi.fn(),
    applyInventory: vi.fn(),
    resetLoadout: vi.fn(),
    clearDrops: vi.fn(),
    syncDrops: vi.fn(),
    syncRoster: vi.fn(),
    pushPoses: vi.fn(),
    updateAvatars: vi.fn(),
    clearAvatars: vi.fn(),
    setAvatarDead: vi.fn(),
    teleportAvatar: vi.fn(),
    avatarShot: vi.fn(),
    avatarDamaged: vi.fn(),
    getAvatarPosition: vi.fn(),
    getAvatarWeapon: vi.fn(),
    getAvatarTeam: vi.fn(),
    setTags: vi.fn(),
    acceptPing: vi.fn(),
    clearPings: vi.fn(),
    getEquipped: vi.fn(),
    requestLock: vi.fn(),
    exitLock: vi.fn(),
    setTeam: vi.fn(),
    startMatch: vi.fn(),
    sendPose: vi.fn(),
    sendWeaponAction: vi.fn(),
    sendShot: vi.fn(),
    sendHit: vi.fn(),
    sendPing: vi.fn(),
    leave: vi.fn(),
    enemies: [] as { name: string }[],
    unbindDowned: vi.fn(),
    showArmorBreak: vi.fn(),
    setPlateHandler: vi.fn(),
    sendPlate: vi.fn(),
    sendActionStart: vi.fn(),
    sendActionCancel: vi.fn(),
    setFfaMode: vi.fn(),
    setLocalVitals: vi.fn(),
    resetLocalVitals: vi.fn(),
    noteLocalDamage: vi.fn(),
    getBombSites: vi.fn(() => [] as unknown[]),
    bomb: {
      bindBombHold: vi.fn(),
      clearBomb: vi.fn(),
      expireStaleBombAction: vi.fn(),
      showBombSites: vi.fn(),
      syncBombHoldAction: vi.fn(),
      syncBombRound: vi.fn(),
      updateBombVisuals: vi.fn(),
    },
    spectating: { on: false },
    startSpectating: vi.fn(),
    stopSpectating: vi.fn(),
    updateSpectate: vi.fn(),
    bindDowned: vi.fn((..._args: unknown[]) => f.unbindDowned),
    updateDowned: vi.fn(),
  };
});

vi.mock('../core/scene.ts', () => ({
  scene: { remove: f.sceneRemove },
  camera: {
    position: { copy: f.cameraCopy, x: 0, y: 0, z: 0 },
    rotation: { set: f.cameraRotate, x: 0, y: 0, z: 0 },
    fov: 75,
    getWorldDirection: f.worldDirection,
  },
}));
vi.mock('../entities/player.ts', () => ({
  player: {
    pos: f.playerPos,
    stance: 'standing',
    stanceHeight: 1.6,
    traversal: null,
    sliding: false,
    slideTimer: 0,
    slideCooldown: 0,
    slideDirection: f.slideDirection,
    velY: 0,
    onGround: true,
    yaw: 0,
    pitch: 0,
    hp: 100,
    maxHp: 100,
  },
}));
vi.mock('./corpses.ts', () => ({ clearCorpses: f.clearCorpses }));
vi.mock('../entities/enemies.ts', () => ({ enemies: f.enemies }));
vi.mock('../entities/impacts.ts', () => ({ clearImpacts: f.clearImpacts }));
vi.mock('../state.ts', () => ({
  game: {
    mode: 'solo',
    started: false,
    gameOver: false,
    kit: 'assault',
    loadout: { kit: 'assault', primary: 'ar', secondary: 'pistol' },
    armor: 2,
    score: 0,
    mpScores: [0, 0],
    currentWeaponKey: 'ar',
    weaponSlots: ['ar', 'pistol'],
    weapon: { ammo: 3 },
    magAmmo: { ar: 30, pistol: 17, knife: 0 },
  },
  getEquippedWeapon: f.getEquipped,
  applyStoredLoadout: f.applyStoredLoadout,
  storedLoadout: f.storedLoadout,
}));
vi.mock('../storage/store.ts', () => ({
  onStoreChange: (fn: (section: string) => void) => {
    f.storeListeners.push(fn);
    return () => {
      const at = f.storeListeners.indexOf(fn);
      if (at >= 0) f.storeListeners.splice(at, 1);
    };
  },
}));
vi.mock('../audio/sounds.ts', () => ({ sounds: { hit: f.hit, damage: f.damage, kill: f.kill } }));
vi.mock('../models/slide-legs.ts', () => ({ hideSlideLegs: f.hideLegs }));
vi.mock('../ui/hud.ts', () => ({
  flashMessage: vi.fn(),
  updateHUD: f.hud,
  dmgFlashEl: document.createElement('div'),
  showDamageDirection: f.showDamageDir,
  clearDamageDirections: f.clearDamageDirs,
  showHitMarker: f.showHitMarker,
  showMenu: f.showMenu,
  showArmorBreak: f.showArmorBreak,
}));
vi.mock('../world/collision.ts', () => ({
  collidesWithWall: f.collides,
  getGroundHeight: f.ground,
}));
vi.mock('../world/map.ts', () => ({
  applyMap: f.applyMap,
  getActiveMap: f.getActiveMap,
  getMapHalf: f.getMapHalf,
}));
vi.mock('./input.ts', () => ({
  input: { pointerLocked: true, mouseDown: false, secondaryDown: false, adsHeld: false },
}));
vi.mock('./death-cam.ts', () => ({
  startDeathCam: f.startDeathCam,
  updateDeathCam: f.updateDeathCam,
  resetDeathCam: f.resetDeathCam,
  isDeathCamComplete: f.deathCamComplete,
}));
vi.mock('./armor.ts', () => ({
  resetArmor: f.resetArmor,
  cancelArmorUse: f.cancelArmor,
  setPlateAppliedHandler: f.setPlateHandler,
}));
vi.mock('./weapon-actions.ts', () => ({
  applyWeaponInventory: f.applyInventory,
  resetWeaponLoadout: f.resetLoadout,
}));
vi.mock('./weapon-drops.ts', () => ({
  clearDroppedWeapons: f.clearDrops,
  syncDroppedWeapons: f.syncDrops,
}));
vi.mock('../net/remote-players.ts', () => ({
  syncRoster: f.syncRoster,
  pushPoses: f.pushPoses,
  updateAvatars: f.updateAvatars,
  clearAvatars: f.clearAvatars,
  setAvatarDead: f.setAvatarDead,
  teleportAvatar: f.teleportAvatar,
  avatarShot: f.avatarShot,
  avatarDamaged: f.avatarDamaged,
  getAvatarPosition: f.getAvatarPosition,
  getAvatarWeapon: f.getAvatarWeapon,
  getAvatarTeam: f.getAvatarTeam,
  setTeammateTagsVisible: f.setTags,
  setFfaMode: f.setFfaMode,
}));
vi.mock('./pings.ts', () => ({ acceptPing: f.acceptPing, clearPings: f.clearPings }));
vi.mock('./downed.ts', () => ({
  bindDowned: f.bindDowned,
  isLocalDowned: () => false,
  updateDowned: f.updateDowned,
}));
vi.mock('./player-vitals.ts', () => ({
  setLocalVitals: f.setLocalVitals,
  resetLocalVitals: f.resetLocalVitals,
  noteLocalDamage: f.noteLocalDamage,
}));
vi.mock('../maps/bomb-sites.ts', () => ({ getBombSites: f.getBombSites }));
vi.mock('./bomb.ts', () => f.bomb);
vi.mock('./spectate.ts', () => ({
  notifySpectateShot: vi.fn(),
  isSpectating: () => f.spectating.on,
  startSpectating: vi.fn((...args: unknown[]) => {
    f.spectating.on = true;
    f.startSpectating(...args);
  }),
  stopSpectating: vi.fn(() => {
    f.spectating.on = false;
    f.stopSpectating();
  }),
  updateSpectate: f.updateSpectate,
}));

// ------------------------------------------------------------------ imports

import { player } from '../entities/player.ts';
import { game } from '../state.ts';
import { dmgFlashEl } from '../ui/hud.ts';
import { input } from './input.ts';
import { getRoundHud, mountRoundHud, removeRoundHud } from '../ui/round-hud.ts';
import {
  getMpGameMode,
  getMpRound,
  getMpRoundRemainingMs,
  isFriendly,
  isFriendlyTeam,
  isRoundFrozen,
  getMultiplayerOpponents,
  getMyTeam,
  isLocalDead,
  isMultiplayerWeaponActionPending,
  leaveMultiplayer,
  mpInteractWithDroppedWeapon,
  mpRegisterHit,
  mpReportShot,
  sendMultiplayerPing,
  startMultiplayerMatch,
  stopMultiplayerMatch,
  startRoomVoice,
  stopRoomVoice,
  getVoiceChat,
  updateMultiplayer,
} from './mp-game.ts';

// ------------------------------------------------------------------ fake session

type Handler = (arg: unknown) => void;

const me: PlayerInfo = { id: 'me', name: 'Me', team: 0, kills: 0, deaths: 0, alive: true };
const foe: PlayerInfo = { id: 'foe', name: 'Foe', team: 1, kills: 0, deaths: 0, alive: true };

interface SessionOptions {
  myId?: string;
  players?: PlayerInfo[];
  mode?: GameMode;
  round?: RoundState | null;
  leave?: () => void;
}

function makeSession(opts: SessionOptions = {}) {
  const handlers = new Map<string, Handler[]>();
  const raw = {
    mode: 'internet',
    isHost: false,
    myId: opts.myId ?? 'me',
    code: 'ABCD',
    lobby: {
      config: {
        name: 'Arena',
        maxScore: 30,
        maxPlayers: 8,
        map: 'foundry',
        ...(opts.mode ? { mode: opts.mode } : {}),
      },
      players: opts.players ?? [me, foe],
      scores: [0, 0] as [number, number],
      phase: 'playing' as const,
      ...(opts.round !== undefined ? { round: opts.round } : {}),
    },
    on(ev: string, fn: Handler) {
      const list = handlers.get(ev) ?? [];
      list.push(fn);
      handlers.set(ev, list);
      return () => {
        const current = handlers.get(ev);
        if (!current) return;
        const at = current.indexOf(fn);
        if (at >= 0) current.splice(at, 1);
      };
    },
    setTeam: f.setTeam,
    setLoadout: f.setLoadout,
    startMatch: f.startMatch,
    sendPose: f.sendPose,
    sendWeaponAction: f.sendWeaponAction,
    sendShot: f.sendShot,
    sendHit: f.sendHit,
    sendPing: f.sendPing,
    sendPlate: f.sendPlate,
    sendActionStart: f.sendActionStart,
    sendActionCancel: f.sendActionCancel,
    leave: opts.leave ?? f.leave,
  };
  return {
    session: raw as unknown as Session,
    raw,
    emit(ev: string, arg?: unknown) {
      for (const fn of handlers.get(ev) ?? []) fn(arg);
    },
    handlerCount(ev: string) {
      return handlers.get(ev)?.length ?? 0;
    },
  };
}

function begin(opts: SessionOptions = {}) {
  const fake = makeSession(opts);
  startMultiplayerMatch(fake.session);
  return fake;
}

it('keeps the room voice instance and mute preferences across match teardown and rematches', () => {
  const fake = makeSession();
  startRoomVoice(fake.session);
  const voice = getVoiceChat();
  expect(voice).not.toBeNull();
  voice?.setMuted('foe', true);
  startMultiplayerMatch(fake.session);
  expect(getVoiceChat()).toBe(voice);
  fake.emit('end', { scores: [1, 0] });
  expect(getVoiceChat()).toBe(voice);
  stopMultiplayerMatch();
  expect(getVoiceChat()).toBe(voice);
  startMultiplayerMatch(fake.session);
  expect(getVoiceChat()?.isMuted('foe')).toBe(true);
  stopMultiplayerMatch();
  stopRoomVoice();
  expect(getVoiceChat()).toBeNull();
});

const pose = (patch: Partial<PoseState> = {}): PoseState => ({
  x: 1,
  y: 0,
  z: 2,
  yaw: 0,
  pitch: 0,
  moving: false,
  sprinting: false,
  crouched: false,
  prone: false,
  sliding: false,
  weapon: 'ar',
  ...patch,
});

// ------------------------------------------------------------------ setup

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  f.deathCamComplete.mockReturnValue(false);
  f.spectating.on = false;
  f.setLocalVitals.mockImplementation((hp: number, armor: number) => {
    player.hp = hp;
    (player as unknown as { armor: number }).armor = armor;
  });
  f.resetLocalVitals.mockImplementation(() => {
    player.hp = player.maxHp;
  });

  f.getEquipped.mockReturnValue('ar');
  f.getActiveMap.mockReturnValue({});
  f.getMapHalf.mockReturnValue(50);
  f.collides.mockReturnValue(false);
  f.ground.mockReturnValue(0);
  f.getAvatarTeam.mockReturnValue(1);
  f.getAvatarPosition.mockReturnValue(null);
  f.getAvatarWeapon.mockReturnValue('pistol');

  game.mode = 'solo';
  game.started = false;
  game.gameOver = false;
  game.kit = 'assault';
  game.armor = 2;
  game.score = 0;
  game.mpScores = [0, 0];
  game.currentWeaponKey = 'ar';
  game.weaponSlots = ['ar', 'pistol'];
  game.weapon.ammo = 3;
  game.magAmmo = { ar: 30, pistol: 17, knife: 0 } as unknown as typeof game.magAmmo;

  const p = player as unknown as Record<string, unknown>;
  p.hp = 100;
  p.maxHp = 100;
  p.stance = 'standing';
  p.stanceHeight = 1.6;
  p.sliding = false;
  p.slideTimer = 0;
  p.slideCooldown = 0;
  p.velY = 1;
  p.onGround = false;
  p.yaw = 0;
  p.pitch = 0;
  f.playerPos.set(0, 0, 0);

  input.pointerLocked = true;
  input.mouseDown = true;
  input.secondaryDown = true;
  input.adsHeld = true;

  f.enemies.length = 0;
  vi.spyOn(performance, 'now').mockReturnValue(0);

  Object.defineProperty(document.body, 'requestPointerLock', {
    configurable: true,
    value: f.requestLock,
  });
  Object.defineProperty(document, 'exitPointerLock', { configurable: true, value: f.exitLock });
  f.requestLock.mockReturnValue(Promise.resolve());
});

afterEach(() => {
  stopMultiplayerMatch();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

// ------------------------------------------------------------------ queries before a session

describe('queries without a session', () => {
  it('reports safe defaults and ignores outgoing messages', () => {
    expect(isLocalDead()).toBe(false);
    expect(getMyTeam()).toBe(0);
    expect(getMultiplayerOpponents()).toEqual([]);
    sendMultiplayerPing({ kind: 'place', x: 0, y: 0, z: 0 });
    mpInteractWithDroppedWeapon(2);
    expect(isMultiplayerWeaponActionPending()).toBe(false);
    mpReportShot('ar', { x: 0, y: 0, z: 0 } as never, { x: 0, y: 0, z: -1 } as never);
    mpRegisterHit('foe', 10);
    expect(f.sendPing).not.toHaveBeenCalled();
    expect(f.sendWeaponAction).not.toHaveBeenCalled();
    expect(f.sendShot).not.toHaveBeenCalled();
    expect(f.sendHit).not.toHaveBeenCalled();
  });

  it('is dead only while an mp match is running', () => {
    game.mode = 'mp';
    expect(isLocalDead()).toBe(false);
    game.mode = 'solo';
    expect(isLocalDead()).toBe(false);
  });
});

// ------------------------------------------------------------------ starting a match

describe('starting a match', () => {
  it('resets the world and spawns the local player on a clear protocol spawn', () => {
    f.enemies.push({ name: 'grunt' });
    const fake = begin({
      players: [{ ...me, id: 'mate', name: 'Mate' }, me, foe],
    });
    void fake;

    expect(f.sceneRemove).toHaveBeenCalledOnce();
    expect(f.enemies).toHaveLength(0);
    expect(f.clearCorpses).toHaveBeenCalledOnce();
    expect(f.clearImpacts).toHaveBeenCalledOnce();
    expect(f.resetArmor).toHaveBeenCalledOnce();
    expect(f.applyStoredLoadout).toHaveBeenCalledOnce();
    expect(f.applyMap).toHaveBeenCalledWith('foundry');
    expect(f.resetLoadout).toHaveBeenCalledOnce();
    expect(game.mode).toBe('mp');
    expect(game.started).toBe(true);
    expect(game.gameOver).toBe(false);
    expect(game.armor).toBe(2);
    expect(game.score).toBe(0);
    expect(getMyTeam()).toBe(0);
    // me is the second player in team 0 -> spawn index 1
    expect(f.playerPos.x).toBe(-10);
    expect(f.playerPos.y).toBeCloseTo(1.6);
    expect(f.playerPos.z).toBe(20);
    expect(player.stance).toBe('standing');
    expect(player.stanceHeight).toBe(1.6);
    expect(player.sliding).toBe(false);
    expect(player.velY).toBe(0);
    expect(player.onGround).toBe(true);
    expect(player.pitch).toBe(0);
    expect(player.hp).toBe(100);
    expect(f.syncRoster).toHaveBeenCalledWith(fake.raw.lobby.players, 'me');
    expect(f.setTags).toHaveBeenCalledWith(0);
    expect(f.hud).toHaveBeenCalled();
    expect(f.requestLock).toHaveBeenCalledOnce();
    expect(fake.handlerCount('lobby')).toBe(1);
    expect(fake.handlerCount('closed')).toBe(1);
  });

  it('uses cleared custom map spawns', () => {
    f.getActiveMap.mockReturnValue({
      teamSpawns: { 0: [{ x: 5, y: 0, z: 5, yaw: 1 }], 1: [{ x: 9, y: 0, z: 9, yaw: 2 }] },
    });
    begin();
    expect(f.playerPos.x).toBe(5);
    expect(f.playerPos.z).toBe(5);
    expect(player.yaw).toBe(1);
    expect(f.cameraRotate).toHaveBeenCalledWith(0, 1, 0, 'YXZ');
  });

  it('retries a blocked spawn on top of the platform', () => {
    f.collides.mockImplementation(
      (x: number, z: number, _radius: number, y = 0) => x === -18 && z === 18 && y === 0,
    );
    f.ground.mockReturnValue(2.5);
    begin();
    expect(f.playerPos.x).toBe(-18);
    expect(f.playerPos.y).toBeCloseTo(4.1);
    expect(f.playerPos.z).toBe(18);
    expect(f.ground).toHaveBeenCalledWith(-18, 18, 0);
  });

  it('scans outward when every spawn is blocked', () => {
    f.getActiveMap.mockReturnValue({ teamSpawns: { 0: [{ x: 0, y: 0, z: 0, yaw: 3 }] } });
    f.collides.mockImplementation((x: number, z: number) => x === 0 && z === 0);
    begin();
    expect(f.playerPos.x).toBe(1);
    expect(f.playerPos.z).toBe(0);
    expect(f.playerPos.y).toBeCloseTo(1.6);
    expect(player.yaw).toBe(3);
  });

  it('falls back to the first spawn when no free spot can be found', () => {
    f.getActiveMap.mockReturnValue({ teamSpawns: { 0: [{ x: 0, y: 0, z: 0, yaw: 3 }] } });
    f.collides.mockReturnValue(true);
    f.getMapHalf.mockReturnValue(2);
    begin();
    expect(f.playerPos.x).toBe(0);
    expect(f.playerPos.z).toBe(0);
    expect(player.yaw).toBe(3);
  });

  it('defaults to team 0 when the lobby has no entry for me', () => {
    begin({ myId: 'ghost', players: [foe] });
    expect(getMyTeam()).toBe(0);
    expect(f.playerPos.x).toBe(-18);
  });

  it('reveals the pause menu after a refused pointer lock', () => {
    input.pointerLocked = false;
    begin();
    expect(f.showMenu).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(f.showMenu).toHaveBeenCalledOnce();
  });

  it('does not open the pause menu when the lock succeeded or the match changed', () => {
    input.pointerLocked = true;
    const fake = begin();
    vi.runAllTimers();
    expect(f.showMenu).not.toHaveBeenCalled();

    input.pointerLocked = false;
    startMultiplayerMatch(fake.session);
    game.gameOver = true;
    vi.runAllTimers();
    expect(f.showMenu).not.toHaveBeenCalled();

    game.gameOver = false;
    stopMultiplayerMatch();
    vi.runAllTimers();
    expect(f.showMenu).not.toHaveBeenCalled();
  });

  it('ignores a rejected and a throwing pointer lock request', async () => {
    f.requestLock.mockReturnValue(Promise.reject(new Error('refused')));
    begin();
    await Promise.resolve();
    await Promise.resolve();

    f.requestLock.mockImplementation(() => {
      throw new Error('blocked');
    });
    begin();
    expect(f.requestLock).toHaveBeenCalledTimes(2);
  });

  it('starts a rematch by tearing down the previous binding', () => {
    const first = begin();
    const second = begin({ players: [me] });
    expect(first.handlerCount('lobby')).toBe(0);
    expect(second.handlerCount('lobby')).toBe(1);
    expect(f.exitLock).toHaveBeenCalled();
  });

  it('uses a custom spawn list without a team entry via protocol spawns', () => {
    f.getActiveMap.mockReturnValue({ teamSpawns: {} });
    begin();
    expect(f.playerPos.x).toBe(-18);
  });
});

// ------------------------------------------------------------------ roster / pose events

describe('roster and pose events', () => {
  it('resyncs avatars and filters poses from the local player and empty entries', () => {
    const fake = begin();
    f.syncRoster.mockClear();
    f.setTags.mockClear();
    f.pushPoses.mockClear();

    fake.emit('lobby', undefined);
    expect(f.syncRoster).toHaveBeenCalledWith(fake.raw.lobby.players, 'me');
    expect(f.setTags).toHaveBeenCalledWith(0);

    fake.emit('poses', { me: pose(), foe: pose({ x: 4 }), ghost: undefined });
    expect(f.syncRoster).toHaveBeenCalledTimes(2);
    expect(f.pushPoses).toHaveBeenCalledWith({ foe: pose({ x: 4 }) });
  });

  it('forwards weapon drop snapshots', () => {
    const fake = begin();
    const drops = [{ id: 1, weapon: 'ar', ammo: 3, x: 0, y: 0, z: 0 }];
    fake.emit('weaponDrops', drops);
    expect(f.syncDrops).toHaveBeenCalledWith(drops);
  });

  it('forwards remote shots but not its own', () => {
    const fake = begin();
    fake.emit('shot', { id: 'me', weapon: 'ar', ox: 0, oy: 0, oz: 0, dx: 0, dy: 0, dz: -1 });
    expect(f.avatarShot).not.toHaveBeenCalled();

    fake.emit('shot', {
      id: 'foe',
      weapon: 'ar',
      hand: 'left',
      ox: 0,
      oy: 0,
      oz: 0,
      dx: 0,
      dy: 0,
      dz: -1,
    });
    expect(f.avatarShot).toHaveBeenLastCalledWith('foe', 'ar', 'left');

    fake.emit('shot', { id: 'mate', weapon: 'pistol', ox: 0, oy: 0, oz: 0, dx: 0, dy: 0, dz: -1 });
    expect(f.avatarShot).toHaveBeenLastCalledWith('mate', 'pistol', undefined);
  });
});

// ------------------------------------------------------------------ weapon actions

describe('weapon actions and requests', () => {
  it('applies authoritative revisions and guards stale or dead clients', () => {
    const fake = begin();
    fake.emit('weaponAction', { revision: -1, change: null });
    expect(f.applyInventory).not.toHaveBeenCalled();

    fake.emit('weaponAction', { revision: 4, change: null });
    expect(f.applyInventory).not.toHaveBeenCalled();
    expect(isMultiplayerWeaponActionPending()).toBe(false);

    fake.emit('weaponAction', {
      revision: 5,
      change: { slots: ['ar', 'pistol'], equipped: 'ar', pickedUp: null },
    });
    expect(f.applyInventory).toHaveBeenCalledWith(['ar', 'pistol'], 'ar', undefined);

    fake.emit('weaponAction', {
      revision: 6,
      change: {
        slots: ['ar', 'pistol'],
        equipped: 'pistol',
        pickedUp: { weapon: 'pistol', ammo: 5 },
      },
    });
    expect(f.applyInventory).toHaveBeenLastCalledWith(['ar', 'pistol'], 'pistol', {
      weapon: 'pistol',
      ammo: 5,
    });

    fake.emit('kill', { victim: 'me', killer: 'foe', scores: [0, 1] });
    f.applyInventory.mockClear();
    fake.emit('weaponAction', {
      revision: 99,
      change: { slots: ['ar', 'pistol'], equipped: 'ar', pickedUp: null },
    });
    expect(f.applyInventory).not.toHaveBeenCalled();
  });

  it('sends pickup requests aligned to the crosshair', () => {
    const fake = begin();
    mpInteractWithDroppedWeapon(7);
    expect(f.sendWeaponAction).toHaveBeenCalledWith(0, { targetId: 7, automatic: false });
    expect(f.worldDirection).toHaveBeenCalledOnce();
    const sent = f.sendPose.mock.calls[0]![0] as { yaw: number; pitch: number; weapon: string };
    expect(sent.yaw).toBeCloseTo(0);
    expect(sent.pitch).toBeCloseTo(0);
    expect(sent.weapon).toBe('ar');
    expect(f.sendPose).toHaveBeenCalledTimes(1);
    expect(fake.handlerCount('shot')).toBe(1);
  });

  it('rejects requests while pending, dead, game over, unlocked, or unarmed', () => {
    const fake = begin();

    expect(mpInteractWithDroppedWeapon(1)).toBeUndefined();
    expect(isMultiplayerWeaponActionPending()).toBe(true);
    f.sendWeaponAction.mockClear();
    mpInteractWithDroppedWeapon(2);
    expect(f.sendWeaponAction).not.toHaveBeenCalled();

    vi.spyOn(performance, 'now').mockReturnValue(2000);
    input.pointerLocked = false;
    mpInteractWithDroppedWeapon(3);
    expect(f.sendWeaponAction).not.toHaveBeenCalled();

    input.pointerLocked = true;
    game.gameOver = true;
    mpInteractWithDroppedWeapon(4);
    expect(f.sendWeaponAction).not.toHaveBeenCalled();

    game.gameOver = false;
    f.getEquipped.mockReturnValue(null);
    mpInteractWithDroppedWeapon(null);
    expect(f.sendWeaponAction).not.toHaveBeenCalled();

    f.getEquipped.mockReturnValue('knife');
    mpInteractWithDroppedWeapon(null);
    expect(f.sendWeaponAction).not.toHaveBeenCalled();

    f.getEquipped.mockReturnValue('ar');
    mpInteractWithDroppedWeapon(null);
    expect(f.sendWeaponAction).toHaveBeenCalledWith(0, { targetId: null, automatic: false });

    fake.emit('kill', { victim: 'me', killer: 'foe', scores: [0, 1] });
    f.sendWeaponAction.mockClear();
    mpInteractWithDroppedWeapon(8);
    expect(f.sendWeaponAction).not.toHaveBeenCalled();
    expect(isMultiplayerWeaponActionPending()).toBe(false);
  });

  it('announces the pose loadout and forwards loadout edits to the host for the next spawn', () => {
    const fake = begin();
    updateMultiplayer(1, false);
    const weapons = f.sendPose.mock.calls.at(-1)?.[1] as { loadout: unknown } | undefined;
    expect(weapons?.loadout).toEqual({ kit: 'assault', primary: 'ar', secondary: 'pistol' });

    f.resetLoadout.mockClear();
    for (const fn of f.storeListeners) fn('profile');
    expect(f.setLoadout).not.toHaveBeenCalled();
    for (const fn of f.storeListeners) fn('loadout');
    expect(f.setLoadout).toHaveBeenCalledWith({ kit: 'recon', primary: 'scout', secondary: 'usp' });
    // the local weapons only change on respawn
    expect(f.resetLoadout).not.toHaveBeenCalled();

    fake.emit('kill', { victim: 'me', killer: 'foe', scores: [0, 1] });
    f.applyStoredLoadout.mockClear();
    fake.emit('respawn', { id: 'me', x: 0, y: 0, z: 0, yaw: 0, weaponRevision: 1 });
    expect(f.applyStoredLoadout).toHaveBeenCalledOnce();
    expect(f.resetLoadout).toHaveBeenCalledOnce();

    stopMultiplayerMatch();
    expect(f.storeListeners).toHaveLength(0);
  });

  it('expires the pending weapon-action window after the timeout', () => {
    begin();
    mpInteractWithDroppedWeapon(1);
    expect(isMultiplayerWeaponActionPending()).toBe(true);
    vi.spyOn(performance, 'now').mockReturnValue(1600);
    expect(isMultiplayerWeaponActionPending()).toBe(false);
  });
});

// ------------------------------------------------------------------ shots and hits

describe('shots and hits', () => {
  it('sends shots with and without a firing hand', () => {
    begin();
    const origin = { x: 1, y: 2, z: 3 };
    const dir = { x: 0, y: 0, z: -1 };
    mpReportShot('ar', origin as never, dir as never);
    expect(f.sendShot).toHaveBeenLastCalledWith({
      weapon: 'ar',
      ox: 1,
      oy: 2,
      oz: 3,
      dx: 0,
      dy: 0,
      dz: -1,
    });
    mpReportShot('pistol', origin as never, dir as never, 'left');
    expect(f.sendShot).toHaveBeenLastCalledWith({
      weapon: 'pistol',
      hand: 'left',
      ox: 1,
      oy: 2,
      oz: 3,
      dx: 0,
      dy: 0,
      dz: -1,
    });
    expect(f.sendPose).toHaveBeenCalledTimes(2);
  });

  it('sends unarmed poses and zero ammo for empty slots', () => {
    begin();
    f.getEquipped.mockReturnValue(null);
    game.weaponSlots = [null, null] as never;
    mpReportShot('ar', { x: 0, y: 0, z: 0 } as never, { x: 0, y: 0, z: -1 } as never);
    const sentPose = f.sendPose.mock.calls[0]![0] as { weapon: string };
    const sentWeapons = f.sendPose.mock.calls[0]![1] as { ammo: [number, number] };
    expect(sentPose.weapon).toBe('unarmed');
    expect(sentWeapons.ammo).toEqual([0, 0]);
  });

  it('registers hits only for known opponents', () => {
    begin();

    f.getAvatarTeam.mockReturnValue(undefined);
    mpRegisterHit('ghost', 10);
    expect(f.sendHit).not.toHaveBeenCalled();

    f.getAvatarTeam.mockReturnValue(0);
    mpRegisterHit('mate', 10);
    expect(f.sendHit).not.toHaveBeenCalled();

    f.getAvatarTeam.mockReturnValue(1);
    mpRegisterHit('foe', 25);
    expect(f.sendHit).toHaveBeenCalledWith('foe', 25);
    expect(f.showHitMarker).toHaveBeenCalledWith(false);
    expect(f.hit).toHaveBeenCalledOnce();

    mpRegisterHit('foe', 25, true);
    expect(f.showHitMarker).toHaveBeenLastCalledWith(false, true);
  });
});

// ------------------------------------------------------------------ damage events

describe('damage events', () => {
  it('flashes, points at the attacker, and clears the flash', () => {
    const fake = begin();

    fake.emit('damage', { target: 'me', attacker: 'foe', hp: 40, zoneKill: false });
    expect(player.hp).toBe(40);
    expect(dmgFlashEl.style.opacity).toBe('1');
    expect(f.showDamageDir).not.toHaveBeenCalled();
    expect(f.damage).toHaveBeenCalledOnce();
    expect(f.hud).toHaveBeenCalled();
    vi.advanceTimersByTime(120);
    expect(dmgFlashEl.style.opacity).toBe('0');

    f.getAvatarPosition.mockReturnValue({ x: 1, y: 2, z: 3 });
    fake.emit('damage', { target: 'me', attacker: 'foe', hp: 20, zoneKill: false });
    expect(f.showDamageDir).toHaveBeenCalledWith({ x: 1, y: 2, z: 3 });

    fake.emit('damage', { target: 'foe', attacker: 'me', hp: 10, zoneKill: false });
    expect(f.avatarDamaged).toHaveBeenCalledWith('foe');
  });
});

// ------------------------------------------------------------------ kills, death, respawns

describe('kill, death and respawn events', () => {
  it('marks the local player dead and respawns with a fresh loadout', () => {
    const fake = begin();
    const seen = vi.fn();
    window.addEventListener('mp:kill', seen);

    fake.emit('kill', { victim: 'me', killer: 'foe', scores: [2, 3] });
    expect(game.mpScores).toEqual([2, 3]);
    expect(seen).toHaveBeenCalledOnce();
    const event = seen.mock.calls[0]![0] as CustomEvent;
    expect(event.type).toBe('mp:kill');
    expect((event.detail as { victim: string }).victim).toBe('me');
    expect(isLocalDead()).toBe(true);
    expect(player.hp).toBe(0);
    expect(input.mouseDown).toBe(false);
    expect(input.secondaryDown).toBe(false);
    expect(input.adsHeld).toBe(false);
    expect(f.cancelArmor).toHaveBeenCalled();
    expect(f.startDeathCam).toHaveBeenCalledOnce();
    expect(f.hideLegs).toHaveBeenCalled();
    expect(f.hud).toHaveBeenCalled();

    vi.spyOn(performance, 'now').mockReturnValue(1500);
    updateMultiplayer(0.1, false);
    expect(f.updateDeathCam).toHaveBeenCalledWith(0.1);

    input.pointerLocked = false;
    fake.emit('respawn', {
      id: 'me',
      x: 4,
      y: 1,
      z: 6,
      yaw: 2,
      weaponRevision: 9,
      loadout: ['ar', 'pistol'],
    });
    expect(isLocalDead()).toBe(false);
    expect(f.resetDeathCam).toHaveBeenCalled();
    expect(f.playerPos.x).toBe(4);
    expect(f.playerPos.y).toBeCloseTo(2.6);
    expect(f.playerPos.z).toBe(6);
    expect(player.yaw).toBe(2);
    expect(player.hp).toBe(100);
    expect(f.resetLoadout).toHaveBeenCalledWith(['ar', 'pistol']);
    expect(f.showMenu).toHaveBeenCalled();
    expect(f.hud).toHaveBeenCalled();

    window.removeEventListener('mp:kill', seen);

    // the authoritative revision is now high enough that lower ones are ignored
    fake.emit('weaponAction', {
      revision: 8,
      change: { slots: ['ar', 'pistol'], equipped: 'ar', pickedUp: null },
    });
    expect(f.applyInventory).not.toHaveBeenCalled();
  });

  it('does not open the menu on respawn when still pointer-locked', () => {
    const fake = begin();
    fake.emit('kill', { victim: 'me', killer: 'foe', scores: [0, 1] });
    f.showMenu.mockClear();
    input.pointerLocked = true;
    fake.emit('respawn', { id: 'me', x: 0, y: 0, z: 0, yaw: 0, weaponRevision: 1 });
    expect(f.showMenu).not.toHaveBeenCalled();
    expect(f.resetLoadout).toHaveBeenCalledWith(undefined);
  });

  it('awards local kills and hides remote deaths', () => {
    const fake = begin();
    game.score = 2;
    f.showHitMarker.mockClear();

    fake.emit('kill', { victim: 'foe', killer: 'me', scores: [3, 0] });
    expect(f.setAvatarDead).toHaveBeenCalledWith('foe', true);
    expect(f.kill).toHaveBeenCalledOnce();
    expect(game.score).toBe(3);
    expect(f.showHitMarker).toHaveBeenCalledWith(true);

    f.kill.mockClear();
    fake.emit('kill', { victim: 'mate', killer: 'foe', scores: [3, 1] });
    expect(f.setAvatarDead).toHaveBeenLastCalledWith('mate', true);
    expect(f.kill).not.toHaveBeenCalled();
    expect(game.score).toBe(3);
  });

  it('shows a headshot marker for a multiplayer headshot kill', () => {
    const fake = begin();
    f.getAvatarTeam.mockReturnValue(1);
    f.showHitMarker.mockClear();

    mpRegisterHit('foe', 100, true);
    fake.emit('kill', { victim: 'foe', killer: 'me', scores: [1, 0] });

    expect(f.showHitMarker).toHaveBeenLastCalledWith(true, true);
  });

  it('handles a self-kill without awarding a kill', () => {
    const fake = begin();
    fake.emit('kill', { victim: 'me', killer: 'me', scores: [0, 0] });
    expect(f.kill).not.toHaveBeenCalled();
    expect(f.showHitMarker).not.toHaveBeenCalled();
    expect(isLocalDead()).toBe(true);
  });

  it('teleports remote respawns with their second-slot loadout', () => {
    const fake = begin();
    fake.emit('respawn', {
      id: 'foe',
      x: 7,
      y: 0,
      z: 8,
      yaw: 1,
      weaponRevision: 2,
      loadout: ['smg', 'ar'],
    });
    expect(f.teleportAvatar).toHaveBeenCalledWith('foe', 7, 0, 8, 1, 'ar');

    fake.emit('respawn', { id: 'mate', x: 1, y: 0, z: 2, yaw: 0, weaponRevision: 3 });
    expect(f.teleportAvatar).toHaveBeenLastCalledWith('mate', 1, 0, 2, 0, undefined);
  });
});

// ------------------------------------------------------------------ pings, end, closed

describe('ping, end and closed events', () => {
  it('sends pings only while alive in a running match', () => {
    const fake = begin();
    const target = { kind: 'enemy', id: 'foe' } as const;

    sendMultiplayerPing(target);
    expect(f.sendPing).toHaveBeenLastCalledWith(target);

    game.gameOver = true;
    sendMultiplayerPing(target);
    expect(f.sendPing).toHaveBeenCalledTimes(1);

    game.gameOver = false;
    fake.emit('kill', { victim: 'me', killer: 'foe', scores: [0, 1] });
    sendMultiplayerPing(target);
    expect(f.sendPing).toHaveBeenCalledTimes(1);
  });

  it('accepts and broadcasts ping events', () => {
    const fake = begin();
    const seen = vi.fn();
    window.addEventListener('mp:ping', seen);
    const target = { kind: 'place', x: 1, y: 2, z: 3 } as const;
    fake.emit('ping', { player: 'foe', target });
    expect(f.acceptPing).toHaveBeenCalledWith(target);
    expect(seen).toHaveBeenCalledOnce();
    window.removeEventListener('mp:ping', seen);
  });

  it('freezes the world on match end', () => {
    const fake = begin();
    const seen = vi.fn();
    window.addEventListener('mp:end', seen);
    fake.emit('end', { winner: 1, scores: [4, 7] });
    expect(game.mpScores).toEqual([4, 7]);
    expect(game.gameOver).toBe(true);
    expect(input.mouseDown).toBe(false);
    expect(input.secondaryDown).toBe(false);
    expect(input.adsHeld).toBe(false);
    expect(f.cancelArmor).toHaveBeenCalled();
    expect(f.exitLock).toHaveBeenCalled();
    expect(f.hideLegs).toHaveBeenCalled();
    expect(f.hud).toHaveBeenCalled();
    expect(seen).toHaveBeenCalledOnce();
    window.removeEventListener('mp:end', seen);
  });

  it('freezes the world when the session closes', () => {
    const fake = begin();
    const seen = vi.fn();
    window.addEventListener('mp:closed', seen);
    fake.emit('closed', 'host left');
    expect(game.gameOver).toBe(true);
    expect(f.exitLock).toHaveBeenCalled();
    const event = seen.mock.calls[0]![0] as CustomEvent;
    expect(event.detail).toBe('host left');
    window.removeEventListener('mp:closed', seen);
  });
});

// ------------------------------------------------------------------ opponents

describe('multiplayer opponents', () => {
  it('lists living opponents with their avatar weapons', () => {
    begin({
      players: [
        { ...me, team: 0 },
        { ...foe, id: 'dead', alive: false },
        { ...foe, id: 'mate', team: 0 },
        { ...foe, id: 'enemy', name: 'Enemy', team: 1 },
        { ...foe, id: 'bot', name: 'Bot', team: 1, bot: true },
      ],
    });
    expect(getMultiplayerOpponents()).toEqual([{ name: 'Enemy', weapon: 'pistol' }]);
    expect(f.getAvatarWeapon).toHaveBeenCalledWith('enemy');
  });
});

// ------------------------------------------------------------------ update loop

describe('per-frame update', () => {
  it('does nothing without a session', () => {
    updateMultiplayer(0.1, true);
    expect(f.updateAvatars).not.toHaveBeenCalled();
  });

  it('detects movement and sends poses at the state rate', () => {
    begin();
    f.sendPose.mockClear();
    player.pos.set(-17, 1.6, 18);
    updateMultiplayer(1, true);
    expect(f.updateAvatars).toHaveBeenCalledWith(1);
    expect(f.sendPose).toHaveBeenCalledOnce();
    const sent = f.sendPose.mock.calls[0]![0] as { moving: boolean; sprinting: boolean };
    expect(sent.moving).toBe(true);
    expect(sent.sprinting).toBe(true);
    expect(sent).not.toHaveProperty('traversal');

    player.traversal = {
      kind: 'climb',
      elapsed: 0.5,
      duration: 1,
      glassBroken: false,
    } as unknown as typeof player.traversal;
    f.sendPose.mockClear();
    updateMultiplayer(1, true);
    expect(f.sendPose.mock.calls[0]![0]).toMatchObject({ traversal: { kind: 'climb', t: 0.5 } });
    player.traversal = null;

    player.sliding = true;
    player.pos.set(-15, 1.6, 18);
    updateMultiplayer(0.01, true);
    expect((f.sendPose.mock.calls[1]![0] as { sprinting: boolean }).sprinting).toBe(false);
  });

  it('does not accumulate motion for a zero delta and resets seen flags after sending', () => {
    begin();
    updateMultiplayer(0, true);
    expect(f.sendPose).not.toHaveBeenCalled();

    player.pos.set(-17, 1.6, 18);
    updateMultiplayer(0.02, false);
    expect(f.sendPose).not.toHaveBeenCalled();
    updateMultiplayer(0.02, false);
    expect(f.sendPose).not.toHaveBeenCalled();
    updateMultiplayer(0.02, false);
    expect(f.sendPose).toHaveBeenCalledOnce();

    // the send consumes the seen flags
    f.sendPose.mockClear();
    updateMultiplayer(0.02, false);
    updateMultiplayer(0.02, false);
    updateMultiplayer(0.02, false);
    expect(f.sendPose).toHaveBeenCalledOnce();
    expect((f.sendPose.mock.calls[0]![0] as { moving: boolean }).moving).toBe(false);
  });

  it('does not send poses while dead but keeps the death cam running', () => {
    const fake = begin();
    fake.emit('kill', { victim: 'me', killer: 'foe', scores: [0, 1] });
    f.updateDeathCam.mockClear();
    f.sendPose.mockClear();
    updateMultiplayer(0.2, true);
    expect(f.updateDeathCam).toHaveBeenCalledWith(0.2);
    expect(f.sendPose).not.toHaveBeenCalled();
    expect(f.updateAvatars).toHaveBeenCalledOnce();
  });

  it('never auto-requests nearby weapon drops', () => {
    begin();
    input.pointerLocked = true;
    f.sendWeaponAction.mockClear();
    updateMultiplayer(0, false);
    expect(f.sendWeaponAction).not.toHaveBeenCalled();
  });
});

// ------------------------------------------------------------------ stopping and leaving

describe('stopping and leaving', () => {
  it('detaches handlers and freezes an active match', () => {
    const fake = begin();
    expect(fake.handlerCount('lobby')).toBe(1);
    stopMultiplayerMatch();
    expect(fake.handlerCount('lobby')).toBe(0);
    expect(f.clearAvatars).toHaveBeenCalled();
    expect(f.clearPings).toHaveBeenCalled();
    expect(f.clearDrops).toHaveBeenCalled();
    expect(f.resetDeathCam).toHaveBeenCalled();
    expect(f.exitLock).toHaveBeenCalled();
    expect(game.gameOver).toBe(true);

    // second call is harmless and does not touch the world again
    f.exitLock.mockClear();
    stopMultiplayerMatch();
    expect(f.exitLock).not.toHaveBeenCalled();
  });

  it('returns to the solo menu and tolerates a session that fails to close', () => {
    begin({
      leave: () => {
        throw new Error('closed');
      },
    });
    game.score = 4;
    game.mpScores = [1, 2];
    player.hp = 3;
    dmgFlashEl.style.opacity = '1';

    leaveMultiplayer();
    expect(game.mode).toBe('solo');
    expect(game.started).toBe(false);
    expect(game.gameOver).toBe(false);
    expect(game.score).toBe(0);
    expect(game.mpScores).toEqual([0, 0]);
    expect(player.hp).toBe(100);
    expect(dmgFlashEl.style.opacity).toBe('0');
    expect(f.clearDamageDirs).toHaveBeenCalled();
    expect(f.exitLock).toHaveBeenCalled();
    expect(f.hud).toHaveBeenCalled();
    expect(f.showMenu).toHaveBeenCalled();
  });

  it('leaves cleanly with no session', () => {
    leaveMultiplayer();
    expect(game.mode).toBe('solo');
    expect(f.hud).toHaveBeenCalled();
    expect(f.showMenu).toHaveBeenCalled();
  });

  it('closes an active session on leave', () => {
    const leave = vi.fn();
    begin({ leave });
    leaveMultiplayer();
    expect(leave).toHaveBeenCalledOnce();
  });
});

describe('downed / revive wiring', () => {
  it('binds the downed module for the match and unbinds it on stop', () => {
    const fake = begin();
    expect(f.bindDowned).toHaveBeenCalledWith(fake.session, getMyTeam, expect.any(Function));
    const isBomb = f.bindDowned.mock.calls[0]![2] as () => boolean;
    expect(isBomb()).toBe(false);
    updateMultiplayer(0.016, false);
    expect(f.updateDowned).toHaveBeenCalled();
    stopMultiplayerMatch();
    expect(f.unbindDowned).toHaveBeenCalledOnce();
  });

  it('echoes the downed flag in the sent pose', () => {
    begin();
    updateMultiplayer(0.2, false);
    const sent = f.sendPose.mock.calls.at(-1)![0] as { downed?: boolean; action?: string };
    expect(sent.downed).toBe(false);
    expect(sent.action).toBeUndefined();
  });
});

// ------------------------------------------------------------------ game modes

const roundState = (patch: Partial<RoundState> = {}): RoundState => ({
  round: 1,
  attackers: 0,
  phase: 'live',
  remainingMs: 60_000,
  wins: [0, 0],
  sites: [
    { id: 'A', x: 10, z: 0, radius: 4 },
    { id: 'B', x: -10, z: 0, radius: 4 },
  ],
  bomb: null,
  action: null,
  winner: null,
  reason: null,
  ...patch,
});

describe('game modes', () => {
  afterEach(() => removeRoundHud());

  it('stores the mode, defaults to tdm and exposes it only during a match', () => {
    expect(getMpGameMode()).toBeNull();
    begin();
    expect(getMpGameMode()).toBe('tdm');
    expect(f.setFfaMode).toHaveBeenCalledWith(false);
    begin({ mode: 'ffa' });
    expect(getMpGameMode()).toBe('ffa');
    expect(f.setFfaMode).toHaveBeenLastCalledWith(true);
    stopMultiplayerMatch();
    expect(getMpGameMode()).toBeNull();
  });

  it('does not skip same-team hits in free for all', () => {
    begin({ mode: 'ffa' });
    f.getAvatarTeam.mockReturnValue(0);
    mpRegisterHit('mate', 20);
    expect(f.sendHit).toHaveBeenCalledWith('mate', 20);
    expect(isFriendlyTeam(0)).toBe(false);
    expect(isFriendly('mate')).toBe(false);
  });

  it('treats same-team players as friendly in team modes', () => {
    begin();
    f.getAvatarTeam.mockReturnValue(0);
    expect(isFriendly('mate')).toBe(true);
    f.getAvatarTeam.mockReturnValue(undefined);
    expect(isFriendly('foe')).toBe(false); // falls back to the roster: foe is team 1
  });

  it('lists every other living player as an opponent in free for all', () => {
    begin({ mode: 'ffa', players: [me, { ...foe, id: 'mate', name: 'Mate', team: 0 }, foe] });
    expect(getMultiplayerOpponents().map((o) => o.name)).toEqual(['Mate', 'Foe']);
  });

  it('wires vitals, plates and fresh-life resets', () => {
    const fake = begin();
    expect(f.resetLocalVitals).toHaveBeenCalled();
    expect(game.armor).toBe(2);
    const handler = f.setPlateHandler.mock.calls.at(-1)![0] as () => void;
    handler();
    expect(f.sendPlate).toHaveBeenCalledOnce();

    fake.emit('vitals', { hp: 70, armor: 50, plates: 1 });
    expect(f.setLocalVitals).toHaveBeenLastCalledWith(70, 50);
    expect(game.armor).toBe(1);

    fake.emit('damage', { target: 'me', attacker: 'foe', hp: 40, zoneKill: false, armor: 10 });
    expect(f.setLocalVitals).toHaveBeenLastCalledWith(40, 10);
    expect(f.noteLocalDamage).toHaveBeenCalledOnce();

    // knocked down: hp is the bleed pool, the downed module owns it
    f.setLocalVitals.mockClear();
    fake.emit('damage', {
      target: 'me',
      attacker: 'foe',
      hp: 100,
      zoneKill: false,
      armor: 0,
      downed: true,
    });
    expect(f.setLocalVitals).not.toHaveBeenCalled();
    expect(f.noteLocalDamage).toHaveBeenCalledTimes(2);

    f.resetLocalVitals.mockClear();
    fake.emit('respawn', { id: 'me', x: 0, y: 0, z: 0, yaw: 0, weaponRevision: 1 });
    expect(f.resetLocalVitals).toHaveBeenCalledOnce();
    expect(game.armor).toBe(2);

    stopMultiplayerMatch();
    expect(f.setPlateHandler).toHaveBeenLastCalledWith(null);
  });

  it('keeps the current armor when the damage message has none', () => {
    const fake = begin();
    (player as unknown as { armor: number }).armor = 33;
    fake.emit('damage', { target: 'me', attacker: 'foe', hp: 50, zoneKill: false });
    expect(f.setLocalVitals).toHaveBeenLastCalledWith(50, 33);
  });

  it('plays the armor break cue only for my own hits', () => {
    const fake = begin();
    fake.emit('damage', {
      target: 'foe',
      attacker: 'mate',
      hp: 90,
      zoneKill: false,
      armorBroke: true,
    });
    expect(f.showArmorBreak).not.toHaveBeenCalled();
    fake.emit('damage', { target: 'foe', attacker: 'me', hp: 90, zoneKill: false, armor: 20 });
    expect(f.showArmorBreak).not.toHaveBeenCalled();
    fake.emit('damage', {
      target: 'foe',
      attacker: 'me',
      hp: 90,
      zoneKill: false,
      armorBroke: true,
    });
    expect(f.showArmorBreak).toHaveBeenCalledOnce();
  });
});

describe('bomb mode', () => {
  afterEach(() => removeRoundHud());

  it('shows the sites, binds plant/defuse and applies the lobby round', () => {
    mountRoundHud();
    const r = roundState({ phase: 'pre', remainingMs: 5000 });
    begin({ mode: 'bomb', round: r });
    expect(f.bomb.showBombSites).toHaveBeenCalledWith(r.sites);
    expect(f.bomb.bindBombHold).toHaveBeenCalledOnce();
    expect(f.bomb.syncBombRound).toHaveBeenCalledWith(r, null, 0);
    expect(getMpRound()).toBe(r);
    expect(isRoundFrozen()).toBe(true);
    expect(getRoundHud()?.text).toContain('ROUND STARTS IN 5');
  });

  it('falls back to the map sites without a round snapshot', () => {
    begin({ mode: 'bomb' });
    expect(f.getBombSites).toHaveBeenCalled();
    expect(getMpRound()).toBeNull();
    expect(isRoundFrozen()).toBe(false);
  });

  it('updates round state, HUD and hold action from round messages', () => {
    mountRoundHud();
    const fake = begin({ mode: 'bomb' });
    const seen = vi.fn();
    window.addEventListener('mp:round', seen);
    const live = roundState({ round: 2, remainingMs: 90_000, wins: [1, 0] });
    fake.emit('round', { round: live });
    expect(getMpRound()).toBe(live);
    expect(isRoundFrozen()).toBe(false);
    expect(f.bomb.syncBombHoldAction).toHaveBeenCalledWith(live, 'me', 0);
    expect(seen).toHaveBeenCalledOnce();
    const text = getRoundHud()?.text ?? '';
    expect(text).toContain('ROUND 2/5');
    expect(text).toContain('ATTACK');
    expect(text).toContain('1:30');

    vi.spyOn(performance, 'now').mockReturnValue(30_000);
    expect(getMpRoundRemainingMs()).toBe(60_000);

    const post = roundState({
      round: 2,
      phase: 'post',
      remainingMs: 6000,
      winner: 1,
      reason: 'defused',
    });
    fake.emit('round', { round: post });
    expect(f.bomb.syncBombRound).toHaveBeenLastCalledWith(post, live, 30_000);
    expect(getRoundHud()?.text).toContain('BLUE WINS THE ROUND');
    expect(getRoundHud()?.text).toContain('Bomb defused');
    window.removeEventListener('mp:round', seen);
  });

  it('does not report hits during the pre-round freeze', () => {
    const fake = begin({ mode: 'bomb' });
    fake.emit('round', { round: roundState({ phase: 'pre' }) });
    mpRegisterHit('foe', 30);
    expect(f.sendHit).not.toHaveBeenCalled();
  });

  it('spectates after the death cam instead of counting down a respawn', () => {
    mountRoundHud();
    const fake = begin({ mode: 'bomb' });
    fake.emit('round', { round: roundState() });
    fake.emit('kill', { victim: 'me', killer: 'foe', scores: [0, 0] });
    updateMultiplayer(0.1, false);
    expect(f.startSpectating).not.toHaveBeenCalled();

    f.deathCamComplete.mockReturnValue(true);
    updateMultiplayer(0.1, false);
    expect(f.startSpectating).toHaveBeenCalledOnce();
    expect(f.updateSpectate).toHaveBeenCalledWith(0.1);
    expect(document.getElementById('deathOverlay')?.textContent).toBe('ELIMINATED — spectating');
    const binding = f.startSpectating.mock.calls[0]![0] as {
      onTargetChange: (name: string | null) => void;
    };
    binding.onTargetChange('Mate');
    expect(getRoundHud()?.text).toContain('SPECTATING Mate');

    updateMultiplayer(0.1, false);
    expect(f.startSpectating).toHaveBeenCalledOnce();

    // the next round stops spectating; the host's respawn revives me
    fake.emit('round', { round: roundState({ round: 2, phase: 'pre' }) });
    expect(f.stopSpectating).toHaveBeenCalled();
    expect(f.clearPings).toHaveBeenCalled();
    fake.emit('respawn', { id: 'me', x: 1, y: 0, z: 1, yaw: 0, weaponRevision: 2 });
    expect(isLocalDead()).toBe(false);
  });

  it('keeps the respawn countdown in team deathmatch', () => {
    const fake = begin();
    fake.emit('kill', { victim: 'me', killer: 'foe', scores: [0, 1] });
    f.deathCamComplete.mockReturnValue(true);
    updateMultiplayer(0.1, false);
    expect(f.startSpectating).not.toHaveBeenCalled();
    expect(document.getElementById('deathOverlay')?.textContent).toBe('RESPAWN IN 3');
  });

  it('runs bomb visuals per frame and clears them on stop', () => {
    const fake = begin({ mode: 'bomb' });
    fake.emit('round', { round: roundState({ phase: 'planted', remainingMs: 40_000 }) });
    updateMultiplayer(0.1, false);
    expect(f.bomb.expireStaleBombAction).toHaveBeenCalledWith(0);
    expect(f.bomb.updateBombVisuals).toHaveBeenCalledWith(getMpRound(), 40_000, 0);
    stopMultiplayerMatch();
    expect(f.bomb.clearBomb).toHaveBeenCalled();
    expect(getMpRound()).toBeNull();
  });
});
