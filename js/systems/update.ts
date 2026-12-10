import { game } from '../state.ts';
import { input } from './input.ts';
import { updatePlayer } from './player-update.ts';
import { updateWeapon } from './weapon-update.ts';
import { updateImpacts } from './projectiles.ts';
import { updateGlass } from '../entities/glass.ts';
import { updateCorpses } from './corpses.ts';
import { updateEnemies } from './enemy-ai.ts';
import { updateHUD } from '../ui/hud.ts';
import { updateMinimap } from '../ui/minimap.ts';
import { updateArmor } from './armor.ts';
import { updateDeathSequence } from './game-flow.ts';
import { isDeathCamComplete } from './death-cam.ts';
import { updateMultiplayer, isLocalDead } from './mp-game.ts';
import { updateSoloWeaponDrops, updateWeaponPickupPrompt } from './weapon-drops.ts';
import { cancelWeaponInspect } from './weapon-inspect.ts';
import { buyMenu } from '../ui/buy-menu.ts';
import { updatePings } from './pings.ts';
import { hideThirdPersonAvatar, updateThirdPersonAvatar } from './third-person-avatar.ts';
import { updateGrenades } from './grenades.ts';

function updateMp(dt: number): void {
  // network time never pauses: remote avatars and pose sending run even while ESC is held.
  // Only the local player's own input is frozen (mouse released, dead, or match over).
  let localSprinting = false;
  if (input.pointerLocked && !isLocalDead()) {
    const { moving, sprinting } = updatePlayer(dt);
    localSprinting = sprinting;
    updateWeapon(dt, moving, sprinting);
    updateThirdPersonAvatar(dt, moving, sprinting);
    updateArmor(dt);
  } else if (isLocalDead()) {
    hideThirdPersonAvatar();
  }
  updateImpacts(dt);
  updateGlass(dt);
  updateGrenades(dt);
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
    hideThirdPersonAvatar();
    // Keep the world live while the death camera finds the killer; freeze it once the
    // reveal is over and the menu is up.
    if (!isDeathCamComplete()) {
      updateGrenades(dt);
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
  updateThirdPersonAvatar(dt, moving, sprinting);
  updateImpacts(dt);
  updateGlass(dt);
  updateGrenades(dt);
  updateEnemies(dt);
  updateCorpses(dt);
  updateArmor(dt);
  updateWeaponPickupPrompt(!game.gameOver);
  updateHUD();
  updateMinimap();
}
