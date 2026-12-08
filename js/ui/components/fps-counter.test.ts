// @vitest-environment jsdom
import { expect, it } from 'vitest';
import './fps-counter.ts';

it('registers the fps element and supplies its default id', () => {
  const el = document.createElement('game-fps-counter');
  document.body.append(el);
  expect(el.id).toBe('fpsCounter');
  el.remove();
});

it('keeps an id that was set before the element connected', () => {
  const el = document.createElement('game-fps-counter');
  el.id = 'customFps';
  document.body.append(el);
  expect(el.id).toBe('customFps');
  el.remove();
});
