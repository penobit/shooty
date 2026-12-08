import { FIREARM_CATALOG, type FirearmKey, type FirearmCategory } from './catalog.ts';

// Kit-specific firearms on keys 2 and 3. Every kit also has a knife on key 1.
export type KitKey = 'assault' | 'recon' | 'engineer' | 'medic';

export interface KitDefinition {
  name: string;
  desc: string;
  weapons: [FirearmKey, FirearmKey];
  primaryCategory: FirearmCategory;
}

export const KITS: Record<KitKey, KitDefinition> = {
  assault: {
    name: 'ASSAULT',
    desc: 'Pistol + Assault Rifle',
    weapons: ['pistol', 'ar'],
    primaryCategory: 'Rifles',
  },
  recon: {
    name: 'RECON',
    desc: 'Pistol + Sniper Rifle',
    weapons: ['pistol', 'sniper'],
    primaryCategory: 'Sniper rifles',
  },
  engineer: {
    name: 'ENGINEER',
    desc: 'Pistol + SMG',
    weapons: ['pistol', 'mp5'],
    primaryCategory: 'SMGs',
  },
  medic: {
    name: 'MEDIC',
    desc: 'Pistol + LMG',
    weapons: ['pistol', 'm249'],
    primaryCategory: 'Machine guns',
  },
};

export function canKitBuyWeapon(kit: KitKey, weapon: FirearmKey): boolean {
  const category = FIREARM_CATALOG[weapon].category;
  return category === 'Pistols' || category === KITS[kit].primaryCategory;
}

export const KIT_KEYS = Object.keys(KITS) as KitKey[];
