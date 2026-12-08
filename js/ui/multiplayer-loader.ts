// Lazily loads the multiplayer menus (and, through them, the PeerJS transport stack).
// The menu buttons are rendered here immediately, so the start screen looks unchanged;
// the heavy module is fetched on first use or during idle time in the background.
import { msgEl, registerMenuHooks, showMenu } from './hud.ts';
import type { NetMode } from '../net/protocol.ts';

type MultiplayerModule = typeof import('./multiplayer.ts');

const MENU_BUTTONS =
  '<div class="mpMenuRow">' +
  '<button class="mpBtn" data-mp="internet">ONLINE MULTIPLAYER</button>' +
  '<button class="mpBtn" data-mp="lan">LAN MULTIPLAYER</button>' +
  '</div>';

let loaded: MultiplayerModule | null = null;
let loading: Promise<MultiplayerModule> | null = null;

function setMenuButtonsDisabled(disabled: boolean): void {
  msgEl.querySelectorAll<HTMLButtonElement>('[data-mp]').forEach((button) => {
    button.disabled = disabled;
  });
}

function ensureLoaded(): Promise<MultiplayerModule> {
  if (loaded) return Promise.resolve(loaded);
  loading ??= import('./multiplayer.ts')
    .then((module) => {
      loaded = module;
      // The multiplayer module registers its own menu hooks and click handler. Drop this
      // temporary loader so a click can never be handled twice.
      msgEl.removeEventListener('click', onClick);
      return module;
    })
    .catch((error: unknown) => {
      loading = null;
      throw error;
    });
  return loading;
}

function clickedMode(event: MouseEvent): NetMode | null {
  const button = (event.target as Element | null)?.closest<HTMLElement>('[data-mp]');
  const mode = button?.dataset['mp'];
  return mode === 'internet' || mode === 'lan' ? mode : null;
}

async function open(mode: NetMode): Promise<void> {
  setMenuButtonsDisabled(true);
  try {
    const module = await ensureLoaded();
    module.openMultiplayerMode(mode);
  } catch (error) {
    console.error('[multiplayer] failed to load', error);
    loading = null;
    showMenu();
  } finally {
    setMenuButtonsDisabled(false);
  }
}

function onClick(event: MouseEvent): void {
  const mode = clickedMode(event);
  if (mode) void open(mode);
}

msgEl.addEventListener('click', onClick);

registerMenuHooks(
  () => false,
  () => MENU_BUTTONS,
);

// Fetch the multiplayer menu chunk while the player is idle on the start screen. This is
// deliberately after the first frames and does not include PeerJS (loaded on connect).
export function prefetchMultiplayer(): void {
  const run = (): void => {
    void ensureLoaded().catch((error: unknown) => {
      console.warn('[multiplayer] prefetch failed', error);
    });
  };
  if (typeof window.requestIdleCallback === 'function') {
    window.requestIdleCallback(run, { timeout: 4000 });
  } else {
    window.setTimeout(run, 2000);
  }
}
