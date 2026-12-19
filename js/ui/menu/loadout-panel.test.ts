// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import type { KitKey } from '../../weapons/kits.ts';
import type { FirearmKey } from '../../weapons/catalog.ts';
import type { Loadout } from '../../weapons/loadout.ts';

vi.mock('../../audio/sounds.ts', () => ({ sounds: {} }));
vi.mock('../../audio/audio.ts', () => ({ playNoise: () => undefined }));

// Deterministic weapon rules (the real module is being expanded in parallel).
vi.mock('../../weapons/loadout.ts', () => {
  const primaries: Record<KitKey, FirearmKey[]> = {
    assault: ['ar', 'ak47', 'famas'],
    recon: ['sniper', 'scout'],
    engineer: ['mp5', 'p90'],
    medic: ['m249'],
  };
  const secondaries: FirearmKey[] = ['pistol', 'glock', 'usp'];
  const kitPrimaries = (kit: KitKey): FirearmKey[] => primaries[kit];
  const secondaryOptions = (): FirearmKey[] => secondaries;
  return {
    DEFAULT_LOADOUT: { kit: 'assault', primary: 'ar', secondary: 'pistol' },
    kitPrimaries,
    secondaryOptions,
    isValidLoadout: (value: unknown): boolean => {
      if (typeof value !== 'object' || value === null) return false;
      const v = value as { kit: KitKey; primary: FirearmKey; secondary: FirearmKey };
      return (
        v.kit in primaries &&
        primaries[v.kit].includes(v.primary) &&
        secondaries.includes(v.secondary)
      );
    },
  };
});

// In-memory store with the same contract as js/storage/store.ts.
const storeState = vi.hoisted(() => ({
  loadout: { kit: 'assault', primary: 'ar', secondary: 'pistol' } as Loadout,
  listeners: new Set<(section: string) => void>(),
  setLoadout: (next: Loadout): void => {
    storeState.loadout = { ...next };
    for (const fn of storeState.listeners) fn('loadout');
  },
}));
vi.mock('../../storage/store.ts', () => ({
  getLoadout: (): Loadout => storeState.loadout,
  setLoadout: vi.fn((next: Loadout) => storeState.setLoadout(next)),
  onStoreChange: (fn: (section: string) => void): (() => void) => {
    storeState.listeners.add(fn);
    return () => storeState.listeners.delete(fn);
  },
}));

// The 3D models pull in game definitions (and audio); the preview never builds them without WebGL.
vi.mock('../../models/weapons/firearms.ts', () => ({ buildFirearmModel: vi.fn() }));

// Keep icon rendering cheap and WebGL-free.
vi.mock('../weapon-icon.ts', () => ({
  buildWeaponIcon: (key: string): HTMLElement => {
    const span = document.createElement('span');
    span.className = 'mpFeedWeapon mpFeedWeaponFallback';
    span.dataset.icon = key;
    return span;
  },
}));

const { setLoadout } = await import('../../storage/store.ts');
const { buildLoadoutPanel, buildLoadoutSummary, openLoadoutDialog } =
  await import('./loadout-panel.ts');
const { loadoutWithKit, weaponStats } = await import('./loadout-stats.ts');
const { gunsmithExtent } = await import('./loadout-preview.ts');

function tiles(root: ParentNode, slot: 'primary' | 'secondary'): HTMLButtonElement[] {
  return Array.from(
    root.querySelectorAll<HTMLButtonElement>(`.loadoutTiles[data-slot="${slot}"] .loadoutTile`),
  );
}

function at<T>(list: ArrayLike<T>, index: number): T {
  const item = list[index];
  if (item === undefined) throw new Error(`missing item ${index}`);
  return item;
}

describe('loadout panel', () => {
  it('shows grenade thumbnails and previews the selected secondary', () => {
    const panel = buildLoadoutPanel();
    document.body.append(panel);
    const flash = panel.querySelector<HTMLButtonElement>('[data-grenade="flash"]');
    const smoke = panel.querySelector<HTMLButtonElement>('[data-grenade="smoke"]');
    expect(flash?.querySelector('svg')).not.toBeNull();
    expect(smoke?.querySelector('svg')).not.toBeNull();
    smoke?.click();
    expect(storeState.loadout.grenade).toBe('smoke');
    expect(panel.querySelector('.loadoutGrenadePreview')?.getAttribute('aria-label')).toBe(
      'SMOKE GRENADE preview',
    );
    expect(smoke?.getAttribute('aria-pressed')).toBe('true');
    panel.remove();
  });
  it('reserves space under the gunsmith picker for the menu action dock', () => {
    const loadoutCss = readFileSync('assets/menu/loadout.css', 'utf8');
    const shellCss = readFileSync('assets/menu/shell.css', 'utf8');
    expect(loadoutCss).toMatch(
      /menu-shell:has\(loadout-panel\.is-customizing\)\s+\.gunsmithPicker\s*\{[^}]*padding-bottom:/s,
    );
    expect(shellCss).toMatch(/#msg menu-shell \.msBottom\s*\{[^}]*z-index:\s*2/s);
  });
  beforeEach(() => {
    storeState.loadout = { kit: 'assault', primary: 'ar', secondary: 'pistol' };
    storeState.listeners.clear();
    vi.mocked(setLoadout).mockClear();
  });
  afterEach(() => {
    document.body.replaceChildren();
  });

  it('opens the gunsmith and saves part and operator-color selections', () => {
    const panel = buildLoadoutPanel();
    document.body.append(panel);
    panel.querySelector<HTMLButtonElement>('.loadoutCustomize')!.click();
    expect(panel.classList.contains('is-customizing')).toBe(true);
    expect(
      panel.querySelector<
        InstanceType<typeof import('./loadout-preview.ts').LoadoutWeaponPreviewElement>
      >('.gunsmithStage loadout-weapon-preview')?.gunsmith,
    ).toBe(true);
    expect(
      panel.querySelector<
        InstanceType<typeof import('./loadout-preview.ts').LoadoutWeaponPreviewElement>
      >('.loadoutDetail loadout-weapon-preview')?.gunsmith,
    ).toBe(false);
    panel.querySelector<HTMLButtonElement>('[data-choice="long"]')!.click();
    expect(storeState.loadout.customization?.primary?.barrel).toBe('long');
    panel.querySelector<HTMLButtonElement>('[data-part="camo"]')!.click();
    panel.querySelector<HTMLButtonElement>('[data-choice="glacier"]')!.click();
    expect(storeState.loadout.customization?.primary?.camo).toBe('glacier');
    panel.querySelector<HTMLButtonElement>('.gunsmithBack')!.click();
    expect(panel.classList.contains('is-customizing')).toBe(false);
  });

  it('resets the gunsmith menu when opening another weapon', () => {
    const panel = buildLoadoutPanel();
    document.body.append(panel);
    panel.querySelector<HTMLButtonElement>('.loadoutCustomize')!.click();
    panel.querySelector<HTMLButtonElement>('[data-part="magazine"]')!.click();
    expect(panel.querySelector('.gunsmithPickerTitle')?.textContent).toContain('MAGAZINE');
    panel.querySelector<HTMLButtonElement>('.gunsmithBack')!.click();
    at(tiles(panel, 'primary'), 1).click();
    panel.querySelector<HTMLButtonElement>('.loadoutCustomize')!.click();
    expect(panel.querySelector('.gunsmithPickerTitle')?.textContent).toContain('BARREL');
    expect(panel.querySelector('[data-part="barrel"]')?.getAttribute('aria-pressed')).toBe('true');
  });

  it('offers Kitty camo without the duplicate Kitty Bangs camo', () => {
    const panel = buildLoadoutPanel();
    document.body.append(panel);
    panel.querySelector<HTMLButtonElement>('.loadoutCustomize')!.click();
    panel.querySelector<HTMLButtonElement>('[data-part="camo"]')!.click();
    expect(panel.querySelector('[data-choice="bubblegum"]')).not.toBeNull();
    expect(panel.querySelector('[data-choice="bubblegum"]')?.textContent).toContain('BUBBLEGUM');
  });

  it('frames the stationary profile within both wide and narrow stages', () => {
    for (const aspect of [0.6, 1, 3]) {
      const extent = gunsmithExtent(2, 0.6, aspect);
      expect(extent * 2 * aspect).toBeGreaterThanOrEqual(2);
      expect(extent * 2).toBeGreaterThanOrEqual(0.6);
    }
  });

  it('navigates between classes and weapons with WASD in the match picker', () => {
    const dialog = openLoadoutDialog(undefined, true);
    const kit = dialog.querySelector<HTMLButtonElement>('.loadoutKit.selected')!;
    const weapon = tiles(dialog, 'primary')[0]!;
    vi.spyOn(kit, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      width: 40,
      height: 40,
    } as DOMRect);
    vi.spyOn(weapon, 'getBoundingClientRect').mockReturnValue({
      left: 100,
      top: 0,
      width: 40,
      height: 40,
    } as DOMRect);
    kit.focus();
    kit.dispatchEvent(new KeyboardEvent('keydown', { key: 'd', bubbles: true }));
    expect(document.activeElement).toBe(weapon);
    weapon.click();
    expect(setLoadout).toHaveBeenCalled();
    dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  });

  it('renders the four kits and the allowed weapons from data', () => {
    const panel = buildLoadoutPanel();
    document.body.append(panel);
    const kits = Array.from(panel.querySelectorAll<HTMLButtonElement>('.loadoutKit'));
    expect(kits.map((k) => k.dataset.kit)).toEqual(['assault', 'recon', 'engineer', 'medic']);
    expect(at(kits, 0).textContent).toContain('ASSAULT');
    expect(at(kits, 0).getAttribute('aria-pressed')).toBe('true');
    expect(tiles(panel, 'primary').map((t) => t.dataset.weapon)).toEqual(['ar', 'ak47', 'famas']);
    expect(tiles(panel, 'secondary').map((t) => t.dataset.weapon)).toEqual([
      'pistol',
      'glock',
      'usp',
    ]);
    expect(at(tiles(panel, 'primary'), 1).textContent).toContain('AK-47');
    expect(panel.querySelector('.loadoutDetailName')?.textContent).toBe('M4A1');
    expect(panel.querySelectorAll('.loadoutStat')).toHaveLength(10);
  });

  it('switching kit swaps the primary list and picks a valid primary', () => {
    storeState.loadout = { kit: 'assault', primary: 'ak47', secondary: 'usp' };
    const panel = buildLoadoutPanel();
    document.body.append(panel);
    panel.querySelector<HTMLButtonElement>('.loadoutKit[data-kit="recon"]')?.click();
    expect(setLoadout).toHaveBeenLastCalledWith({
      kit: 'recon',
      primary: 'sniper',
      secondary: 'usp',
    });
    expect(tiles(panel, 'primary').map((t) => t.dataset.weapon)).toEqual(['sniper', 'scout']);
    expect(at(tiles(panel, 'primary'), 0).classList.contains('selected')).toBe(true);
  });

  it('selecting weapons persists immediately via setLoadout', () => {
    const panel = buildLoadoutPanel();
    document.body.append(panel);
    at(tiles(panel, 'primary'), 2).click();
    expect(setLoadout).toHaveBeenLastCalledWith({
      kit: 'assault',
      primary: 'famas',
      secondary: 'pistol',
    });
    at(tiles(panel, 'secondary'), 1).click();
    expect(storeState.loadout).toEqual({ kit: 'assault', primary: 'famas', secondary: 'glock' });
    expect(panel.querySelector('.loadoutDetailName')?.textContent).toBe('Glock 18');
  });

  it('shows a comparison delta while hovering another weapon', () => {
    const panel = buildLoadoutPanel();
    document.body.append(panel);
    const ak = at(tiles(panel, 'primary'), 1);
    ak.dispatchEvent(new MouseEvent('mouseenter'));
    expect(panel.classList.contains('comparing')).toBe(true);
    expect(panel.querySelector('.loadoutDetailName')?.textContent).toBe('AK-47');
    const damage = panel.querySelector<HTMLElement>('.loadoutStat[data-stat="damage"]');
    const expected = weaponStats('ak47').damage > weaponStats('ar').damage ? 'up' : 'down';
    expect(damage?.dataset.trend).toBe(expected);
    expect(setLoadout).not.toHaveBeenCalled();
    ak.parentElement?.dispatchEvent(new MouseEvent('mouseleave'));
    expect(panel.classList.contains('comparing')).toBe(false);
    expect(panel.querySelector('.loadoutDetailName')?.textContent).toBe('M4A1');
  });

  it('reflects external store changes and unsubscribes on disconnect', () => {
    const panel = buildLoadoutPanel();
    document.body.append(panel);
    storeState.setLoadout({ kit: 'engineer', primary: 'p90', secondary: 'usp' });
    expect(panel.querySelector('.loadoutKit.selected')?.getAttribute('data-kit')).toBe('engineer');
    expect(
      panel
        .querySelector('.loadoutTiles[data-slot="primary"] .selected')
        ?.getAttribute('data-weapon'),
    ).toBe('p90');
    panel.remove();
    expect(storeState.listeners.size).toBe(0);
  });

  it('falls back to the 2D icon when WebGL is unavailable', () => {
    const panel = buildLoadoutPanel();
    document.body.append(panel);
    const preview = panel.querySelector('loadout-weapon-preview');
    expect(preview?.querySelector('canvas')).toBeNull();
    expect(preview?.classList.contains('loadoutPreviewFallback')).toBe(true);
    expect(preview?.querySelector<HTMLElement>('.loadoutPreviewIcon')?.dataset.icon).toBe('ar');
  });

  it('arrow keys move focus between class cards', () => {
    const panel = buildLoadoutPanel();
    document.body.append(panel);
    const kits = panel.querySelectorAll<HTMLButtonElement>('.loadoutKit');
    at(kits, 0).focus();
    at(kits, 0).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(document.activeElement).toBe(at(kits, 1));
    at(kits, 1).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
    at(kits, 0).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
    expect(document.activeElement).toBe(at(kits, 3));
  });
});

describe('loadoutWithKit', () => {
  it('keeps still-allowed weapons and replaces invalid ones', () => {
    expect(
      loadoutWithKit({ kit: 'assault', primary: 'ak47', secondary: 'glock' }, 'medic'),
    ).toEqual({
      kit: 'medic',
      primary: 'm249',
      secondary: 'glock',
    });
  });

  it('normalizes stats into 0..1', () => {
    const s = weaponStats('m249');
    for (const v of Object.values(s)) {
      expect(v).toBeGreaterThan(0);
      expect(v).toBeLessThanOrEqual(1);
    }
  });
});

describe('loadout summary and dialog', () => {
  beforeEach(() => {
    storeState.loadout = { kit: 'assault', primary: 'ar', secondary: 'pistol' };
    storeState.listeners.clear();
  });
  afterEach(() => {
    document.body.replaceChildren();
  });

  it('summary shows kit and weapons and updates on store change', () => {
    const summary = buildLoadoutSummary();
    document.body.append(summary);
    const text = (): string => summary.textContent ?? '';
    expect(text()).toContain('LOADOUT');
    expect(text()).toContain('ASSAULT');
    expect(text()).toContain('M4A1');
    expect(text()).toContain('Desert Eagle');
    expect(summary.querySelectorAll('[data-icon]')).toHaveLength(2);
    storeState.setLoadout({ kit: 'recon', primary: 'scout', secondary: 'usp' });
    expect(text()).toContain('RECON');
    expect(text()).toContain('Scout');
    summary.remove();
    expect(storeState.listeners.size).toBe(0);
  });

  it('summary click opens the dialog; DONE closes it and calls onClose', () => {
    const summary = buildLoadoutSummary();
    document.body.append(summary);
    summary.querySelector('button')?.click();
    const dialog = document.querySelector<HTMLDialogElement>('dialog.loadoutDialog');
    expect(dialog).not.toBeNull();
    expect(dialog?.hasAttribute('open')).toBe(true);
    expect(dialog?.querySelector('loadout-panel')).not.toBeNull();
    dialog?.querySelector<HTMLButtonElement>('.loadoutDialogDone')?.click();
    expect(document.querySelector('dialog.loadoutDialog')).toBeNull();
  });

  it('ESC closes the dialog and fires onClose once', () => {
    const onClose = vi.fn();
    const dialog = openLoadoutDialog(onClose);
    expect(openLoadoutDialog()).toBe(dialog); // no second dialog while open
    dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(dialog.isConnected).toBe(false);
    expect(document.querySelectorAll('loadout-panel')).toHaveLength(0);
  });
});
