// @vitest-environment jsdom
import * as THREE from 'three';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const fixtures = vi.hoisted(() => ({
  game: {
    currentWeaponKey: 'sniper',
    started: true,
    gameOver: false,
    armor: 1,
    weapon: { reloading: false, switching: false },
  },
  input: { keys: { shift: false }, adsHeld: true },
  player: { hp: 50, maxHp: 100, armor: 40, maxArmor: 100 },
}));
vi.mock('../state.ts', () => ({ game: fixtures.game }));
vi.mock('../weapons/definitions.ts', () => ({
  WEAPONS: { sniper: { scoped: true }, pistol: { scoped: false } },
}));
vi.mock('../systems/input.ts', () => ({ input: fixtures.input }));
vi.mock('../entities/player.ts', () => ({ player: fixtures.player }));
vi.mock('../models/weapons/viewmodel.ts', () => ({ gunGroup: new THREE.Group() }));

import { gunGroup } from '../models/weapons/viewmodel.ts';

document.body.innerHTML = '<div id="scopeOverlay"></div><div id="scopeBreathHint"></div>';
const scope = await import('./scope.ts');

beforeEach(() => {
  // The module keeps breath/sway state; reset it so other test files sharing the
  // module instance (isolate: false) cannot affect these expectations.
  fixtures.input.keys.shift = false;
  scope.updateScope(1, 100);
});

afterEach(() => {
  fixtures.game.currentWeaponKey = 'sniper';
  fixtures.game.started = true;
  fixtures.game.gameOver = false;
  fixtures.game.weapon.reloading = false;
  fixtures.game.weapon.switching = false;
  fixtures.game.armor = 1;
  fixtures.input.adsHeld = true;
  fixtures.input.keys.shift = false;
  gunGroup.clear();
  scope.updateScope(1, 100);
  document.dispatchEvent(new Event('pointerlockchange'));
});

it('fades in the scope while aiming and returns zero sway for unscoped guns', () => {
  scope.updateScope(1, 0.016);
  expect(document.getElementById('scopeOverlay')?.style.opacity).toBe('1');
  expect(scope.getScopeSway().yaw).not.toBe(0);
  fixtures.game.currentWeaponKey = 'pistol';
  scope.updateScope(1, 0.016);
  expect(document.getElementById('scopeOverlay')?.style.opacity).toBe('0');
  expect(scope.getScopeSway()).toEqual({ pitch: 0, yaw: 0 });
});

it('holds breath while scoped and drops the scope when armor is used', () => {
  fixtures.input.keys.shift = true;
  scope.updateScope(1, 0.1);
  expect(document.getElementById('scopeBreathHint')?.hidden).toBe(true);
  document.dispatchEvent(new KeyboardEvent('keydown', { key: '4' }));
  expect(fixtures.input.adsHeld).toBe(false);
  expect(document.getElementById('scopeOverlay')?.style.opacity).toBe('0');
});

it('drops scope sway when pointer lock is released', () => {
  scope.updateScope(1, 0.1);
  expect(scope.getScopeSway()).not.toEqual({ pitch: 0, yaw: 0 });
  document.dispatchEvent(new Event('pointerlockchange'));
  expect(scope.getScopeSway()).toEqual({ pitch: 0, yaw: 0 });
  expect(document.getElementById('scopeOverlay')?.style.opacity).toBe('0');
});

it('fades viewmodel materials, including material arrays', () => {
  const material = new THREE.MeshBasicMaterial({
    transparent: false,
    opacity: 0.8,
    depthWrite: true,
  });
  const pair = [
    new THREE.MeshBasicMaterial({ transparent: false, opacity: 0.5, depthWrite: true }),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.4, depthWrite: false }),
  ];
  gunGroup.add(
    new THREE.Mesh(new THREE.BoxGeometry(), material),
    new THREE.Mesh(new THREE.BoxGeometry(), pair),
  );

  scope.updateScope(1, 0.1);
  expect(material.opacity).toBe(0);
  expect(material.transparent).toBe(true);
  expect(material.depthWrite).toBe(false);
  expect(pair[0]?.opacity).toBe(0);
  expect(pair[1]?.transparent).toBe(true);

  scope.updateScope(0, 0.1);
  expect(material.opacity).toBeCloseTo(0.8);
  expect(material.transparent).toBe(false);
  expect(material.depthWrite).toBe(true);
  expect(pair[1]?.transparent).toBe(true);
  expect(pair[1]?.opacity).toBeCloseTo(0.4);
});

it('releases a held breath as soon as aiming is lost', () => {
  fixtures.input.keys.shift = true;
  scope.updateScope(1, 0.1);
  expect(document.getElementById('scopeBreathHint')?.hidden).toBe(true);
  scope.updateScope(0.5, 0.1);
  expect(document.getElementById('scopeBreathHint')?.hidden).toBe(true);
});

it('ignores unrelated keys and armor use that cannot happen', () => {
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'x' }));
  fixtures.game.armor = 0;
  document.dispatchEvent(new KeyboardEvent('keydown', { key: '4' }));
  expect(fixtures.input.adsHeld).toBe(true);
});

it('exhausts a held breath and adds recovery sway', () => {
  fixtures.input.keys.shift = true;
  for (let i = 0; i < 57; i++) scope.updateScope(1, 0.1);
  const exhausted = scope.getScopeSway();
  expect(exhausted.pitch).not.toBe(0);
  scope.updateScope(1, 0.1);
  scope.getScopeSway();
  scope.updateScope(1, 0.1);
  scope.updateScope(1, 0.1);
  const recovering = scope.getScopeSway();
  expect(recovering.pitch).not.toBe(0);
});
