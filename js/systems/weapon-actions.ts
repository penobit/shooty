import { getWeaponDefinition } from '../weapons/equipped.ts';
import { player } from '../entities/player.ts';
import { sounds } from '../audio/sounds.ts';
import { createMagAmmo, createWeaponState, game, getEquippedWeapon } from '../state.ts';
import type { WeaponKey } from '../weapons/definitions.ts';
import { loadoutWeapons } from '../weapons/loadout.ts';
import {
  type DroppedWeapon,
  type FirearmLoadout,
  type WeaponSlot,
  type WeaponSlots,
} from '../weapons/inventory.ts';
import { updateHUD } from '../ui/hud.ts';
import {
  finishWeaponHandSwitch,
  gunGroup,
  setActiveWeaponModel,
} from '../models/weapons/viewmodel.ts';
import { isUsingArmor, cancelArmorUse } from './armor.ts';
import { cancelWeaponInspect } from './weapon-inspect.ts';
import { input } from './input.ts';

export const SWITCH_TIME = 1.1;
export const SWITCH_SWAP_TIME = 0.4;
export const SWITCH_SHOW_TIME = 0.8;

// Q toggles between two weapons: primary <-> secondary, falling back to the knife
// when the other firearm slot is empty (and back to a firearm from the knife).
function nextWeapon(active: WeaponKey | null): WeaponKey | null {
  const [secondary, primary] = game.weaponSlots;
  if (active === 'knife' || !active) return primary ?? secondary;
  const other = active === primary ? secondary : primary;
  return other ?? 'knife';
}

export function switchWeapon(key?: WeaponKey): void {
  if (game.gameOver || game.weapon.switching) return;
  const active = getEquippedWeapon();
  const usingArmor = isUsingArmor();
  const target = key ?? (usingArmor ? active : nextWeapon(active));
  if (!target || (target !== 'knife' && !game.weaponSlots.includes(target))) return;
  if (target === active) {
    if (usingArmor) {
      cancelArmorUse();
      cancelWeaponInspect();
      animateDraw();
    }
    return;
  }
  applyWeaponInventory(game.weaponSlots, target);
}

export function switchWeaponSlot(slot: WeaponSlot): void {
  const key = game.weaponSlots[slot];
  if (key) switchWeapon(key);
}

// Re-arms the player with the active loadout (game.loadout) or an explicit slot pair
// (e.g. the host-assigned multiplayer spawn loadout).
export function resetWeaponLoadout(loadout: FirearmLoadout = loadoutWeapons(game.loadout)): void {
  cancelWeaponInspect();
  finishWeaponHandSwitch();
  game.weaponSlots = [...loadout];
  game.weaponCustomizations = {};
  if (game.loadout.secondary === loadout[0] && game.loadout.customization?.secondary)
    game.weaponCustomizations[loadout[0]] = { ...game.loadout.customization.secondary };
  if (game.loadout.primary === loadout[1] && game.loadout.customization?.primary)
    game.weaponCustomizations[loadout[1]] = { ...game.loadout.customization.primary };
  game.currentWeaponKey = loadout[1];
  game.magAmmo = createMagAmmo();
  for (const key of loadout) game.magAmmo[key] = getWeaponDefinition(key).magSize;
  Object.assign(game.weapon, createWeaponState(game.currentWeaponKey));
  game.weapon.ammo = game.magAmmo[game.currentWeaponKey];
  setActiveWeaponModel(game.currentWeaponKey);
  gunGroup.visible = true;
}

export function applyWeaponInventory(
  slots: WeaponSlots,
  equipped: WeaponKey | null,
  pickup?: Pick<DroppedWeapon, 'weapon' | 'ammo' | 'customization'>,
): void {
  const previous = getEquippedWeapon();
  if (previous) game.magAmmo[previous] = game.weapon.ammo;
  game.weaponSlots = [...slots];
  if (pickup) {
    game.magAmmo[pickup.weapon] = pickup.ammo;
    if (pickup.customization)
      game.weaponCustomizations[pickup.weapon] = { ...pickup.customization };
    else delete game.weaponCustomizations[pickup.weapon];
  }
  if (equipped === previous && (!pickup || pickup.weapon !== equipped)) return;

  cancelArmorUse();
  cancelWeaponInspect();
  const cooldown = game.weapon.shootCooldown;
  Object.assign(game.weapon, createWeaponState(equipped ?? game.currentWeaponKey));
  game.weapon.shootCooldown = Math.max(0, cooldown);
  if (equipped) {
    game.currentWeaponKey = equipped;
    game.weapon.ammo = game.magAmmo[equipped];
    if (!previous) setActiveWeaponModel(equipped);
    animateDraw();
  } else {
    input.adsHeld = false;
    gunGroup.visible = false;
    game.weapon.ammo = 0;
    updateHUD();
  }
}

function animateDraw(): void {
  input.adsHeld = false;
  sounds.switchWeapon();
  game.weapon.switching = true;
  game.weapon.switchTimer = SWITCH_TIME;
  game.weapon.switchSwapped = false;
  game.weapon.boltSoundPlayed = false;
  updateHUD();
}

export function startReload(cycleBolt = true): void {
  const equipped = getEquippedWeapon();
  if (!equipped || equipped === 'knife') return;
  cancelWeaponInspect();
  game.weapon.reloadBolt = cycleBolt;
  // no reload while applying armor: the request is kept pending (reloadOnRelease)
  // so the auto-reload path retries it once the action ends
  // Same for vaulting/climbing: the hands are busy until the move ends.
  if (isUsingArmor() || player.traversal !== null) {
    game.weapon.reloadOnRelease = true;
    return;
  }
  game.weapon.reloading = true;
  game.weapon.reloadOnRelease = false;
  game.weapon.reloadTimer = getWeaponDefinition(game.currentWeaponKey).reloadTime;
  game.weapon.boltSoundPlayed = false;
  sounds.reloadStart();
}
