import { describe, expect, it } from 'vitest';
import { CAMOS, CAMO_KEYS } from './camos.ts';
import { DEFAULT_CUSTOMIZATION, isWeaponCustomization } from './customization.ts';
import { migrateLegacyCamos } from '../storage/legacy-camos.ts';

describe('weapon camos', () => {
  it('defines unique names and keeps the duplicate camo unavailable', () => {
    expect(new Set(CAMO_KEYS.map((key) => CAMOS[key].name)).size).toBe(CAMO_KEYS.length);
    expect(CAMOS.bubblegum.name).toBe('Bubblegum');
    expect(CAMO_KEYS).not.toContain('hello-kitty-bangs');
  });

  it('continues to accept the legacy camo in saved builds', () => {
    const migrated = migrateLegacyCamos({
      customization: { primary: { ...DEFAULT_CUSTOMIZATION, camo: 'hello-kitty-bangs' } },
    });
    expect(migrated).toEqual({
      customization: { primary: { ...DEFAULT_CUSTOMIZATION, camo: 'bubblegum' } },
    });
    expect(isWeaponCustomization({ ...DEFAULT_CUSTOMIZATION, camo: 'hello-kitty-bangs' })).toBe(
      false,
    );
  });
});
