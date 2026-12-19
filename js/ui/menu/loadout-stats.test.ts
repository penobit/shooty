import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_CUSTOMIZATION } from '../../weapons/customization.ts';
import { statValueLabel, weaponStats } from './loadout-stats.ts';

vi.mock('../../audio/sounds.ts', () => ({ sounds: {} }));
vi.mock('../../audio/audio.ts', () => ({ playNoise: () => undefined }));

describe('customized loadout stats', () => {
  it('shows magazine capacity and mobility trade-offs', () => {
    const base = { ...DEFAULT_CUSTOMIZATION };
    const extended = { ...base, magazine: 'extended' } as const;
    const fast = { ...base, magazine: 'fast' } as const;
    expect(Number(statValueLabel('ar', 'magazine', extended))).toBeGreaterThan(
      Number(statValueLabel('ar', 'magazine', base)),
    );
    expect(weaponStats('ar', extended).mobility).toBeLessThan(weaponStats('ar', base).mobility);
    expect(Number(statValueLabel('ar', 'magazine', fast))).toBeLessThan(
      Number(statValueLabel('ar', 'magazine', base)),
    );
  });

  it('shows no stock as more mobile but less controllable than a light stock', () => {
    const light = { ...DEFAULT_CUSTOMIZATION, stock: 'light' } as const;
    const none = { ...DEFAULT_CUSTOMIZATION, stock: 'none' } as const;
    expect(Number.parseFloat(statValueLabel('ar', 'mobility', none))).toBeGreaterThan(
      Number.parseFloat(statValueLabel('ar', 'mobility', light)),
    );
    expect(Number.parseFloat(statValueLabel('ar', 'control', none))).toBeLessThan(
      Number.parseFloat(statValueLabel('ar', 'control', light)),
    );
  });
});
