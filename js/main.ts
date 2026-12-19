import './ui/components/index.ts';
import './core/lighting.ts';
import { applyMap } from './world/map.ts';
import './models/weapons/viewmodel.ts';
import './systems/input.ts';
import './ui/touch-controls.ts';
import './ui/hud.ts';
import { showMenu } from './ui/hud.ts';
import { prefetchMultiplayer } from './ui/multiplayer-loader.ts';
import { animate } from './systems/loop.ts';
import { initStore } from './storage/store.ts';
import { applyStoredLoadout } from './state.ts';
import { updateHandStyle } from './models/hands.ts';

// Player data (profile, loadout, prefs) is loaded from IndexedDB before any menu renders.
// The store falls back to memory on its own; a rejected init still lets the game boot.
export async function boot(): Promise<void> {
  try {
    await initStore();
  } catch (error: unknown) {
    console.warn('[store] init failed, using defaults', error);
  }
  // map.ts builds the arena on import, before the store has loaded the saved map pref.
  applyMap();
  applyStoredLoadout();
  updateHandStyle();
  showMenu();
  animate();

  // Optional screens load in the background once the game is already running. Until then
  // they are separate chunks, so the initial download stays focused on solo gameplay.
  prefetchMultiplayer();
}

export const booted = boot();
