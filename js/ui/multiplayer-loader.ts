// Lazily loads the multiplayer menus (and, through them, the PeerJS transport stack).
// The menu actions are supplied here immediately, so the start screen looks unchanged;
// the heavy module is fetched on first use or during idle time in the background.
import { msgEl, registerMenuHooks, showMenu } from './hud.ts';
import { registerTabHandler } from './menu/shell.ts';
import type { MenuAction } from './menu/types.ts';
import { getPrefs } from '../storage/store.ts';
import type { NetMode } from '../net/protocol.ts';

type MultiplayerModule = typeof import('./multiplayer.ts');

let loaded: MultiplayerModule | null = null;
let loading: Promise<MultiplayerModule> | null = null;
let busy = false;

const ACTION_IDS: Record<NetMode, string> = { internet: 'mp-internet', lan: 'mp-lan' };

function setMenuButtonsDisabled(disabled: boolean): void {
  for (const id of Object.values(ACTION_IDS)) {
    msgEl.querySelectorAll<HTMLButtonElement>(`[data-action="${id}"]`).forEach((button) => {
      button.disabled = disabled;
    });
  }
}

function ensureLoaded(): Promise<MultiplayerModule> {
  if (loaded) return Promise.resolve(loaded);
  loading ??= import('./multiplayer.ts')
    .then((module) => {
      loaded = module;
      return module;
    })
    .catch((error: unknown) => {
      loading = null;
      throw error;
    });
  return loading;
}

export async function openMultiplayer(mode: NetMode): Promise<void> {
  if (busy) return;
  busy = true;
  setMenuButtonsDisabled(true);
  try {
    const module = await ensureLoaded();
    module.openMultiplayerMode(mode);
  } catch (error) {
    console.error('[multiplayer] failed to load', error);
    loading = null;
    showMenu();
  } finally {
    busy = false;
    setMenuButtonsDisabled(false);
  }
}

/** Bottom-bar entries for the start / game-over screens. */
export function multiplayerMenuActions(): MenuAction[] {
  return [
    {
      id: ACTION_IDS.internet,
      label: 'ONLINE MULTIPLAYER',
      key: 'M',
      disabled: busy,
      onSelect: () => void openMultiplayer('internet'),
    },
    {
      id: ACTION_IDS.lan,
      label: 'LAN MULTIPLAYER',
      key: 'N',
      disabled: busy,
      onSelect: () => void openMultiplayer('lan'),
    },
  ];
}

registerMenuHooks(() => false, multiplayerMenuActions);
registerTabHandler('multiplayer', () => void openMultiplayer(getPrefs().netMode));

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
