// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';
import './scope.ts';

afterEach(() => {
  document.body.replaceChildren();
});

it('renders scope overlay markup on connection', () => {
  const el = document.createElement('game-scope');
  document.body.append(el);
  expect(el.querySelector('#scopeWindow svg')).not.toBeNull();
  el.remove();
});

it('does not render its markup twice when reconnected', () => {
  const el = document.createElement('game-scope');
  document.body.append(el);
  el.remove();
  document.body.append(el);
  expect(el.querySelectorAll('#scopeOverlay')).toHaveLength(1);
});
