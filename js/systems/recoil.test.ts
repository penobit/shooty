import { beforeEach, describe, expect, it, vi } from 'vitest';
import { game } from '../state.ts';
import { WEAPONS } from '../weapons/definitions.ts';
import {
  getRecoilKick,
  getSpreadScale,
  getViewAngles,
  recordShot,
  resetRecoil,
  updateRecoil,
} from './recoil.ts';

vi.mock('../audio/audio.ts', () => ({ playNoise: vi.fn() }));
vi.mock('../audio/sounds.ts', () => ({ sounds: new Proxy({}, { get: () => vi.fn() }) }));
vi.mock('../ui/scope.ts', () => ({ getScopeSway: () => ({ pitch: 0.1, yaw: -0.2 }) }));

describe('view recoil', () => {
  beforeEach(() => {
    game.gameOver = false;
    game.currentWeaponKey = 'ar';
    resetRecoil();
    vi.spyOn(Math, 'random').mockReturnValue(0.75);
  });

  it('adds kick and yaw sway while growing and capping spread', () => {
    expect(getSpreadScale()).toBe(1);
    recordShot('ar');
    expect(getRecoilKick()).toBeGreaterThan(0);
    expect(getViewAngles(0, 0).yaw).toBeGreaterThan(-0.2);
    expect(getSpreadScale('ar', 1)).toBeLessThan(getSpreadScale('ar'));
    for (let i = 0; i < 200; i++) recordShot('ar');
    expect(getSpreadScale()).toBe(WEAPONS.ar.recoilPattern.maxSpreadScale);
    expect(getRecoilKick()).toBeLessThanOrEqual(WEAPONS.ar.recoilPattern.maxPitch);
  });

  it('reduces aimed kick, resets bursts after idle, and recovers offsets', () => {
    recordShot('ar', 1);
    const aimedKick = getRecoilKick();
    resetRecoil();
    recordShot('ar');
    expect(getRecoilKick()).toBeGreaterThan(aimedKick);
    updateRecoil(0.01);
    expect(getRecoilKick()).toBeGreaterThan(0);
    updateRecoil(1.1);
    expect(getSpreadScale()).toBe(1);
    expect(getRecoilKick()).toBeLessThan(aimedKick);
    updateRecoil(2);
    expect(getRecoilKick()).toBe(0);
  });

  it('clamps pitch and clears recoil at game over or when the weapon changes', () => {
    recordShot('ar');
    expect(getViewAngles(Math.PI, 0).pitch).toBeLessThan(Math.PI / 2);
    expect(getViewAngles(-Math.PI, 0).pitch).toBeGreaterThan(-Math.PI / 2);
    recordShot('pistol');
    expect(getSpreadScale('pistol')).toBeGreaterThan(1);
    game.gameOver = true;
    updateRecoil(0.1);
    expect(getRecoilKick()).toBe(0);
    expect(getSpreadScale()).toBe(1);
  });
});
