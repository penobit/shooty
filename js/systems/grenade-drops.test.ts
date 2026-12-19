// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from 'vitest';
import { Group, Vector3 } from 'three';

const f = vi.hoisted(() => ({ add: vi.fn(), remove: vi.fn(), send: vi.fn() }));
vi.mock('../core/scene.ts', () => ({ scene: { add: f.add, remove: f.remove } }));
vi.mock('../entities/player.ts', () => ({
  player: { pos: new Vector3(0, 1.6, 0), stanceHeight: 1.6 },
}));
vi.mock('../state.ts', () => ({
  game: { grenades: { explosive: 0, flash: 1, smoke: 0 }, loadout: { grenade: 'flash' } },
}));
vi.mock('./grenade-effects.ts', () => ({ createGrenadeMesh: () => new Group() }));
import {
  clearGrenadeDrops,
  interactGrenadeDrop,
  setGrenadePickupSender,
  syncGrenadeDrops,
  updateGrenadeDrops,
} from './grenade-drops.ts';

beforeEach(() => {
  clearGrenadeDrops();
  vi.clearAllMocks();
  document.body.innerHTML = '<div id="weaponPickupPrompt" hidden></div>';
  setGrenadePickupSender(f.send);
});

it('automatically requests matching grenades and offers F for another secondary', () => {
  syncGrenadeDrops([
    { id: 1, kind: 'explosive', count: 1, x: 0, y: 0, z: 0 },
    { id: 2, kind: 'smoke', count: 2, x: 0, y: 0, z: 0 },
  ]);
  vi.spyOn(performance, 'now').mockReturnValue(1000);
  updateGrenadeDrops(0.1, true);
  expect(f.send).toHaveBeenCalledWith(1, true);
  expect(document.getElementById('weaponPickupPrompt')?.textContent).toContain(
    '[F] Swap for SMOKE',
  );
  expect(interactGrenadeDrop()).toBe(true);
  expect(f.send).toHaveBeenCalledWith(2, false);
  clearGrenadeDrops();
  expect(f.remove).toHaveBeenCalledTimes(2);
  vi.restoreAllMocks();
});
