import { describe, expect, it } from 'vitest';
import { FIREARM_CATALOG, FIREARM_KEYS } from './catalog.ts';
import { canKitBuyWeapon, KIT_KEYS, KITS } from './kits.ts';

describe('kit weapon restrictions', () => {
  it('allows every kit its pistol and its own primary category', () => {
    for (const kit of KIT_KEYS) {
      expect(canKitBuyWeapon(kit, 'pistol')).toBe(true);
      for (const weapon of FIREARM_KEYS) {
        const category = FIREARM_CATALOG[weapon].category;
        expect(canKitBuyWeapon(kit, weapon)).toBe(
          category === 'Pistols' || category === KITS[kit].primaryCategory,
        );
      }
    }
  });

  it('defines two category-consistent starting weapons per kit', () => {
    for (const kit of KIT_KEYS) {
      const [sidearm, primary] = KITS[kit].weapons;
      expect(FIREARM_CATALOG[sidearm].category).toBe('Pistols');
      expect(FIREARM_CATALOG[primary].category).toBe(KITS[kit].primaryCategory);
    }
  });
});
