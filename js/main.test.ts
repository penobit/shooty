import { expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => ({ showMenu: vi.fn(), animate: vi.fn() }));
vi.mock('./ui/components', () => ({}));
vi.mock('./core/lighting', () => ({}));
vi.mock('./world/map', () => ({}));
vi.mock('./models/weapons/viewmodel', () => ({}));
vi.mock('./systems/input', () => ({}));
vi.mock('./ui/hud', () => ({ showMenu: calls.showMenu }));
vi.mock('./ui/multiplayer', () => ({}));
vi.mock('./systems/loop', () => ({ animate: calls.animate }));

it('opens the menu and starts the animation loop on entry', async () => {
  await import('./main');
  expect(calls.showMenu).toHaveBeenCalledOnce();
  expect(calls.animate).toHaveBeenCalledOnce();
});
