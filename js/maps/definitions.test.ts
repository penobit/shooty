import { describe, expect, it } from 'vitest';
import { DEFAULT_MAP, isMapKey, MAP_KEYS, MAPS } from './definitions.ts';

describe('map definitions', () => {
  it('provides a valid, bordered definition for every map key', () => {
    expect(DEFAULT_MAP).toBe('downtown');
    expect(MAP_KEYS).toHaveLength(5);
    for (const key of MAP_KEYS) {
      const map = MAPS[key];
      expect(map.id).toBe(key);
      expect(map.size).toBeGreaterThan(0);
      expect(map.walls.length).toBeGreaterThanOrEqual(4);
      expect(map.theme.floor).toBeGreaterThanOrEqual(0);
    }
  });

  it('validates keys without accepting inherited object properties', () => {
    expect(isMapKey('foundry')).toBe(true);
    expect(isMapKey('constructor')).toBe(false);
    expect(isMapKey(null)).toBe(false);
    expect(isMapKey(12)).toBe(false);
  });
});
