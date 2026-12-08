import './ui/components/index.ts';
import './core/lighting.ts';
import './world/map.ts';
import './models/weapons/viewmodel.ts';
import './systems/input.ts';
import './ui/hud.ts';
import { showMenu } from './ui/hud.ts';
import { prefetchMultiplayer } from './ui/multiplayer-loader.ts';
import { prefetchBuyMenu } from './ui/buy-menu.ts';
import { animate } from './systems/loop.ts';

showMenu();
animate();

// Optional screens load in the background once the game is already running. Until then
// they are separate chunks, so the initial download stays focused on solo gameplay.
prefetchMultiplayer();
prefetchBuyMenu();
