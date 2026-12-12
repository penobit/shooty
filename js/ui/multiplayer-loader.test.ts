// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import type { MenuAction } from './menu/types.ts';

const f = vi.hoisted(() => ({
  msgEl: document.createElement('div'),
  registerMenuHooks: vi.fn(),
  registerTabHandler: vi.fn(),
  showMenu: vi.fn(),
  openMultiplayerMode: vi.fn(),
  netMode: 'lan' as 'lan' | 'internet',
}));

vi.mock('./hud.ts', () => ({
  msgEl: f.msgEl,
  registerMenuHooks: f.registerMenuHooks,
  showMenu: f.showMenu,
}));
vi.mock('./menu/shell.ts', () => ({ registerTabHandler: f.registerTabHandler }));
vi.mock('../storage/store.ts', () => ({ getPrefs: () => ({ netMode: f.netMode }) }));
vi.mock('./multiplayer.ts', () => ({
  openMultiplayerMode: f.openMultiplayerMode,
}));

const loader = await import('./multiplayer-loader.ts');
const hookCalls = [...f.registerMenuHooks.mock.calls];
const tabHandler = f.registerTabHandler.mock.calls.find((c) => c[0] === 'multiplayer')?.[1] as
  | (() => void)
  | undefined;

describe('lazy multiplayer loader', () => {
  it('supplies the multiplayer actions without importing the multiplayer module', () => {
    expect(hookCalls).toHaveLength(1);
    const extra = hookCalls[0]?.[1] as () => MenuAction[];
    const actions = extra();
    expect(actions.map((a) => a.id)).toEqual(['mp-internet', 'mp-lan']);
    expect(actions.every((a) => a.key && !a.disabled)).toBe(true);
    expect(f.openMultiplayerMode).not.toHaveBeenCalled();
  });

  it('loads the module and opens the selected mode, disabling the buttons meanwhile', async () => {
    f.msgEl.innerHTML =
      '<button data-action="mp-internet"></button><button data-action="mp-lan"></button>';
    const lan = loader.multiplayerMenuActions()[1]!;
    lan.onSelect();
    expect(f.msgEl.querySelector<HTMLButtonElement>('[data-action="mp-lan"]')?.disabled).toBe(true);
    await vi.waitFor(() => expect(f.openMultiplayerMode).toHaveBeenCalledWith('lan'));
    await vi.waitFor(() =>
      expect(f.msgEl.querySelector<HTMLButtonElement>('[data-action="mp-lan"]')?.disabled).toBe(
        false,
      ),
    );
  });

  it('opens the last used net mode from the MULTIPLAYER tab', async () => {
    expect(tabHandler).toBeTypeOf('function');
    f.openMultiplayerMode.mockClear();
    f.netMode = 'internet';
    tabHandler?.();
    await vi.waitFor(() => expect(f.openMultiplayerMode).toHaveBeenCalledWith('internet'));
  });
});
