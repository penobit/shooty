import { getWeaponDefinition } from '../weapons/equipped.ts';
import { player } from '../entities/player.ts';
import { game, getEquippedWeapon } from '../state.ts';
import { switchWeapon, switchWeaponSlot, startReload } from './weapon-actions.ts';
import { startWeaponInspect, cancelWeaponInspect } from './weapon-inspect.ts';
import {
  getTargetedWeaponDrop,
  handleSoloWeaponDrop,
  handleSoloWeaponInteract,
  updateWeaponPickupPrompt,
} from './weapon-drops.ts';
import {
  isLocalDead,
  isMultiplayerWeaponActionPending,
  mpInteractWithDroppedWeapon,
  cycleVoiceChat,
  mpExecute,
} from './mp-game.ts';
import { getExecutionType } from '../settings/execution.ts';
import { trySoloExecution } from './execution.ts';
import { msgEl, showMenu, flashMessage } from '../ui/hud.ts';
import { useArmor } from './armor.ts';
import { camera } from '../core/scene.ts';
import { getAds, HIP_FOV, supportsAds } from './ads.ts';
import { hideSlideLegs } from '../models/slide-legs.ts';
import { gunGroup, toggleWeaponHand } from '../models/weapons/viewmodel.ts';
import { pingAtCrosshair } from './pings.ts';
import { isThirdPerson, toggleViewMode } from './view-mode.ts';
import { toggleThirdPersonShoulder } from './third-person-camera.ts';
import { isLocalDowned } from './downed-state.ts';
import { beginHoldAction, endHoldAction, isHoldActionActive } from './hold-action.ts';
import { consumeLoadoutUnlock, isLoadoutPickerOpen, openRespawnLoadout } from './loadout-window.ts';
import { consumeTouchSniperShot } from './touch-shot.ts';
import { cancelGrenadeThrow, prepareGrenade, throwGrenade } from './grenades.ts';
import { interactGrenadeDrop } from './grenade-drops.ts';

export interface InputState {
  keys: Record<string, boolean>;
  mouseDown: boolean;
  secondaryDown: boolean;
  adsHeld: boolean;
  pointerLocked: boolean;
  crouchPressed: boolean;
  pronePressed: boolean;
  jumpBlockedUntilRelease: boolean;
}

export const input: InputState = {
  keys: {},
  mouseDown: false,
  secondaryDown: false,
  adsHeld: false,
  pointerLocked: false,
  crouchPressed: false,
  pronePressed: false,
  jumpBlockedUntilRelease: false,
};

// right mouse button is hold-to-aim; the browser context menu is suppressed
document.addEventListener('contextmenu', (e: MouseEvent): void => e.preventDefault());

document.addEventListener('keydown', (e: KeyboardEvent): void => {
  if (!e.repeat && e.code === 'KeyK' && input.pointerLocked && game.started && game.mode === 'mp') {
    cycleVoiceChat();
  }
  input.keys[e.key.toLowerCase()] = true;
  if (e.key === 'Shift') input.keys['shift'] = true;
  if (!e.repeat && e.key.toLowerCase() === 'c') input.crouchPressed = true;
  if (!e.repeat && (e.key === 'Control' || e.key === 'ControlLeft' || e.key === 'ControlRight'))
    input.pronePressed = true;
  if (e.key === ' ') e.preventDefault();
});

document.addEventListener('keyup', (e: KeyboardEvent): void => {
  input.keys[e.key.toLowerCase()] = false;
  if (e.key === 'Shift') input.keys['shift'] = false;
  if (e.key === ' ') input.jumpBlockedUntilRelease = false;
  // Releasing F cancels a revive / plant / defuse hold (systems/hold-action.ts).
  if (e.code === 'KeyF') endHoldAction();
  if (input.pointerLocked && game.started && !game.gameOver) {
    if (e.code === 'KeyE') throwGrenade('explosive');
    if (e.code === 'KeyT') throwGrenade(game.loadout.grenade ?? 'flash');
  }
});

// The held state of both buttons is derived from the event's `buttons` bitmask on every
// mouse event (1 = left, 2 = right), so pressing/releasing one button can never
// drop the other (e.g. firing with the left button must not cancel a held aim).
function syncButtons(e: MouseEvent): void {
  const equipped = getEquippedWeapon();
  const canAim = supportsAds(equipped);
  if (
    e.type === 'mousedown' &&
    (e.button === 0 || (e.button === 2 && (canAim || equipped === 'knife')))
  ) {
    cancelWeaponInspect();
  }
  input.mouseDown = (e.buttons & 1) !== 0;
  const adsDown = (e.buttons & 2) !== 0;
  input.secondaryDown = adsDown;
  if (!adsDown) input.adsHeld = false;
  else if (
    input.pointerLocked &&
    !game.gameOver &&
    canAim &&
    !input.adsHeld &&
    e.type === 'mousedown' &&
    e.button === 2
  )
    input.adsHeld = true;
}
document.addEventListener('mousedown', syncButtons);
document.addEventListener('mousedown', (e: MouseEvent): void => {
  if (e.button !== 1 || !input.pointerLocked || !game.started || game.gameOver || isLocalDead())
    return;
  e.preventDefault();
  pingAtCrosshair();
});
document.addEventListener('mouseup', syncButtons);

export function lookBy(movementX: number, movementY: number): void {
  if (!input.pointerLocked) return;
  // mouse look slows down while aiming
  const a = getAds();
  const weapon = getWeaponDefinition(game.currentWeaponKey);
  // Match mouse movement to the current zoom: a smaller FOV magnifies the same
  // camera rotation on screen, so reduce sensitivity proportionally while ADS.
  const zoomScale = Math.tan((camera.fov * Math.PI) / 360) / Math.tan((HIP_FOV * Math.PI) / 360);
  const adsScale = 1 - (1 - weapon.adsSensMul * zoomScale) * a;
  const sens = 0.0022 * adsScale;
  player.yaw -= movementX * sens;
  player.pitch -= movementY * sens;
  player.pitch = Math.max(-Math.PI / 2 + 0.05, Math.min(Math.PI / 2 - 0.05, player.pitch));
}
document.addEventListener('mousemove', (e: MouseEvent): void => lookBy(e.movementX, e.movementY));

// Weapon switching / reload
document.addEventListener('keydown', (e: KeyboardEvent): void => {
  if (!input.pointerLocked || !game.started || game.gameOver || isLocalDead()) return;
  if (e.code === 'KeyZ') {
    if (!e.repeat) {
      if (toggleViewMode()) {
        // Keep the viewmodel and the third-person body from overlapping for a frame.
        gunGroup.visible = !isThirdPerson();
        if (isThirdPerson()) hideSlideLegs();
      } else {
        flashMessage('CAMERA LOCKED BY ROOM');
      }
    }
    return;
  }
  if (e.code === 'KeyX') {
    if (!e.repeat && isThirdPerson()) toggleThirdPersonShoulder();
    return;
  }
  if (e.code === 'KeyH') {
    if (!e.repeat) toggleWeaponHand();
    return;
  }
  if (e.code === 'KeyF') {
    if (!e.repeat) {
      // Hold F: revive / plant / defuse take priority over a weapon pickup tap.
      if (isLocalDowned() || beginHoldAction()) return;
      if (game.mode === 'mp') {
        if (interactGrenadeDrop()) return;
        const target = getTargetedWeaponDrop();
        if (target) mpInteractWithDroppedWeapon(target.id);
      } else handleSoloWeaponInteract();
    }
    return;
  }
  // Downed or busy with a hold action: no pickups, drops, switching, reloads, plates or inspect.
  if (isLocalDowned() || isHoldActionActive()) return;
  if (!e.repeat && e.code === 'KeyV') {
    if (game.mode === 'mp') mpExecute(getExecutionType());
    else trySoloExecution();
    return;
  }
  if (!e.repeat && (e.code === 'KeyE' || e.code === 'KeyT')) {
    prepareGrenade(e.code === 'KeyE' ? 'explosive' : (game.loadout.grenade ?? 'flash'));
    return;
  }
  if (e.code === 'KeyG') {
    if (!e.repeat) {
      if (game.mode === 'mp') mpInteractWithDroppedWeapon(null);
      else handleSoloWeaponDrop();
    }
    return;
  }
  if (isMultiplayerWeaponActionPending()) return;
  if (!e.repeat && e.code === 'KeyL') {
    if (game.mode === 'mp' && openRespawnLoadout()) {
      input.keys = {};
      input.mouseDown = false;
      input.secondaryDown = false;
      input.adsHeld = false;
      return;
    }
  }
  if (!e.repeat && e.code === 'KeyI') startWeaponInspect();
  const k = e.key.toLowerCase();
  if (k === 'q') switchWeapon();
  if (k === '1') switchWeaponSlot(1);
  if (k === '2') switchWeaponSlot(0);
  if (k === '3') switchWeapon('knife');
  if (k === '4') useArmor();
  const equipped = getEquippedWeapon();
  if (
    k === 'r' &&
    equipped &&
    !game.weapon.reloading &&
    !game.weapon.switching &&
    game.weapon.ammo < getWeaponDefinition(equipped).magSize
  ) {
    startReload();
  }
  // a switch or reload cancels aiming
  if (game.weapon.switching || game.weapon.reloading) input.adsHeld = false;
});

function updateControl(locked: boolean): void {
  input.pointerLocked = locked;
  if (input.pointerLocked) msgEl.classList.add('hidden');
  else {
    consumeTouchSniperShot();
    input.keys = {};
    input.mouseDown = false;
    input.adsHeld = false;
    input.secondaryDown = false;
    cancelWeaponInspect();
    cancelGrenadeThrow();
    updateWeaponPickupPrompt(false);
    endHoldAction();
    hideSlideLegs();
    if (!game.gameOver && !consumeLoadoutUnlock()) showMenu();
  }
}
document.addEventListener('pointerlockchange', (): void => {
  updateControl(document.pointerLockElement === document.body);
});
window.addEventListener('touch-control', (event: Event): void => {
  updateControl((event as CustomEvent<boolean>).detail);
});

window.addEventListener('loadout:resume-failed', () => {
  if (!game.gameOver && !input.pointerLocked && !isLoadoutPickerOpen()) showMenu();
});
