import { game } from '../state';
import { input } from './input';
import { updatePlayer } from './player-update';
import { updateWeapon } from './weapon-update';
import { updateImpacts } from './projectiles';
import { updateCorpses } from './corpses';
import { updateEnemies } from './enemy-ai';
import { updateHUD } from '../ui/hud';
import { updateMinimap } from '../ui/minimap';
import { updateArmor } from './armor';
import { updateDeathSequence } from './game-flow';
import { isDeathCamComplete } from './death-cam';
import { updateMultiplayer, isLocalDead } from './mp-game';
import { updateSoloWeaponDrops, updateWeaponPickupPrompt } from './weapon-drops';
import { cancelWeaponInspect } from './weapon-inspect';
import { buyMenu } from '../ui/buy-menu';
import { updatePings } from './pings';

function updateMp(dt: number): void {
  // network time never pauses: remote avatars and pose sending run even while ESC is held.
  // Only the local player's own input is frozen (mouse released, dead, or match over).
  let localSprinting = false;
  if (input.pointerLocked && !isLocalDead()) {
    const { moving, sprinting } = updatePlayer(dt);
    localSprinting = sprinting;
    updateWeapon(dt, moving, sprinting);
    updateArmor(dt);
  }
  updateImpacts(dt);
  updateMultiplayer(dt, localSprinting);
  const isPlaying = input.pointerLocked && !isLocalDead() && !game.gameOver;
  updateWeaponPickupPrompt(isPlaying);
  if (!isPlaying) cancelWeaponInspect();
  updateHUD();
  updateMinimap();
}

export function update(dt: number): void {
  buyMenu?.update();
  updatePings();
  if (!game.started) return;
  if (game.mode === 'mp') {
    // after the match ended the world is frozen
    if (!game.gameOver) updateMp(dt);
    return;
  }

  // world is frozen on the start screen, after game over, and while the mouse is released (ESC)
  if (game.gameOver) {
    cancelWeaponInspect();
    updateWeaponPickupPrompt(false);
    // Keep the world live while the death camera finds the killer; freeze it once the
    // reveal is over and the menu is up.
    if (!isDeathCamComplete()) {
      updateEnemies(dt);
      updateSoloWeaponDrops();
      updateHUD();
      updateMinimap();
    }
    updateDeathSequence(dt);
    return;
  }
  if (!input.pointerLocked) return;

  const { moving, sprinting } = updatePlayer(dt);
  updateSoloWeaponDrops();
  updateWeapon(dt, moving, sprinting);
  updateImpacts(dt);
  updateEnemies(dt);
  updateCorpses(dt);
  updateArmor(dt);
  updateWeaponPickupPrompt(!game.gameOver);
  updateHUD();
  updateMinimap();
}
