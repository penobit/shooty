// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { buildDialogPicker } from './dialog-picker.ts';

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open');
  };
});

afterEach(() => {
  document.body.replaceChildren();
});

it('renders the current option and selects/closes on an option click', () => {
  let selected = 'a';
  const onSelect = vi.fn((key: string) => {
    selected = key;
  });
  const picker = buildDialogPicker({
    label: 'Choose',
    getSelected: () => selected,
    onSelect,
    options: [
      { key: 'a', name: 'Alpha', description: 'First' },
      { key: 'b', name: 'Beta', description: 'Second' },
    ],
  });
  document.body.append(picker);
  expect(picker.querySelector('button')?.textContent).toContain('Alpha');
  picker.querySelector<HTMLButtonElement>('.dialogPickerCurrent')?.click();
  expect(picker.querySelector('dialog')?.open).toBe(true);
  picker.querySelectorAll<HTMLButtonElement>('.choiceOption')[1]?.click();
  expect(onSelect).toHaveBeenCalledWith('b');
  expect(picker.querySelector('dialog')?.open).toBe(false);
  expect(picker.querySelector('button')?.textContent).toContain('Beta');
  expect(picker.querySelectorAll('.choiceOption')[1]?.getAttribute('aria-current')).toBe('true');
  expect(picker.querySelectorAll('.choiceOption')[0]?.getAttribute('aria-current')).toBeNull();
  picker.remove();
});

it('closes through the close button and the dialog backdrop', () => {
  const picker = buildDialogPicker({
    label: 'Choose',
    getSelected: () => 'a',
    onSelect: () => undefined,
    options: [{ key: 'a', name: 'Alpha', description: 'First' }],
  });
  document.body.append(picker);
  const dialog = picker.querySelector('dialog')!;
  picker.querySelector<HTMLButtonElement>('.dialogPickerCurrent')?.click();
  expect(dialog.open).toBe(true);
  dialog.click();
  expect(dialog.open).toBe(false);

  picker.querySelector<HTMLButtonElement>('.dialogPickerCurrent')?.click();
  picker.querySelector<HTMLButtonElement>('.choiceDialogClose')?.click();
  expect(dialog.open).toBe(false);
  picker.remove();
});

it('refreshes the current selection when reopened after an external change', () => {
  let selected = 'a';
  const picker = buildDialogPicker({
    label: 'Choose',
    getSelected: () => selected,
    onSelect: () => undefined,
    options: [
      { key: 'a', name: 'Alpha', description: 'First' },
      { key: 'b', name: 'Beta', description: 'Second' },
    ],
  });
  document.body.append(picker);
  selected = 'b';
  picker.querySelector<HTMLButtonElement>('.dialogPickerCurrent')?.click();
  expect(picker.querySelector('.dialogPickerCurrent')?.textContent).toContain('Beta');
  expect(picker.querySelectorAll('.choiceOption')[1]?.getAttribute('aria-current')).toBe('true');
});

it('renders nothing when the configured options list is empty', () => {
  const picker = buildDialogPicker({
    label: 'Empty',
    getSelected: () => 'a',
    onSelect: () => undefined,
    options: [],
  });
  document.body.append(picker);
  expect(picker.querySelector('.dialogPickerCurrent')?.childElementCount).toBe(0);
  picker.remove();
});

it('ignores connections without a config and re-connections with existing markup', () => {
  const connect = customElements.get('choice-picker');
  expect(connect).toBeDefined();
  const unconfigured = document.createElement('choice-picker');
  document.body.append(unconfigured);
  expect(unconfigured.childElementCount).toBe(0);
  (unconfigured as HTMLElement & { config: unknown }).config = {
    label: 'Late',
    getSelected: () => 'a',
    onSelect: () => undefined,
    options: [{ key: 'a', name: 'Alpha', description: 'First' }],
  };
  unconfigured.remove();
  document.body.append(unconfigured);
  expect(unconfigured.querySelectorAll('.dialogPickerCurrent')).toHaveLength(1);
  unconfigured.remove();
  document.body.append(unconfigured);
  expect(unconfigured.querySelectorAll('.dialogPickerCurrent')).toHaveLength(1);
});
