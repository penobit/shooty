// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PerspectiveCamera, Vector3 } from 'three';

const deps = vi.hoisted(() => ({
  scope: vi.fn(),
}));
vi.mock('../core/scene.ts', () => ({ camera: new PerspectiveCamera() }));
vi.mock('../models/weapons/viewmodel.ts', () => ({ gunGroup: { visible: true } }));
vi.mock('../ui/scope.ts', () => ({ updateScope: deps.scope }));

import { camera } from '../core/scene.ts';
import { gunGroup } from '../models/weapons/viewmodel.ts';
import {
  isDeathCamActive,
  isDeathCamComplete,
  resetDeathCam,
  startDeathCam,
  updateDeathCam,
} from './death-cam.ts';

describe('death camera', () => {
  beforeEach(() => {
    resetDeathCam();
    deps.scope.mockClear();
    camera.position.set(0, 1.6, 0);
    camera.rotation.set(0, 0, 0);
    gunGroup.visible = true;
  });

  it('detaches at the death spot while the player falls, then swings onto the killer', () => {
    startDeathCam(new Vector3(0, 0, -10));
    startDeathCam();
    expect(isDeathCamActive()).toBe(true);
    expect(isDeathCamComplete()).toBe(false);
    expect(deps.scope).toHaveBeenCalledTimes(1);
    expect(gunGroup.visible).toBe(false);

    // The camera stays put: it is detached from the falling player.
    updateDeathCam(0.3);
    expect(camera.position.toArray()).toEqual([0, 1.6, 0]);
    expect(camera.rotation.x).toBeCloseTo(0);
    expect(camera.rotation.y).toBeCloseTo(0);
    expect(camera.rotation.z).toBeCloseTo(0);

    // Still holding when the body has not finished falling.
    updateDeathCam(0.2);
    expect(camera.position.toArray()).toEqual([0, 1.6, 0]);

    // Fall is over: the view starts moving toward the killer.
    updateDeathCam(0.3);
    updateDeathCam(0.4);
    expect(camera.position.z).toBeLessThan(-1);
    expect(camera.position.z).toBeGreaterThan(-6.8);

    // Zoom settles at a close-up of the killer and holds there.
    updateDeathCam(2);
    updateDeathCam(2);
    expect(camera.position.x).toBeCloseTo(0);
    expect(camera.position.y).toBeCloseTo(1.45);
    expect(camera.position.z).toBeCloseTo(-6.8);
    expect(isDeathCamComplete()).toBe(true);

    const dir = camera.getWorldDirection(new Vector3());
    const toKiller = new Vector3(0, 1.45, -10).sub(camera.position).normalize();
    expect(dir.dot(toKiller)).toBeCloseTo(1, 5);
  });

  it('shows who got the kill while the camera is on them', () => {
    startDeathCam(new Vector3(0, 0, -10), 'Bot 7');
    const label = document.getElementById('deathKiller');
    expect(label?.textContent).toBe('KILLED BY BOT 7');
    expect(label?.style.display).toBe('block');

    updateDeathCam(0.7);
    updateDeathCam(2);
    updateDeathCam(2);
    expect(isDeathCamComplete()).toBe(true);
    expect(label?.style.display).toBe('none');
  });

  it('finishes after the fall when there is no killer to show', () => {
    startDeathCam();
    updateDeathCam(0.7);
    expect(isDeathCamComplete()).toBe(true);
    expect(camera.position.toArray()).toEqual([0, 1.6, 0]);
  });

  it('resets the camera and restores the weapon', () => {
    startDeathCam(new Vector3(2, 0, 3));
    updateDeathCam(3);
    resetDeathCam();
    resetDeathCam();
    expect(isDeathCamActive()).toBe(false);
    expect(isDeathCamComplete()).toBe(true);
    expect(camera.rotation.z).toBe(0);
    expect(gunGroup.visible).toBe(true);
  });
});
