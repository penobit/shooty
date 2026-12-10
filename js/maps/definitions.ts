import type { MapKey, MapDefinition } from './types.ts';
import { DOWNTOWN } from './downtown.ts';
import { FOUNDRY } from './foundry.ts';
import { COURTYARD } from './courtyard.ts';
import { BUNKER } from './bunker.ts';
import { JUNGLE } from './jungle.ts';
import { SIROCCO } from './sirocco.ts';
export * from './types.ts';

export const MAPS: Record<MapKey, MapDefinition> = {
  downtown: DOWNTOWN,
  foundry: FOUNDRY,
  courtyard: COURTYARD,
  bunker: BUNKER,
  jungle: JUNGLE,
  sirocco: SIROCCO,
};
export const MAP_KEYS = Object.keys(MAPS) as MapKey[];
export const DEFAULT_MAP: MapKey = 'downtown';
export function isMapKey(v: unknown): v is MapKey {
  return typeof v === 'string' && Object.prototype.hasOwnProperty.call(MAPS, v);
}
