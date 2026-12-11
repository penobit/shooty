import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PLANT_TIME_MS, REVIVE_TIME_MS } from '../net/protocol.ts';
import {
  beginHoldAction,
  clearHoldAction,
  endHoldAction,
  getActiveHoldAction,
  getHoldActionCandidate,
  getHoldActionProgress,
  registerHoldActionProvider,
  resetHoldActions,
  setHoldActionProgress,
  setHoldActionSender,
  updateHoldAction,
  type HoldActionCandidate,
} from './hold-action.ts';

const start = vi.fn();
const cancel = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  resetHoldActions();
  setHoldActionSender({ start, cancel });
});

describe('hold actions', () => {
  it('asks providers by priority and starts the first offer', () => {
    const plant: HoldActionCandidate = { kind: 'plant', label: 'PLANT THE BOMB' };
    const revive: HoldActionCandidate = { kind: 'revive', target: 'a', label: 'REVIVE A' };
    registerHoldActionProvider(() => plant);
    const off = registerHoldActionProvider(() => revive, 0);
    expect(getHoldActionCandidate()).toBe(revive);
    off();
    expect(getHoldActionCandidate()).toBe(plant);
    expect(beginHoldAction(1000)).toBe(true);
    expect(start).toHaveBeenCalledWith('plant');
    expect(getActiveHoldAction()?.endsAt).toBe(1000 + PLANT_TIME_MS);
  });

  it('does nothing without a sender or an offer', () => {
    expect(beginHoldAction()).toBe(false);
    registerHoldActionProvider(() => ({ kind: 'revive', target: 'a', label: 'REVIVE A' }));
    setHoldActionSender(null);
    expect(getHoldActionCandidate()).toBeNull();
    expect(beginHoldAction()).toBe(false);
    expect(start).not.toHaveBeenCalled();
  });

  it('cancels on release, but not when the host already ended it', () => {
    registerHoldActionProvider(() => ({ kind: 'revive', target: 'a', label: 'REVIVE A' }));
    beginHoldAction();
    expect(start).toHaveBeenCalledWith('revive', 'a');
    endHoldAction();
    endHoldAction();
    expect(cancel).toHaveBeenCalledTimes(1);
    beginHoldAction();
    clearHoldAction();
    endHoldAction();
    expect(cancel).toHaveBeenCalledTimes(1);
  });

  it('tracks host-corrected progress', () => {
    registerHoldActionProvider(() => ({ kind: 'revive', target: 'a', label: 'REVIVE A' }));
    beginHoldAction(0);
    expect(getHoldActionProgress(REVIVE_TIME_MS / 2)).toBeCloseTo(0.5);
    setHoldActionProgress(1000, REVIVE_TIME_MS / 2);
    expect(getHoldActionProgress(REVIVE_TIME_MS / 2)).toBeCloseTo(1 - 1000 / REVIVE_TIME_MS);
    clearHoldAction();
    expect(getHoldActionProgress()).toBeNull();
  });

  it('cancels once no provider offers the running action', () => {
    let offer: HoldActionCandidate | null = { kind: 'revive', target: 'a', label: 'REVIVE A' };
    registerHoldActionProvider(() => offer);
    registerHoldActionProvider(() => ({ kind: 'plant', label: 'PLANT' }));
    beginHoldAction();
    updateHoldAction();
    expect(cancel).not.toHaveBeenCalled();
    offer = null;
    updateHoldAction();
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(getActiveHoldAction()).toBeNull();
  });
});
