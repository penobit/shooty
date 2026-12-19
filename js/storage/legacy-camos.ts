import type { CamoKey } from '../weapons/camos.ts';

const LEGACY_CAMO_IDS: Record<string, CamoKey> = {
  soldier: 'field-moss',
  'hello-kitty': 'bubblegum',
  'hello-kitty-bangs': 'bubblegum',
  'spider-man': 'crimson',
  batman: 'shadow-slate',
  rick: 'glacier',
  morty: 'sunburst',
  link: 'emerald',
  'pouria-vali': 'amethyst',
};

/** Convert old stored camo identifiers before validating the loadout. */
export function migrateLegacyCamos(value: unknown): unknown {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
  const loadout = value as Record<string, unknown>;
  const builds = loadout.customization;
  if (!builds || typeof builds !== 'object' || Array.isArray(builds)) return value;
  const customization = Object.fromEntries(
    Object.entries(builds).map(([slot, build]) => {
      if (!build || typeof build !== 'object' || Array.isArray(build)) return [slot, build];
      const record = build as Record<string, unknown>;
      const camo = record.camo;
      const migrated = typeof camo === 'string' ? LEGACY_CAMO_IDS[camo] : undefined;
      return [slot, migrated ? { ...record, camo: migrated } : build];
    }),
  );
  return { ...loadout, customization };
}
