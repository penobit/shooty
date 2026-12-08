import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  canToggleViewMode,
  getMatchCameraMode,
  getViewMode,
  isThirdPerson,
  onViewModeChange,
  resetViewModeForSolo,
  setMatchCameraMode,
  toggleViewMode,
} from './view-mode.ts';

describe('view mode', () => {
  beforeEach(() => {
    resetViewModeForSolo();
  });

  it('starts a free solo run in first person and toggles with Z', () => {
    expect(getMatchCameraMode()).toBe('free');
    expect(getViewMode()).toBe('fpp');
    expect(isThirdPerson()).toBe(false);
    expect(canToggleViewMode()).toBe(true);

    expect(toggleViewMode()).toBe(true);
    expect(getViewMode()).toBe('tpp');
    expect(isThirdPerson()).toBe(true);

    expect(toggleViewMode()).toBe(true);
    expect(getViewMode()).toBe('fpp');
  });

  it('forces the view mode chosen by the room creator', () => {
    setMatchCameraMode('tpp');
    expect(getViewMode()).toBe('tpp');
    expect(canToggleViewMode()).toBe(false);
    expect(toggleViewMode()).toBe(false);
    expect(getViewMode()).toBe('tpp');

    setMatchCameraMode('fpp');
    expect(getViewMode()).toBe('fpp');
    expect(toggleViewMode()).toBe(false);
    expect(getViewMode()).toBe('fpp');
  });

  it('allows switching again when the room camera is free', () => {
    setMatchCameraMode('tpp');
    setMatchCameraMode('free');
    expect(canToggleViewMode()).toBe(true);
    expect(toggleViewMode()).toBe(true);
    expect(getViewMode()).toBe('fpp');
  });

  it('notifies subscribers when the view changes', () => {
    const listener = vi.fn();
    const unsubscribe = onViewModeChange(listener);
    toggleViewMode();
    expect(listener).toHaveBeenCalledWith('tpp');
    setMatchCameraMode('fpp');
    expect(listener).toHaveBeenLastCalledWith('fpp');
    unsubscribe();
    toggleViewMode();
    expect(listener).toHaveBeenCalledTimes(2);
  });
});
