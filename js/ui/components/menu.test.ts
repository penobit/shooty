// @vitest-environment jsdom
import { expect, it } from 'vitest';
import './menu.ts';

it('registers a game-menu custom element', () => {
  expect(customElements.get('game-menu')).toBeDefined();
  expect(document.createElement('game-menu')).toBeInstanceOf(HTMLElement);
});
