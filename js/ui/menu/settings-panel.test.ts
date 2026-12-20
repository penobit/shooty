// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

type PanelModule = typeof import('./settings-panel.ts');
type QualityModule = typeof import('../../settings/quality.ts');
type StoreModule = typeof import('../../storage/store.ts');

let panelMod: PanelModule;
let quality: QualityModule;
let store: StoreModule;

// Imported once: <settings-panel> is registered in the (shared) custom element registry.
beforeAll(async () => {
  panelMod = await import('./settings-panel.ts');
  quality = await import('../../settings/quality.ts');
  store = await import('../../storage/store.ts');
  await store.initStore();
});

beforeEach(() => {
  localStorage.clear();
  store.setSetting('fps.quality', 'medium');
  store.setSetting('fps.showFps', false);
  store.setSetting('fps.executionType', 'neck-snap');
});

afterEach(() => {
  panelMod.closeSettingsDialog();
  document.body.replaceChildren();
});

function mount(category?: Parameters<PanelModule['buildSettingsPanel']>[0]): HTMLElement {
  const panel = panelMod.buildSettingsPanel(category);
  document.body.append(panel);
  return panel;
}

function activeValue(panel: HTMLElement, setting: string): string | undefined {
  return panel.querySelector<HTMLElement>(`[data-setting="${setting}"] .setOpt.active`)?.dataset
    .value;
}

describe('settings panel', () => {
  it('renders the three categories with graphics selected', () => {
    const panel = mount();
    expect(panel.tagName).toBe('SETTINGS-PANEL');
    const cats = [...panel.querySelectorAll<HTMLButtonElement>('.setCat')];
    expect(cats.map((c) => c.textContent)).toEqual(['GRAPHICS', 'CONTROLS', 'INTERFACE']);
    expect(cats[0]?.getAttribute('aria-selected')).toBe('true');
    expect(panel.querySelector('.setHead')?.textContent).toBe('GRAPHICS');
    expect(activeValue(panel, 'quality')).toBe('medium');
    expect(panel.querySelector('.setInfoTitle')?.textContent).toBe('GRAPHICS');
  });

  it('changes and persists the quality preset', () => {
    const panel = mount();
    panel.querySelector<HTMLButtonElement>('[data-value="high"]')?.click();
    expect(quality.getQualityName()).toBe('high');
    expect(store.getSetting('fps.quality', quality.isQualityName, 'low')).toBe('high');
    expect(activeValue(panel, 'quality')).toBe('high');
    expect(panel.querySelector<HTMLElement>('.setNote')?.hidden).toBe(false);
  });

  it('follows store changes made elsewhere and stops listening when removed', () => {
    const panel = mount();
    store.setSetting('fps.quality', 'ultra');
    expect(activeValue(panel, 'quality')).toBe('ultra');
    panel.remove();
    store.setSetting('fps.quality', 'low');
    expect(activeValue(panel, 'quality')).toBe('ultra');
    document.body.append(panel);
    expect(activeValue(panel, 'quality')).toBe('low');
  });

  it('moves the selection with the arrow keys', () => {
    const panel = mount();
    const seg = panel.querySelector<HTMLElement>('[data-setting="quality"] .setSeg');
    seg?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(quality.getQualityName()).toBe('high');
    seg?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    seg?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    seg?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    seg?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    expect(quality.getQualityName()).toBe('low');
    seg?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(quality.getQualityName()).toBe('low');

    const cats = panel.querySelector<HTMLElement>('.setCats');
    cats?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(panelMod.SETTINGS_CATEGORIES[1]?.id).toBe('controls');
    expect(panel.querySelector('.setHead')?.textContent).toBe('CONTROLS');
    cats?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
    cats?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
    expect(panel.querySelector('.setHead')?.textContent).toBe('INTERFACE');
    cats?.dispatchEvent(new KeyboardEvent('keydown', { key: 'x', bubbles: true }));
    expect(panel.querySelector('.setHead')?.textContent).toBe('INTERFACE');
  });

  it('shows preset details in the description panel on hover', () => {
    const panel = mount();
    const ultra = panel.querySelector<HTMLElement>('[data-value="ultra"]');
    ultra?.dispatchEvent(new Event('pointerenter'));
    expect(panel.querySelector('.setInfoTitle')?.textContent).toBe('QUALITY: ULTRA');
    const specs = panel.querySelector<HTMLElement>('.setInfoSpecs');
    expect(specs?.hidden).toBe(false);
    expect(specs?.textContent).toContain('4096px');
    expect(specs?.textContent).toContain('UP TO 200%');
    ultra?.dispatchEvent(new Event('pointerleave'));
    expect(panel.querySelector('.setInfoTitle')?.textContent).toBe('QUALITY PRESET');
    panel.querySelector('.setBody')?.dispatchEvent(new Event('pointerleave'));
    expect(panel.querySelector('.setInfoTitle')?.textContent).toBe('GRAPHICS');
    expect(specs?.hidden).toBe(true);
  });

  it('lists keybinds without the removed buy key', () => {
    const panel = mount('controls');
    const labels = [...panel.querySelectorAll('.setBind .setLabel')].map((l) => l.textContent);
    expect(labels).toContain('RELOAD');
    expect(labels).toContain('USE ARMOR');
    expect(panel.textContent).not.toMatch(/BUY/i);
    const keys = [...panel.querySelectorAll('.setKey')].map((k) => k.textContent);
    expect(keys).not.toContain('B');
    expect(keys).toContain('ESC');
    const reload = [...panel.querySelectorAll<HTMLElement>('.setBind')].find(
      (r) => r.querySelector('.setLabel')?.textContent === 'RELOAD',
    );
    reload?.dispatchEvent(new Event('focusin'));
    expect(panel.querySelector('.setInfoText')?.textContent).toBe('Bound to R.');
  });

  it('selects and synchronizes the execution preference', () => {
    const panel = mount('controls');
    const row = panel.querySelector<HTMLElement>('[data-setting="execution"]');
    expect([...row!.querySelectorAll('.setOpt')].map((button) => button.textContent)).toEqual([
      'NECK SNAP',
      'KICK AND PISTOL',
      'SLIT THROAT',
    ]);
    expect(activeValue(panel, 'execution')).toBe('neck-snap');
    row?.querySelector<HTMLButtonElement>('[data-value="kick-pistol"]')?.click();
    expect(activeValue(panel, 'execution')).toBe('kick-pistol');
    expect(
      store.getSetting('fps.executionType', (v): v is string => typeof v === 'string', ''),
    ).toBe('kick-pistol');
    row
      ?.querySelector('.setSeg')
      ?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(activeValue(panel, 'execution')).toBe('knife');
    expect(row?.querySelector('[data-value="knife"]')?.getAttribute('aria-checked')).toBe('true');
    store.setSetting('fps.executionType', 'neck-snap');
    expect(activeValue(panel, 'execution')).toBe('neck-snap');
  });

  it('toggles the FPS counter from the interface category', () => {
    const counter = document.createElement('div');
    counter.id = 'fpsCounter';
    counter.hidden = true;
    document.body.append(counter);
    const panel = mount('interface');
    expect(activeValue(panel, 'fps')).toBe('off');
    panel.querySelector<HTMLButtonElement>('[data-setting="fps"] [data-value="on"]')?.click();
    expect(quality.isFpsShown()).toBe(true);
    expect(counter.hidden).toBe(false);
    expect(activeValue(panel, 'fps')).toBe('on');
  });

  it('formats render scale per preset', () => {
    expect(panelMod.presetSpecs(quality.QUALITY_PRESETS.low)[0]).toEqual(['RENDER SCALE', '75%']);
    expect(panelMod.presetSpecs(quality.QUALITY_PRESETS.medium)[0]).toEqual([
      'RENDER SCALE',
      '100%',
    ]);
  });
});

describe('settings dialog', () => {
  it('opens once, closes with CLOSE and calls onClose', () => {
    const onClose = vi.fn();
    const dialog = panelMod.openSettingsDialog(onClose);
    expect(dialog.open).toBe(true);
    expect(dialog.querySelector('settings-panel')).not.toBeNull();
    expect(panelMod.openSettingsDialog()).toBe(dialog);
    dialog.querySelector<HTMLButtonElement>('.setDialogClose')?.click();
    expect(dialog.isConnected).toBe(false);
    expect(onClose).toHaveBeenCalledOnce();
    expect(panelMod.openSettingsDialog()).not.toBe(dialog);
  });

  it('closes on ESC without letting the key reach the document', () => {
    const onClose = vi.fn();
    const docKey = vi.fn();
    document.addEventListener('keydown', docKey);
    const dialog = panelMod.openSettingsDialog(onClose);
    dialog
      .querySelector('.setCat')
      ?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(onClose).toHaveBeenCalledOnce();
    expect(docKey).not.toHaveBeenCalled();
    expect(dialog.isConnected).toBe(false);
    document.removeEventListener('keydown', docKey);
  });

  it('closes on the native cancel event and ignores other keys', () => {
    const onClose = vi.fn();
    const dialog = panelMod.openSettingsDialog(onClose);
    dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(dialog.open).toBe(true);
    dialog.dispatchEvent(new Event('cancel', { cancelable: true }));
    expect(onClose).toHaveBeenCalledOnce();
  });
});
