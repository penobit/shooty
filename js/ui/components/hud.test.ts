// @vitest-environment jsdom
import { expect, it } from 'vitest';
import './hud.ts';

it('creates the HUD markup when connected and preserves existing content', () => {
  const el = document.createElement('game-hud');
  document.body.append(el);
  expect(el.querySelector('#crosshair')).not.toBeNull();
  expect(el.querySelector('#hp')).toBeNull();
  expect(el.querySelector('armor-meter .armorMeterSeg')).not.toBeNull();
  expect(el.querySelector('vitals-overlay .bloodEdge')).not.toBeNull();
  expect(el.querySelectorAll('#grenadePill .pill')).toHaveLength(2);
  expect(el.querySelector('#stats > #grenadePill')).not.toBeNull();
  expect(el.querySelectorAll('#grenadePill svg')).toHaveLength(3);
  expect(el.querySelector('#grenadePill .grenadeKey, #grenadePill .grenadeLabel')).toBeNull();
  expect(el.querySelector('#primaryGrenadeCount')).not.toBeNull();
  expect(el.querySelector('#secondaryGrenadeCount')).not.toBeNull();
  const node = document.createElement('p');
  el.append(node);
  el.remove();
  document.body.append(el);
  expect(el.contains(node)).toBe(true);
  el.remove();
});
