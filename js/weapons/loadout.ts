// A player's pre-match loadout: kit (class) + primary + secondary. Chosen in the menus /
// lobby, persisted via js/storage/store.ts, applied at solo start and on every multiplayer
// spawn, and validated by the multiplayer host. There is no buy menu.
import { KITS, isKitKey, type KitKey } from './kits.ts';
import { FIREARM_CATALOG, FIREARM_KEYS, type FirearmKey } from './catalog.ts';
import type { FirearmLoadout } from './inventory.ts';
import { isWeaponCustomization, type WeaponCustomization } from './customization.ts';
import { isGrenadeKind, type GrenadeKind } from './grenades.ts';

export interface Loadout {
  kit: KitKey; // class (ASSAULT / RECON / ENGINEER / MEDIC)
  primary: FirearmKey; // must be allowed for the kit (see kitPrimaries)
  secondary: FirearmKey; // a pistol
  grenade?: Exclude<GrenadeKind, 'explosive'>; // secondary grenade; absent on older loadouts means flash
  customization?: Partial<Record<'primary' | 'secondary', WeaponCustomization>>;
}

export const DEFAULT_LOADOUT: Readonly<Loadout> = Object.freeze({
  kit: 'assault',
  primary: 'ar',
  secondary: 'pistol',
});

function isFirearmKey(value: unknown): value is FirearmKey {
  return typeof value === 'string' && Object.hasOwn(FIREARM_CATALOG, value);
}

// Every catalog firearm has a WEAPONS definition (definitions.ts derives the ones without
// bespoke files), so everything in the kit's categories is usable in-game.
function primariesFor(kit: KitKey): readonly FirearmKey[] {
  const def = KITS[kit];
  const fallback = def.weapons[1];
  const allowed = FIREARM_KEYS.filter(
    (key) => key !== fallback && def.primaryCategories.includes(FIREARM_CATALOG[key].category),
  );
  // The kit's default primary is listed first.
  return [fallback, ...allowed];
}

const primariesByKit: Record<KitKey, readonly FirearmKey[]> = {
  assault: primariesFor('assault'),
  recon: primariesFor('recon'),
  engineer: primariesFor('engineer'),
  medic: primariesFor('medic'),
};

const pistols: readonly FirearmKey[] = FIREARM_KEYS.filter(
  (key) => FIREARM_CATALOG[key].category === 'Pistols',
);

/** Primaries a kit may equip; the kit's default primary comes first. */
export function kitPrimaries(kit: KitKey): FirearmKey[] {
  return [...primariesByKit[kit]];
}

/** Sidearms any kit may equip (every pistol). */
export function secondaryOptions(): FirearmKey[] {
  return [...pistols];
}

export function isKitPrimary(kit: KitKey, weapon: FirearmKey): boolean {
  return primariesByKit[kit].includes(weapon);
}

export function isSecondaryOption(weapon: FirearmKey): boolean {
  return pistols.includes(weapon);
}

export function isValidLoadout(value: unknown): value is Loadout {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    isKitKey(v.kit) &&
    isFirearmKey(v.primary) &&
    isFirearmKey(v.secondary) &&
    isKitPrimary(v.kit, v.primary) &&
    isSecondaryOption(v.secondary) &&
    (v.grenade === undefined || (isGrenadeKind(v.grenade) && v.grenade !== 'explosive')) &&
    (v.customization === undefined ||
      (typeof v.customization === 'object' &&
        v.customization !== null &&
        Object.entries(v.customization).every(
          ([slot, build]) =>
            (slot === 'primary' || slot === 'secondary') && isWeaponCustomization(build),
        )))
  );
}

/** The kit's stock loadout (its default primary + sidearm). */
export function defaultLoadoutForKit(kit: KitKey): Loadout {
  const [secondary, primary] = KITS[kit].weapons;
  return { kit, primary, secondary };
}

/**
 * Turns any (possibly partial or stale) value into a valid loadout. Valid fields are kept;
 * an unknown kit falls back to DEFAULT_LOADOUT's kit, a primary the kit can't use falls back
 * to the kit's default primary and an invalid secondary to the kit's default sidearm.
 * Use it when the kit changes in the UI: `normalizeLoadout({ ...current, kit })`.
 */
export function normalizeLoadout(value: unknown): Loadout {
  const v = typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
  const kit = isKitKey(v.kit) ? v.kit : DEFAULT_LOADOUT.kit;
  const fallback = defaultLoadoutForKit(kit);
  const result: Loadout = {
    kit,
    primary: isFirearmKey(v.primary) && isKitPrimary(kit, v.primary) ? v.primary : fallback.primary,
    secondary:
      isFirearmKey(v.secondary) && isSecondaryOption(v.secondary)
        ? v.secondary
        : fallback.secondary,
  };
  if (isGrenadeKind(v.grenade) && v.grenade !== 'explosive') result.grenade = v.grenade;
  if (typeof v.customization === 'object' && v.customization !== null) {
    const builds = v.customization as Record<string, unknown>;
    const customization: NonNullable<Loadout['customization']> = {};
    if (result.primary === v.primary && isWeaponCustomization(builds.primary))
      customization.primary = { ...builds.primary };
    if (result.secondary === v.secondary && isWeaponCustomization(builds.secondary))
      customization.secondary = { ...builds.secondary };
    if (Object.keys(customization).length) result.customization = customization;
  }
  return result;
}

/** Switches the kit, keeping the primary when the new kit allows it. */
export function withKit(loadout: Loadout, kit: KitKey): Loadout {
  return normalizeLoadout({ ...loadout, kit });
}

export function sameLoadout(a: Loadout, b: Loadout): boolean {
  return (
    a.kit === b.kit &&
    a.primary === b.primary &&
    a.secondary === b.secondary &&
    (a.grenade ?? 'flash') === (b.grenade ?? 'flash') &&
    (['primary', 'secondary'] as const).every(
      (slot) =>
        JSON.stringify(a.customization?.[slot] ?? null) ===
        JSON.stringify(b.customization?.[slot] ?? null),
    )
  );
}

/** Inventory slots [sidearm, primary] for a loadout. */
export function loadoutWeapons(l: Loadout): FirearmLoadout {
  return [l.secondary, l.primary];
}
