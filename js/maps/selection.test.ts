// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { getSelectedMapKey, setSelectedMap } from './selection.ts';

describe('map selection persistence', () => {
  afterEach(() => localStorage.clear());

  it('uses the default for missing or invalid saved values', () => {
    expect(getSelectedMapKey()).toBe('downtown');
    localStorage.setItem('fps.map', 'invalid');
    expect(getSelectedMapKey()).toBe('downtown');
  });

  it('persists and restores a valid selection', () => {
    setSelectedMap('bunker');
    expect(localStorage.getItem('fps.map')).toBe('bunker');
    expect(getSelectedMapKey()).toBe('bunker');
  });
});
