import { requestGameControl, exitGameControl } from './touch-session.ts';
import * as THREE from 'three';
import { player } from '../entities/player.ts';
import { applyStoredLoadout, game, getEquippedWeapon } from '../state.ts';
import { clearCorpses, updateCorpses } from './corpses.ts';
import { updateImpacts } from './projectiles.ts';
import { updateGlass } from '../entities/glass.ts';
import { input } from './input.ts';
import { startDeathCam, updateDeathCam, resetDeathCam, isDeathCamComplete } from './death-cam.ts';
import { spawnEnemies } from '../entities/enemies.ts';
import { clearPings } from './pings.ts';
import { clearImpacts } from '../entities/impacts.ts';
import { updateHUD, msgEl, showMenu } from '../ui/hud.ts';
import { resetArmor, cancelArmorUse } from './armor.ts';
import { applyMap } from '../world/map.ts';
import { hideSlideLegs } from '../models/slide-legs.ts';
import { resetWeaponLoadout } from './weapon-actions.ts';
import { clearDroppedWeapons, dropSoloDeathWeapon } from './weapon-drops.ts';
import { resetViewModeForSolo } from './view-mode.ts';
import { resetMovementState } from './movement-physics.ts';
import { resetThirdPersonCamera, resetThirdPersonShoulder } from './third-person-camera.ts';
import { resetLocalVitals } from './player-vitals.ts';
import { resetVitalsEffects, setLocalDownedVisual } from '../ui/vitals-overlay.ts';
import { START_PLATES } from '../net/protocol.ts';
import { cancelGrenadeThrow, resetGrenades } from './grenades.ts';
import { cancelExecutionPresentation } from './execution-coordinator.ts';

const DEATH_MENU_DELAY = 5; // safety stop if the death camera never completes
let deathTimer = -1; // < 0 when not dying

export function endGame(killerPosition?: THREE.Vector3, killerName?: string): void {
  if (game.gameOver) return;
  cancelArmorUse();
  cancelGrenadeThrow();
  hideSlideLegs();
  input.mouseDown = false;
  input.secondaryDown = false;
  input.adsHeld = false;
  const weapon = getEquippedWeapon();
  if (weapon && weapon !== 'knife') {
    const { x, y, z } = player.pos;
    const build = game.weaponCustomizations?.[weapon];
    if (build)
      dropSoloDeathWeapon(
        weapon,
        game.weapon.ammo,
        x,
        y - player.stanceHeight,
        z,
        player.yaw,
        undefined,
        build,
      );
    else dropSoloDeathWeapon(weapon, game.weapon.ammo, x, y - player.stanceHeight, z, player.yaw);
  }
  resetVitalsEffects(); // the death camera shows the world in normal colour
  game.gameOver = true; // freezes input / shooting; update.ts keeps running the death sequence
  deathTimer = 0;
  startDeathCam(killerPosition, killerName);
}

// Per frame while game.gameOver in solo mode: the player falls, the camera detaches and
// finds the killer, then the menu shows.
export function updateDeathSequence(dt: number): void {
  if (deathTimer < 0) return;
  updateDeathCam(dt);
  updateCorpses(dt);
  updateImpacts(dt);
  updateGlass(dt);
  deathTimer += dt;
  if (isDeathCamComplete() || deathTimer >= DEATH_MENU_DELAY) {
    deathTimer = -1;
    exitGameControl();
    showMenu();
  }
}

export function resetGame(): void {
  cancelExecutionPresentation();
  deathTimer = -1;
  resetDeathCam();
  hideSlideLegs();
  clearDroppedWeapons();
  applyMap();
  player.pos.set(0, 1.6, 0);
  player.stance = 'standing';
  player.stanceHeight = 1.6;
  player.sliding = false;
  player.slideTimer = 0;
  player.slideCooldown = 0;
  player.slideDirection.set(0, 0, -1);
  player.velX = 0;
  player.velZ = 0;
  player.velY = 0;
  resetMovementState();
  player.traversal = null;
  resetThirdPersonCamera();
  resetThirdPersonShoulder();
  player.onGround = true;
  player.yaw = 0;
  player.pitch = 0;
  resetLocalVitals();
  setLocalDownedVisual(false);
  resetVitalsEffects();

  // A new run spawns with the loadout currently saved in the menus.
  applyStoredLoadout();
  resetGrenades();
  resetWeaponLoadout();

  clearImpacts();
  resetArmor();

  game.score = 0;
  game.armor = START_PLATES;
  game.gameOver = false;
  clearCorpses();
  spawnEnemies();
  updateHUD();
}

export function startGame(): void {
  clearPings();
  resetViewModeForSolo();
  game.started = true;
  resetGame();
  msgEl.classList.add('hidden');
  void requestGameControl();
}

// Menu button: START / PLAY AGAIN begin a fresh run, RESUME just re-locks the mouse
msgEl.addEventListener('click', (e: MouseEvent) => {
  if ((e.target as Element).closest('#quitBtn')) {
    clearDroppedWeapons();
    clearPings();
    game.started = false;
    game.gameOver = false;
    showMenu();
    return;
  }
  if (!(e.target as Element).closest('#menuBtn')) return;
  if (game.mode === 'mp') {
    // multiplayer: the button only re-locks the mouse (the UI module owns leaving / the end screen)
    if (!game.gameOver) void requestGameControl();
    return;
  }
  if (!game.started || game.gameOver) startGame();
  else void requestGameControl();
});

// R restarts after game over
document.addEventListener('keydown', (e: KeyboardEvent) => {
  if ((e.key === 'r' || e.key === 'R') && game.gameOver && game.mode === 'solo') startGame();
});
