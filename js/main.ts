import './ui/components';
import './core/lighting';
import './world/map';
import './models/weapons/viewmodel';
import './systems/input';
import './ui/hud';
import { showMenu } from './ui/hud';
import { prefetchMultiplayer } from './ui/multiplayer-loader';
import { prefetchBuyMenu } from './ui/buy-menu';
import { animate } from './systems/loop';

showMenu();
animate();

// Optional screens load in the background once the game is already running. Until then
// they are separate chunks, so the initial download stays focused on solo gameplay.
prefetchMultiplayer();
prefetchBuyMenu();
