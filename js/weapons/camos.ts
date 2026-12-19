/** Weapon finishes are independent of the character roster. IDs are saved and sent over the network. */
export const CAMO_KEYS = [
  'default',
  'desert',
  'woodland',
  'urban',
  'field-moss',
  'bubblegum',
  'crimson',
  'shadow-slate',
  'glacier',
  'sunburst',
  'emerald',
  'amethyst',
] as const;

export type CamoKey = (typeof CAMO_KEYS)[number];

interface CamoDefinition {
  name: string;
  color: number;
  finish: 'original' | 'tactical' | 'solid';
}

export const CAMOS: Record<CamoKey, CamoDefinition> = {
  default: { name: 'Standard', color: 0x323a3e, finish: 'original' },
  desert: { name: 'Desert', color: 0xb69b67, finish: 'tactical' },
  woodland: { name: 'Woodland', color: 0x58683f, finish: 'tactical' },
  urban: { name: 'Urban', color: 0x737e83, finish: 'tactical' },
  'field-moss': { name: 'Field Moss', color: 0x798c62, finish: 'solid' },
  bubblegum: { name: 'Bubblegum', color: 0xf3a9c8, finish: 'solid' },
  crimson: { name: 'Crimson', color: 0xd63038, finish: 'solid' },
  'shadow-slate': { name: 'Shadow Slate', color: 0x535862, finish: 'solid' },
  glacier: { name: 'Glacier', color: 0x90d5db, finish: 'solid' },
  sunburst: { name: 'Sunburst', color: 0xf3d34f, finish: 'solid' },
  emerald: { name: 'Emerald', color: 0x62a64a, finish: 'solid' },
  amethyst: { name: 'Amethyst', color: 0x9b91bd, finish: 'solid' },
};

export function isCamoKey(value: unknown): value is CamoKey {
  return typeof value === 'string' && CAMO_KEYS.some((key) => key === value);
}
