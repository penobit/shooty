// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';
import { hideArmorBar, setArmorBar } from './armor-bar.ts';

afterEach(() => {
  document.body.replaceChildren();
});

it('clamps progress and toggles visibility on the custom element', () => {
  const bar = document.createElement('armor-progress');
  document.body.append(bar);
  setArmorBar(1.5);
  expect(bar.classList.contains('show')).toBe(true);
  expect(bar.querySelector<HTMLElement>('.armorBarFill')?.style.width).toBe('100%');
  setArmorBar(-1);
  expect(bar.querySelector<HTMLElement>('.armorBarFill')?.style.width).toBe('0%');
  hideArmorBar();
  expect(bar.classList.contains('show')).toBe(false);
  bar.remove();
});

it('keeps a single copy of its markup when reconnected', () => {
  const bar = document.createElement('armor-progress');
  document.body.append(bar);
  bar.remove();
  document.body.append(bar);
  expect(bar.querySelectorAll('.armorBarLabel')).toHaveLength(1);
  expect(bar.querySelectorAll('.armorBarTrack')).toHaveLength(1);
});

it('tolerates a missing fill element when setting progress', () => {
  const bar = document.createElement('armor-progress');
  document.body.append(bar);
  bar.querySelector('.armorBarFill')?.remove();
  expect(() => setArmorBar(0.5)).not.toThrow();
  expect(bar.classList.contains('show')).toBe(true);
});

it('throws when the progress element is not connected', () => {
  expect(() => setArmorBar(0.5)).toThrow('Armor progress component is missing');
  expect(() => hideArmorBar()).toThrow('Armor progress component is missing');
});
