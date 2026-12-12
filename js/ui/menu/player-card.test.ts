// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const store = vi.hoisted(() => {
  const listeners = new Set<(section: string) => void>();
  const state = { profile: { name: 'Player', emblem: 'skull' } };
  return {
    state,
    listeners,
    getProfile: () => state.profile,
    updateProfile: vi.fn((patch: Partial<{ name: string; emblem: string }>) => {
      state.profile = { ...state.profile, ...patch };
      for (const fn of listeners) fn('profile');
    }),
    onStoreChange: (fn: (section: string) => void) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
});
vi.mock('../../storage/store.ts', () => ({
  getProfile: store.getProfile,
  updateProfile: store.updateProfile,
  onStoreChange: store.onStoreChange,
}));

const card = await import('./player-card.ts');

beforeEach(() => {
  store.state.profile = { name: 'Player', emblem: 'skull' };
  store.updateProfile.mockClear();
});
afterEach(() => document.body.replaceChildren());

function mount(): HTMLElement {
  const el = document.createElement('player-card');
  document.body.append(el);
  return el;
}

function submit(dialog: HTMLDialogElement): void {
  dialog.querySelector('form')?.dispatchEvent(new Event('submit', { cancelable: true }));
}

describe('emblems', () => {
  it('builds an inline svg for every id and falls back for unknown ids', () => {
    expect(card.EMBLEM_IDS.length).toBeGreaterThanOrEqual(8);
    for (const id of card.EMBLEM_IDS) {
      const svg = card.buildEmblem(id);
      expect(svg.namespaceURI).toBe('http://www.w3.org/2000/svg');
      expect(svg.querySelectorAll('path').length).toBeGreaterThan(0);
      expect(svg.dataset['emblem']).toBe(id);
    }
    expect(card.buildEmblem('nope').dataset['emblem']).toBe(card.EMBLEM_IDS[0]);
    expect(card.isEmblemId('wolf')).toBe(true);
    expect(card.isEmblemId(3)).toBe(false);
  });

  it('validates callsigns to 1..16 characters', () => {
    expect(card.validateName('  Ghost  ')).toBe('Ghost');
    expect(card.validateName('   ')).toBeNull();
    expect(card.validateName('x'.repeat(17))).toBeNull();
    expect(card.validateName('x'.repeat(16))).toBe('x'.repeat(16));
  });
});

describe('<player-card>', () => {
  it('shows the profile name and emblem and re-renders on profile changes', () => {
    const el = mount();
    expect(el.querySelector('.pcName')?.textContent).toBe('Player');
    expect(el.querySelector<SVGSVGElement>('svg')?.dataset['emblem']).toBe('skull');
    store.updateProfile({ name: '<b>Neo</b>', emblem: 'wolf' });
    expect(el.querySelector('.pcName')?.textContent).toBe('<b>Neo</b>');
    expect(el.querySelector('.pcName b')).toBeNull();
    expect(el.querySelector<SVGSVGElement>('.pcButton svg')?.dataset['emblem']).toBe('wolf');
  });

  it('stops listening once removed', () => {
    const el = mount();
    expect(store.listeners.size).toBe(1);
    el.remove();
    expect(store.listeners.size).toBe(0);
  });

  it('edits the name and emblem through the dialog', () => {
    const el = mount();
    el.querySelector<HTMLButtonElement>('.pcButton')?.click();
    const dialog = el.querySelector('dialog') as HTMLDialogElement;
    expect(dialog.hasAttribute('open')).toBe(true);
    const input = dialog.querySelector('input') as HTMLInputElement;
    expect(input.value).toBe('Player');
    expect(dialog.querySelector('.pcEmblemChoice.selected')?.getAttribute('data-emblem')).toBe(
      'skull',
    );
    input.value = '  Viper ';
    dialog.querySelector<HTMLButtonElement>('[data-emblem="bolt"]')?.click();
    expect(dialog.querySelector('[data-emblem="bolt"]')?.getAttribute('aria-checked')).toBe('true');
    submit(dialog);
    expect(store.updateProfile).toHaveBeenCalledWith({ name: 'Viper', emblem: 'bolt' });
    expect(el.querySelector('dialog')).toBeNull();
    expect(el.querySelector('.pcName')?.textContent).toBe('Viper');
  });

  it('rejects an empty callsign and keeps the dialog open; cancel discards', () => {
    const el = mount();
    el.querySelector<HTMLButtonElement>('.pcButton')?.click();
    const dialog = el.querySelector('dialog') as HTMLDialogElement;
    (dialog.querySelector('input') as HTMLInputElement).value = '   ';
    submit(dialog);
    expect(store.updateProfile).not.toHaveBeenCalled();
    const error = dialog.querySelector('.pcError') as HTMLElement;
    expect(error.hidden).toBe(false);
    expect(error.textContent).toContain('1-16');
    dialog.querySelector<HTMLButtonElement>('.pcCancel')?.click();
    expect(el.querySelector('dialog')).toBeNull();
    expect(store.updateProfile).not.toHaveBeenCalled();
  });

  it('keeps typing in the name field away from document hotkeys', () => {
    const el = mount();
    el.querySelector<HTMLButtonElement>('.pcButton')?.click();
    const onKey = vi.fn();
    document.addEventListener('keydown', onKey);
    el.querySelector('input')?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'r', bubbles: true }),
    );
    expect(onKey).not.toHaveBeenCalled();
    document.removeEventListener('keydown', onKey);
  });
});
