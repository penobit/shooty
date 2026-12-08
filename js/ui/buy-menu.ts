// Lazy facade for the buy menu. The actual dialog (and its 3D weapon preview) lives in
// buy-menu-view.ts and is only downloaded when the player first presses B or opens it.
// Before then every call is a no-op, so the per-frame update path stays allocation-free.

export interface BuyMenuHandle {
  readonly open: boolean;
  toggle(): void;
  update(): void;
}

let menu: BuyMenuHandle | null = null;
let loading: Promise<BuyMenuHandle> | null = null;
let opening = false;

function load(): Promise<BuyMenuHandle> {
  loading ??= import('./buy-menu-view.ts')
    .then((module) => {
      const view = module.buyMenu;
      if (!view) throw new Error('game-buy-menu element is missing');
      menu = view;
      return view;
    })
    .catch((error: unknown) => {
      loading = null;
      throw error;
    });
  return loading;
}

export const buyMenu: BuyMenuHandle = {
  get open(): boolean {
    return menu?.open === true;
  },

  toggle(): void {
    if (menu) {
      menu.toggle();
      return;
    }
    if (opening) return;
    opening = true;
    void load()
      .then((loadedMenu) => {
        opening = false;
        loadedMenu.toggle();
      })
      .catch((error: unknown) => {
        opening = false;
        console.error('[buy-menu] failed to load', error);
      });
  },

  update(): void {
    menu?.update();
  },
};

// Warm the chunk during idle time so the first B press opens instantly without delaying
// the first rendered frames.
export function prefetchBuyMenu(): void {
  const run = (): void => {
    void load().catch((error: unknown) => {
      console.warn('[buy-menu] prefetch failed', error);
    });
  };
  if (typeof window.requestIdleCallback === 'function') {
    window.requestIdleCallback(run, { timeout: 4000 });
  } else {
    window.setTimeout(run, 2000);
  }
}
