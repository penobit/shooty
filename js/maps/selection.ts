// The arena chosen in the menus. Persisted so the same map is offered next time.
import { DEFAULT_MAP, isMapKey, type MapKey } from './definitions.ts';

const MAP_KEY = 'fps.map';

export function getSelectedMapKey(): MapKey {
  try {
    const v = localStorage.getItem(MAP_KEY);
    if (isMapKey(v)) return v;
  } catch {
    /* storage unavailable */
  }
  return DEFAULT_MAP;
}

export function setSelectedMap(key: MapKey): void {
  try {
    localStorage.setItem(MAP_KEY, key);
  } catch {
    /* ignore */
  }
}
