import type { FirearmKey } from './types';

// Kit-specific firearms on keys 2 and 3. Every kit also has a knife on key 1.
export type KitKey = 'assault' | 'recon' | 'engineer';

export interface KitDefinition {
  name: string;
  desc: string;
  weapons: [FirearmKey, FirearmKey];
}

export const KITS: Record<KitKey, KitDefinition> = {
  assault: { name: 'ASSAULT', desc: 'Pistol + Assault Rifle', weapons: ['pistol', 'ar'] },
  recon: { name: 'RECON', desc: 'Pistol + Sniper Rifle', weapons: ['pistol', 'sniper'] },
  engineer: { name: 'ENGINEER', desc: 'Pistol + MP5', weapons: ['pistol', 'mp5'] },
};

export const KIT_KEYS = Object.keys(KITS) as KitKey[];
