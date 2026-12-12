import type { FirearmCategory, FirearmKey } from './catalog.ts';

// Kits (classes) are picked in the pre-match loadout. Each kit allows a set of primary
// categories (see loadout.ts); every kit carries a pistol sidearm and a knife.
export type KitKey = 'assault' | 'recon' | 'engineer' | 'medic';

export interface KitDefinition {
  name: string;
  desc: string;
  /** Default [sidearm, primary] for the kit. */
  weapons: [FirearmKey, FirearmKey];
  /** Main primary category (the kit's default primary belongs to it). */
  primaryCategory: FirearmCategory;
  /** Every primary category the kit may equip. */
  primaryCategories: readonly FirearmCategory[];
}

export const KITS: Record<KitKey, KitDefinition> = {
  assault: {
    name: 'ASSAULT',
    desc: 'Pistol + Assault Rifle',
    weapons: ['pistol', 'ar'],
    primaryCategory: 'Rifles',
    primaryCategories: ['Rifles'],
  },
  recon: {
    name: 'RECON',
    desc: 'Pistol + Sniper Rifle',
    weapons: ['pistol', 'sniper'],
    primaryCategory: 'Sniper rifles',
    primaryCategories: ['Sniper rifles'],
  },
  engineer: {
    name: 'ENGINEER',
    desc: 'Pistol + SMG / Shotgun',
    weapons: ['pistol', 'mp5'],
    primaryCategory: 'SMGs',
    primaryCategories: ['SMGs', 'Shotguns'],
  },
  medic: {
    name: 'MEDIC',
    desc: 'Pistol + LMG',
    weapons: ['pistol', 'm249'],
    primaryCategory: 'Machine guns',
    primaryCategories: ['Machine guns'],
  },
};

export const KIT_KEYS = Object.keys(KITS) as KitKey[];

export function isKitKey(value: unknown): value is KitKey {
  return typeof value === 'string' && Object.hasOwn(KITS, value);
}
