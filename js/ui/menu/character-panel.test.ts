// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';
import { getProfile, resetStoreForTests } from '../../storage/store.ts';
import { buildCharacterPanel } from './character-panel.ts';

afterEach(async () => {
  document.body.replaceChildren();
  await resetStoreForTests();
});

it('selects and highlights an operator', () => {
  const panel = buildCharacterPanel();
  document.body.append(panel);
  expect(panel.getAttribute('aria-label')).toBe('Choose operator');
  const button = panel.querySelector<HTMLButtonElement>('[data-skin="spider-man"]');
  button?.click();
  expect(getProfile().skin).toBe('spider-man');
  expect(button?.getAttribute('aria-pressed')).toBe('true');
  expect(panel.querySelectorAll('button')).toHaveLength(9);
  for (const key of [
    'soldier',
    'hello-kitty',
    'hello-kitty-bangs',
    'spider-man',
    'batman',
    'rick',
    'morty',
    'link',
    'pouria-vali',
  ]) {
    const tile = panel.querySelector<HTMLButtonElement>(`[data-skin="${key}"]`);
    expect(tile?.querySelector('img')?.getAttribute('src')).toBe(
      `/assets/menu/characters/${key}.svg`,
    );
    expect(tile?.querySelector('img')?.getAttribute('alt')).toBe('');
    expect(tile?.textContent?.trim()).toBeTruthy();
  }
});

it.each(['hello-kitty-bangs', 'rick', 'morty', 'link', 'pouria-vali'] as const)(
  'selects %s as the operator',
  (skin) => {
    const panel = buildCharacterPanel();
    document.body.append(panel);
    const button = panel.querySelector<HTMLButtonElement>(`[data-skin="${skin}"]`);
    button?.click();
    expect(getProfile().skin).toBe(skin);
    expect(button?.getAttribute('aria-pressed')).toBe('true');
  },
);

it('scrolls overflowing tiles horizontally with the mouse wheel without hijacking other gestures', () => {
  const panel = buildCharacterPanel();
  document.body.append(panel);
  Object.defineProperties(panel, {
    clientWidth: { configurable: true, value: 200 },
    scrollWidth: { configurable: true, value: 600 },
  });
  const wheel = new WheelEvent('wheel', { deltaY: 75, bubbles: true, cancelable: true });
  panel.dispatchEvent(wheel);
  expect(panel.scrollLeft).toBe(75);
  expect(wheel.defaultPrevented).toBe(true);

  const horizontal = new WheelEvent('wheel', { deltaX: 20, cancelable: true });
  panel.dispatchEvent(horizontal);
  expect(horizontal.defaultPrevented).toBe(false);
  const zoom = new WheelEvent('wheel', { deltaY: 20, ctrlKey: true, cancelable: true });
  panel.dispatchEvent(zoom);
  expect(zoom.defaultPrevented).toBe(false);
  panel.scrollLeft = 400;
  const atEnd = new WheelEvent('wheel', { deltaY: 20, cancelable: true });
  panel.dispatchEvent(atEnd);
  expect(atEnd.defaultPrevented).toBe(false);
  panel.remove();
  panel.scrollLeft = 0;
  panel.dispatchEvent(new WheelEvent('wheel', { deltaY: 20, cancelable: true }));
  expect(panel.scrollLeft).toBe(0);
});

it('moves keyboard focus between portrait tiles', () => {
  const panel = buildCharacterPanel();
  document.body.append(panel);
  const buttons = panel.querySelectorAll<HTMLButtonElement>('button');
  buttons[0]?.focus();
  buttons[0]?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
  expect(document.activeElement).toBe(buttons[1]);
});
