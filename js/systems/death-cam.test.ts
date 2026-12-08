import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PerspectiveCamera } from 'three';

const deps = vi.hoisted(() => ({
  wall: vi.fn(() => false),
  ground: vi.fn(() => 0),
  scope: vi.fn(),
}));
vi.mock('../core/scene', () => ({ camera: new PerspectiveCamera() }));
vi.mock('../models/weapons/viewmodel', () => ({ gunGroup: { visible: true } }));
vi.mock('../ui/scope', () => ({ updateScope: deps.scope }));
vi.mock('../world/collision', () => ({
  collidesWithWall: deps.wall,
  getGroundHeight: deps.ground,
}));

import { camera } from '../core/scene';
import { gunGroup } from '../models/weapons/viewmodel';
import { isDeathCamActive, resetDeathCam, startDeathCam, updateDeathCam } from './death-cam';

describe('death camera', () => {
  beforeEach(() => {
    resetDeathCam();
    deps.wall.mockReset().mockReturnValue(false);
    deps.ground.mockReset().mockReturnValue(0);
    deps.scope.mockClear();
    camera.position.set(1, 2, 3);
    camera.rotation.set(0, 0, 0);
    gunGroup.visible = true;
    vi.spyOn(Math, 'random').mockReturnValue(0.1);
  });

  it('starts once, hides weapon, and falls toward the ground', () => {
    startDeathCam();
    startDeathCam();
    expect(isDeathCamActive()).toBe(true);
    expect(deps.scope).toHaveBeenCalledTimes(1);
    expect(gunGroup.visible).toBe(false);
    updateDeathCam(0.5);
    expect(camera.position.y).toBeLessThan(2);
    expect(camera.position.z).toBeLessThan(3);
    expect(camera.rotation.z).toBeLessThan(0);
    updateDeathCam(10);
    expect(camera.position.y).toBeCloseTo(0.28);
    resetDeathCam();
    expect(camera.rotation.z).toBe(0);
    expect(gunGroup.visible).toBe(true);
    expect(isDeathCamActive()).toBe(false);
  });

  it('stays in place when the stumble hits a wall', () => {
    deps.wall.mockReturnValue(true);
    updateDeathCam(1);
    expect(camera.position.z).toBe(3);
    startDeathCam();
    updateDeathCam(1);
    expect(camera.position.x).toBe(1);
    expect(camera.position.z).toBe(3);
    resetDeathCam();
    resetDeathCam();
  });
});
