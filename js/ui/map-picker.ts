import { MAPS, MAP_KEYS } from '../maps/definitions.ts';
import { getSelectedMapKey, setSelectedMap } from '../maps/selection.ts';
import { applyMap } from '../world/map.ts';
import { buildDialogPicker } from './dialog-picker.ts';

export function buildMapPicker(): HTMLElement {
  const options = MAP_KEYS.map((key) => ({
    key,
    name: MAPS[key].name,
    description: MAPS[key].desc,
  }));
  return buildDialogPicker({
    label: 'CHOOSE YOUR MAP',
    options,
    getSelected: getSelectedMapKey,
    onSelect: (key) => {
      setSelectedMap(key);
      applyMap(key);
    },
  });
}
