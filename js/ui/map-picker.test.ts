// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { MAP_KEYS, MAPS } from '../maps/definitions.ts';
import { getSelectedMapKey } from '../maps/selection.ts';
import { buildMapPicker } from './map-picker.ts';

vi.mock('../world/map.ts', () => ({ applyMap: vi.fn() }));

afterEach(() => {
  document.body.replaceChildren();
  localStorage.clear();
});

it('offers every map and applies the map the player selects', async () => {
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open');
  };
  const { applyMap } = await import('../world/map.ts');
  const picker = buildMapPicker();
  document.body.append(picker);
  const options = picker.querySelectorAll<HTMLButtonElement>('.choiceOption');
  expect(options).toHaveLength(MAP_KEYS.length);
  const selected = MAP_KEYS[1]!;
  expect(options[1]?.textContent).toContain(MAPS[selected].name);
  options[1]?.click();
  expect(getSelectedMapKey()).toBe(selected);
  expect(applyMap).toHaveBeenCalledWith(selected);
  expect(picker.querySelector('.dialogPickerCurrent')?.textContent).toContain(MAPS[selected].name);
});
