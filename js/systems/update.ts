import { game } from '../state.ts';
import { input } from './input.ts';
import { updatePlayer } from './player-update.ts';
import { updateWeapon } from './weapon-update.ts';
import { updateImpacts } from './projectiles.ts';
import { updateGlass } from '../entities/glass.ts';
import { updateCorpses } from './corpses.ts';
import { updateEnemies } from './enemy-ai.ts';
import { updateHitReactions } from './hit-reactions.ts';
import { updateHUD } from '../ui/hud.ts';
import { updateMinimap } from '../ui/minimap.ts';
import { updateArmor } from './armor.ts';
import { updateLocalRegen } from './player-vitals.ts';
import { updateDeathSequence } from './game-flow.ts';
import { isDeathCamComplete } from './death-cam.ts';
import {
  updateMultiplayer,
  isLocalDead,
  isRoundFrozen,
  flushMatchEndAfterExecution,
} from './mp-game.ts';
import {
  updateSoloWeaponDrops,
  updateWeaponDropVisuals,
  updateWeaponPickupPrompt,
} from './weapon-drops.ts';
import { cancelWeaponInspect } from './weapon-inspect.ts';
import { updatePings } from './pings.ts';
import { hideThirdPersonAvatar, updateThirdPersonAvatar } from './third-person-avatar.ts';
import { updateGrenades } from './grenades.ts';
import { updateGrenadeDrops } from './grenade-drops.ts';
import {
  getLocalExecutionActor,
  isExecutionPresentationActive,
  updateExecutionPresentation,
  cancelExecutionPresentation,
  poseSoloExecutionTarget,
} from './execution-coordinator.ts';

// Bomb pre-round countdown: the player may look around and switch weapons, but movement,
// jumping, stance changes and firing are held back until the round goes live.
function updateFrozenPlayer(dt: number): ReturnType<typeof updatePlayer> {
  const keys = input.keys;
  input.keys = {};
  input.mouseDown = false;
  input.crouchPressed = false;
  input.pronePressed = false;
  try {
    return updatePlayer(dt);
  } finally {
    input.keys = keys;
  }
}

function updateMp(dt: number): void {
  // network time never pauses: remote avatars and pose sending run even while ESC is held.
  // Only the local player's own input is frozen (mouse released, dead, or match over).
  let localSprinting = false;
  const executing = getLocalExecutionActor() !== null;
  if (input.pointerLocked && !isLocalDead()) {
    const { moving, sprinting } =
      isRoundFrozen() || executing ? updateFrozenPlayer(dt) : updatePlayer(dt);
    localSprinting = sprinting;
    updateWeapon(dt, moving, sprinting);
    updateThirdPersonAvatar(dt, moving, sprinting);
    updateArmor(dt);
  } else if (isLocalDead()) {
    if (executing) updateThirdPersonAvatar(dt, false, false);
    else hideThirdPersonAvatar();
  } else if (executing) {
    updateThirdPersonAvatar(dt, false, false);
  }
  updateImpacts(dt);
  updateGlass(dt);
  updateGrenades(dt);
  updateMultiplayer(dt, localSprinting);
  updateExecutionPresentation(dt);
  flushMatchEndAfterExecution();
  const isPlaying = input.pointerLocked && !isLocalDead() && !game.gameOver;
  updateWeaponPickupPrompt(isPlaying);
  updateGrenadeDrops(dt, isPlaying && !isRoundFrozen());
  if (!isPlaying) cancelWeaponInspect();
  updateHUD();
  updateMinimap();
}

export function update(dt: number): void {
  updatePings();
  if (!game.started) {
    cancelExecutionPresentation();
    return;
  }
  if (game.mode === 'mp') {
    // after the match ended the world is frozen
    updateWeaponDropVisuals(dt);
    if (!game.gameOver || isExecutionPresentationActive()) updateMp(dt);
    else {
      cancelExecutionPresentation();
      flushMatchEndAfterExecution();
      hideThirdPersonAvatar();
    }
    return;
  }

  // world is frozen on the start screen, after game over, and while the mouse is released (ESC)
  if (game.gameOver) {
    cancelExecutionPresentation();
    cancelWeaponInspect();
    updateWeaponPickupPrompt(false);
    hideThirdPersonAvatar();
    // Keep the world live while the death camera finds the killer; freeze it once the
    // reveal is over and the menu is up.
    if (!isDeathCamComplete()) {
      updateEnemies(dt);
      updateGrenades(dt);
      updateHitReactions(dt);
      updateSoloWeaponDrops(dt);
      updateHUD();
      updateMinimap();
    }
    updateDeathSequence(dt);
    return;
  }
  if (!input.pointerLocked) return;

  if (getLocalExecutionActor()) {
    input.mouseDown = false;
    input.secondaryDown = false;
    input.adsHeld = false;
    updateThirdPersonAvatar(dt, false, false);
    poseSoloExecutionTarget();
    updateExecutionPresentation(dt);
    updateHUD();
    return;
  }

  const { moving, sprinting } = updatePlayer(dt);
  updateSoloWeaponDrops(dt);
  updateWeapon(dt, moving, sprinting);
  updateThirdPersonAvatar(dt, moving, sprinting);
  updateImpacts(dt);
  updateGlass(dt);
  updateGrenades(dt);
  updateEnemies(dt);
  updateHitReactions(dt);
  updateCorpses(dt);
  updateArmor(dt);
  if (!game.gameOver) updateLocalRegen(dt); // solo only: the multiplayer host sends vitals
  updateWeaponPickupPrompt(!game.gameOver);
  updateHUD();
  updateMinimap();
}
