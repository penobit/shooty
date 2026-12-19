import type { WeaponDefinition } from './types.ts';
import { SKIN_KEYS } from '../skins/definitions.ts';

/** Stable identifiers shared by saved loadouts and the multiplayer protocol. */
export const CUSTOMIZATION_OPTIONS = {
  camo: ['default', 'desert', 'woodland', 'urban', ...SKIN_KEYS],
  barrel: ['default', 'long', 'short'],
  scope: ['default', 'reflex', 'magnified'],
  stock: ['default', 'heavy', 'light'],
  grip: ['default', 'vertical', 'angled'],
  magazine: ['default', 'extended', 'fast'],
} as const;

export type CustomizationSlot = keyof typeof CUSTOMIZATION_OPTIONS;
export type WeaponCustomization = {
  [K in CustomizationSlot]: (typeof CUSTOMIZATION_OPTIONS)[K][number];
};

export const DEFAULT_CUSTOMIZATION: Readonly<WeaponCustomization> = Object.freeze({
  camo: 'default',
  barrel: 'default',
  scope: 'default',
  stock: 'default',
  grip: 'default',
  magazine: 'default',
});

export function isWeaponCustomization(value: unknown): value is WeaponCustomization {
  if (!value || typeof value !== 'object') return false;
  const record = value as Record<string, unknown>;
  return (Object.keys(CUSTOMIZATION_OPTIONS) as CustomizationSlot[]).every((slot) =>
    (CUSTOMIZATION_OPTIONS[slot] as readonly unknown[]).includes(record[slot]),
  );
}

export function effectiveWeapon(
  base: WeaponDefinition,
  build?: WeaponCustomization,
): WeaponDefinition {
  if (!build) return base;
  const damage = build.barrel === 'long' ? 1.1 : build.barrel === 'short' ? 0.9 : 1;
  const recoil =
    (build.stock === 'heavy' ? 0.8 : build.stock === 'light' ? 1.15 : 1) *
    (build.grip === 'vertical' ? 0.85 : build.grip === 'angled' ? 1.05 : 1);
  const speed =
    (build.barrel === 'long' ? 0.85 : build.barrel === 'short' ? 1.12 : 1) *
    (build.stock === 'heavy' ? 0.88 : build.stock === 'light' ? 1.12 : 1) *
    (build.scope === 'magnified' ? 0.85 : build.scope === 'reflex' ? 0.97 : 1);
  const spread = build.grip === 'angled' ? 0.8 : build.grip === 'vertical' ? 1.05 : 1;
  return {
    ...base,
    damage: base.damage * damage,
    zoneDamage:
      base.zoneDamage &&
      (Object.fromEntries(
        Object.entries(base.zoneDamage).map(([k, v]) => [k, v * damage]),
      ) as WeaponDefinition['zoneDamage']),
    recoilKick: base.recoilKick * recoil,
    recoilPattern: {
      ...base.recoilPattern,
      pitch: base.recoilPattern.pitch * recoil,
      sway: base.recoilPattern.sway * recoil,
    },
    hipSpread: base.hipSpread * spread,
    adsSpeed: base.adsSpeed * speed,
    adsFov: build.scope === 'magnified' ? Math.min(base.adsFov, 30) : base.adsFov,
    magSize: build.magazine === 'extended' ? Math.ceil(base.magSize * 1.5) : base.magSize,
    reloadTime:
      base.reloadTime * (build.magazine === 'extended' ? 1.2 : build.magazine === 'fast' ? 0.8 : 1),
    weight: base.weight * (build.stock === 'heavy' ? 1.12 : build.stock === 'light' ? 0.9 : 1),
  };
}
