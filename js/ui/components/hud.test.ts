// @vitest-environment jsdom
import { expect, it } from 'vitest';
import './hud.ts';

it('creates the HUD markup when connected and preserves existing content', () => {
  const el = document.createElement('game-hud');
  document.body.append(el);
  expect(el.querySelector('#crosshair')).not.toBeNull();
  expect(el.querySelector('#hp')?.textContent).toBe('100');
  const node = document.createElement('p');
  el.append(node);
  el.remove();
  document.body.append(el);
  expect(el.contains(node)).toBe(true);
  el.remove();
});
