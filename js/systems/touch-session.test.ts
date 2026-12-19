// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { exitGameControl, isTouchDevice, requestGameControl } from './touch-session.ts';

afterEach(() => vi.unstubAllGlobals());

it('uses touch sessions on coarse pointers without requesting pointer lock', () => {
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({ matches: true })),
  );
  const details: boolean[] = [];
  const listener = (event: Event): void => {
    details.push((event as CustomEvent<boolean>).detail);
  };
  window.addEventListener('touch-control', listener);
  expect(isTouchDevice()).toBe(true);
  void requestGameControl();
  exitGameControl();
  expect(details).toEqual([true, false]);
  window.removeEventListener('touch-control', listener);
});

it('keeps pointer lock for desktop', () => {
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({ matches: false })),
  );
  const request = vi.fn();
  const exit = vi.fn();
  Object.defineProperty(document.body, 'requestPointerLock', {
    configurable: true,
    value: request,
  });
  Object.defineProperty(document, 'exitPointerLock', { configurable: true, value: exit });
  void requestGameControl();
  exitGameControl();
  expect(request).toHaveBeenCalledOnce();
  expect(exit).toHaveBeenCalledOnce();
});
