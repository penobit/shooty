// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

const view = vi.hoisted(() => ({
  open: false,
  toggle: vi.fn(),
  update: vi.fn(),
}));

vi.mock('./buy-menu-view.ts', () => ({
  buyMenu: {
    get open() {
      return view.open;
    },
    toggle: view.toggle,
    update: view.update,
  },
}));

describe('lazy buy menu facade', () => {
  beforeEach(() => {
    vi.resetModules();
    view.open = false;
    view.toggle.mockClear();
    view.update.mockClear();
  });

  it('stays inert until the view chunk has loaded', async () => {
    const { buyMenu } = await import('./buy-menu.ts');

    expect(buyMenu.open).toBe(false);
    buyMenu.update();
    expect(view.update).not.toHaveBeenCalled();

    buyMenu.toggle();
    await vi.waitFor(() => expect(view.toggle).toHaveBeenCalledOnce());
    expect(view.update).not.toHaveBeenCalled();
  });

  it('delegates immediately once loaded', async () => {
    const { buyMenu } = await import('./buy-menu.ts');
    buyMenu.toggle();
    await vi.waitFor(() => expect(view.toggle).toHaveBeenCalledOnce());

    view.open = true;
    buyMenu.update();
    buyMenu.toggle();

    expect(buyMenu.open).toBe(true);
    expect(view.update).toHaveBeenCalledOnce();
    expect(view.toggle).toHaveBeenCalledTimes(2);
  });

  it('does not queue multiple toggles while the chunk is in flight', async () => {
    const { buyMenu } = await import('./buy-menu.ts');
    buyMenu.toggle();
    buyMenu.toggle();
    await vi.waitFor(() => expect(view.toggle).toHaveBeenCalledOnce());
    expect(view.toggle).toHaveBeenCalledOnce();
  });
});
