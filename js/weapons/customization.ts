import type { WeaponDefinition } from './types.ts';
import { SKIN_KEYS } from '../skins/definitions.ts';

/** Stable identifiers shared by saved loadouts and the multiplayer protocol. */
export const CUSTOMIZATION_OPTIONS = {
  camo: ['default', 'desert', 'woodland', 'urban', ...SKIN_KEYS],
  barrel: ['default', 'long', 'short'],
  scope: ['default', 'reflex', 'magnified'],
  stock: ['default', 'heavy', 'light', 'none'],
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

export function customizationWeight(build: WeaponCustomization): number {
  return (
    (build.stock === 'heavy'
      ? 1.12
      : build.stock === 'light'
        ? 0.9
        : build.stock === 'none'
          ? 0.75
          : 1) * (build.magazine === 'extended' ? 1.12 : 1)
  );
}

export function customizationMagazine(size: number, build: WeaponCustomization): number {
  return build.magazine === 'extended'
    ? Math.ceil(size * 1.5)
    : build.magazine === 'fast'
      ? Math.max(1, Math.floor(size * 0.8))
      : size;
}

export function effectiveWeapon(
  base: WeaponDefinition,
  build?: WeaponCustomization,
): WeaponDefinition {
  if (!build) return base;
  const damage = build.barrel === 'long' ? 1.1 : build.barrel === 'short' ? 0.9 : 1;
  const recoil =
    (build.barrel === 'long' ? 1.15 : build.barrel === 'short' ? 0.9 : 1) *
    (build.stock === 'heavy'
      ? 0.8
      : build.stock === 'light'
        ? 1.15
        : build.stock === 'none'
          ? 1.35
          : 1) *
    (build.grip === 'vertical' ? 0.85 : build.grip === 'angled' ? 1.05 : 1);
  const speed =
    (build.barrel === 'long' ? 0.85 : build.barrel === 'short' ? 1.12 : 1) *
    (build.stock === 'heavy'
      ? 0.88
      : build.stock === 'light'
        ? 1.12
        : build.stock === 'none'
          ? 1.2
          : 1) *
    (build.scope === 'magnified' ? 0.85 : build.scope === 'reflex' ? 1.1 : 1);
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
    adsFov: build.scope === 'magnified' ? base.adsFov * 0.8 : base.adsFov,
    scopeFov:
      base.scopeFov === undefined
        ? undefined
        : base.scopeFov * (build.scope === 'magnified' ? 0.8 : 1),
    adsSpreadMul: base.adsSpreadMul * (build.scope === 'reflex' ? 1.1 : 1),
    magSize: customizationMagazine(base.magSize, build),
    reloadTime:
      base.reloadTime * (build.magazine === 'extended' ? 1.2 : build.magazine === 'fast' ? 0.8 : 1),
    weight: base.weight * customizationWeight(build),
  };
}
