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
  const node = document.createElement('p');
  el.append(node);
  el.remove();
  document.body.append(el);
  expect(el.contains(node)).toBe(true);
  el.remove();
});
