import { describe, expect, it } from 'vitest';
import { FIREARM_CATALOG } from './catalog.ts';
import { isKitKey, KIT_KEYS, KITS } from './kits.ts';

describe('kits', () => {
  it('defines two category-consistent starting weapons per kit', () => {
    for (const kit of KIT_KEYS) {
      const [sidearm, primary] = KITS[kit].weapons;
      expect(FIREARM_CATALOG[sidearm].category).toBe('Pistols');
      expect(FIREARM_CATALOG[primary].category).toBe(KITS[kit].primaryCategory);
      expect(KITS[kit].primaryCategories).toContain(KITS[kit].primaryCategory);
    }
  });

  it('recognises kit keys', () => {
    expect(isKitKey('medic')).toBe(true);
    expect(isKitKey('toString')).toBe(false);
    expect(isKitKey(3)).toBe(false);
  });
});
