// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  isLoadoutWindowOpen,
  startLoadoutWindow,
  stopLoadoutWindow,
  tickLoadoutWindow,
} from './loadout-window.ts';

afterEach(() => {
  stopLoadoutWindow(false);
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('respawn loadout window', () => {
  it('shows a noninteractive countdown and expires after fifteen seconds', () => {
    vi.useFakeTimers();
    document.body.innerHTML = '<div id="hud"></div>';
    startLoadoutWindow(15000);
    expect(isLoadoutWindowOpen()).toBe(true);
    expect(document.querySelector('.loadoutHint')?.textContent).toContain('15s');
    vi.advanceTimersByTime(1000);
    tickLoadoutWindow();
    expect(document.querySelector('.loadoutHint')?.textContent).toContain('14s');
    vi.advanceTimersByTime(14000);
    expect(isLoadoutWindowOpen()).toBe(false);
    expect(document.querySelector('.loadoutHint')).toBeNull();
  });

  it('clears the window when cancelled', () => {
    startLoadoutWindow(15000);
    stopLoadoutWindow(false);
    expect(isLoadoutWindowOpen()).toBe(false);
  });
});
