import { expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => ({
  showMenu: vi.fn(),
  animate: vi.fn(),
  prefetchMultiplayer: vi.fn(),
  prefetchBuyMenu: vi.fn(),
}));
vi.mock('./ui/components/index.ts', () => ({}));
vi.mock('./core/lighting.ts', () => ({}));
vi.mock('./world/map.ts', () => ({}));
vi.mock('./models/weapons/viewmodel.ts', () => ({}));
vi.mock('./systems/input.ts', () => ({}));
vi.mock('./ui/hud.ts', () => ({ showMenu: calls.showMenu }));
vi.mock('./ui/multiplayer-loader.ts', () => ({ prefetchMultiplayer: calls.prefetchMultiplayer }));
vi.mock('./ui/buy-menu.ts', () => ({ prefetchBuyMenu: calls.prefetchBuyMenu }));
vi.mock('./systems/loop.ts', () => ({ animate: calls.animate }));

it('opens the menu and starts the animation loop on entry', async () => {
  await import('./main.ts');
  expect(calls.showMenu).toHaveBeenCalledOnce();
  expect(calls.animate).toHaveBeenCalledOnce();
  expect(calls.prefetchMultiplayer).toHaveBeenCalledOnce();
  expect(calls.prefetchBuyMenu).toHaveBeenCalledOnce();
});
