// The arena chosen in the menus. Persisted (prefs.map in the player store) so the same
// map is offered next time.
import { getPrefs, updatePrefs } from '../storage/store.ts';
import { isMapKey, type MapKey } from './definitions.ts';

export function getSelectedMapKey(): MapKey {
  return getPrefs().map;
}

export function setSelectedMap(key: MapKey): void {
  if (!isMapKey(key) || getPrefs().map === key) return;
  updatePrefs({ map: key });
}
