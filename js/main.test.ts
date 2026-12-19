import { expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => ({
  order: [] as string[],
  showMenu: vi.fn(),
  animate: vi.fn(),
  prefetchMultiplayer: vi.fn(),
  applyStoredLoadout: vi.fn(),
  initStore: vi.fn<() => Promise<void>>(),
}));
vi.mock('./ui/components/index.ts', () => ({}));
vi.mock('./core/lighting.ts', () => ({}));
vi.mock('./world/map.ts', () => ({ applyMap: () => calls.order.push('map') }));
vi.mock('./models/weapons/viewmodel.ts', () => ({}));
vi.mock('./models/hands.ts', () => ({ updateHandStyle: vi.fn() }));
vi.mock('./systems/input.ts', () => ({}));
vi.mock('./ui/touch-controls.ts', () => ({}));
vi.mock('./ui/hud.ts', () => ({
  showMenu: () => {
    calls.order.push('menu');
    calls.showMenu();
  },
}));
vi.mock('./ui/multiplayer-loader.ts', () => ({ prefetchMultiplayer: calls.prefetchMultiplayer }));
vi.mock('./systems/loop.ts', () => ({ animate: calls.animate }));
vi.mock('./state.ts', () => ({
  applyStoredLoadout: () => {
    calls.order.push('loadout');
    calls.applyStoredLoadout();
  },
}));
vi.mock('./storage/store.ts', () => ({ initStore: calls.initStore }));

it('loads the store, then opens the menu and starts the animation loop', async () => {
  calls.initStore.mockImplementation(async () => {
    await Promise.resolve();
    calls.order.push('store');
  });
  const main = await import('./main.ts');
  await main.booted;
  expect(calls.order).toEqual(['store', 'map', 'loadout', 'menu']);
  expect(calls.animate).toHaveBeenCalledOnce();
  expect(calls.prefetchMultiplayer).toHaveBeenCalledOnce();

  // a failing store still boots the game
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  calls.initStore.mockRejectedValueOnce(new Error('blocked'));
  calls.showMenu.mockClear();
  await main.boot();
  expect(calls.showMenu).toHaveBeenCalledOnce();
  expect(console.warn).toHaveBeenCalled();
});
