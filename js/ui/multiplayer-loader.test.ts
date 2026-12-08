// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';

const f = vi.hoisted(() => ({
  msgEl: document.createElement('div'),
  registerMenuHooks: vi.fn(),
  showMenu: vi.fn(),
  openMultiplayerMode: vi.fn(),
}));

vi.mock('./hud.ts', () => ({
  msgEl: f.msgEl,
  registerMenuHooks: f.registerMenuHooks,
  showMenu: f.showMenu,
}));

vi.mock('./multiplayer.ts', () => ({
  openMultiplayerMode: f.openMultiplayerMode,
}));

describe('lazy multiplayer loader', () => {
  it('renders the multiplayer buttons without importing the multiplayer module', async () => {
    await import('./multiplayer-loader.ts');

    expect(f.registerMenuHooks).toHaveBeenCalledOnce();
    const extra = f.registerMenuHooks.mock.calls[0]?.[1] as () => string;
    f.msgEl.innerHTML = extra();
    expect(f.msgEl.querySelector('[data-mp="internet"]')).not.toBeNull();
    expect(f.openMultiplayerMode).not.toHaveBeenCalled();
  });

  it('loads the module and opens the clicked mode', async () => {
    f.msgEl.innerHTML =
      '<button data-mp="internet">ONLINE MULTIPLAYER</button><button data-mp="lan">LAN</button>';
    const lan = f.msgEl.querySelector<HTMLButtonElement>('[data-mp="lan"]')!;
    lan.click();

    await vi.waitFor(() => expect(f.openMultiplayerMode).toHaveBeenCalledWith('lan'));
  });
});
