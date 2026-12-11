import { player } from '../entities/player.ts';
import { sounds } from '../audio/sounds.ts';
import { createMagAmmo, createWeaponState, game, getEquippedWeapon } from '../state.ts';
import { WEAPONS, KITS } from '../weapons/definitions.ts';
import type { WeaponKey } from '../weapons/definitions.ts';
import {
  BUY_WINDOW_MS,
  getWeaponSlot,
  type DroppedWeapon,
  type FirearmLoadout,
  type WeaponSlot,
  type WeaponSlots,
} from '../weapons/inventory.ts';
import type { FirearmKey } from '../weapons/catalog.ts';
import { canKitBuyWeapon } from '../weapons/kits.ts';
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

let buyUntil = 0;

export function beginBuyWindow(): void {
  buyUntil = performance.now() + BUY_WINDOW_MS;
}

export function getBuySeconds(): number {
  return game.started && !game.gameOver
    ? Math.max(0, Math.ceil((buyUntil - performance.now()) / 1000))
    : 0;
}

export function buySoloWeapon(weapon: FirearmKey): boolean {
  if (game.mode !== 'solo' || getBuySeconds() === 0 || !canKitBuyWeapon(game.kit, weapon))
    return false;
  const slots: WeaponSlots = [...game.weaponSlots];
  slots[getWeaponSlot(weapon)] = weapon;
  applyWeaponInventory(slots, weapon, { weapon, ammo: WEAPONS[weapon].magSize });
  return true;
}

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

export function resetWeaponLoadout(loadout: FirearmLoadout = KITS[game.kit].weapons): void {
  cancelWeaponInspect();
  finishWeaponHandSwitch();
  game.weaponSlots = [...loadout];
  game.currentWeaponKey = loadout[1];
  game.magAmmo = createMagAmmo();
  Object.assign(game.weapon, createWeaponState(game.currentWeaponKey));
  setActiveWeaponModel(game.currentWeaponKey);
  gunGroup.visible = true;
}

export function applyWeaponInventory(
  slots: WeaponSlots,
  equipped: WeaponKey | null,
  pickup?: Pick<DroppedWeapon, 'weapon' | 'ammo'>,
): void {
  const previous = getEquippedWeapon();
  if (previous) game.magAmmo[previous] = game.weapon.ammo;
  game.weaponSlots = [...slots];
  if (pickup) game.magAmmo[pickup.weapon] = pickup.ammo;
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
  game.weapon.reloadTimer = WEAPONS[game.currentWeaponKey].reloadTime;
  game.weapon.boltSoundPlayed = false;
  sounds.reloadStart();
}
