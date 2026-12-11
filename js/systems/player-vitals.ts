// Local player's health/armor: the single place solo damage and regen go through. In multiplayer
// the host is authoritative and pushes vitals via setLocalVitals (wired by the multiplayer module).
import { player } from '../entities/player.ts';
import { MAX_ARMOR_HP, MAX_HP } from '../net/protocol.ts';
import { applyDamage, regenerate, type DamageResult } from './vitals.ts';

let lastDamageAt = -Infinity; // performance.now() ms of the last hit taken

// non-finite input keeps the current value
const clamp = (v: number, current: number, max: number): number =>
  Number.isFinite(v) ? Math.min(max, Math.max(0, v)) : current;

/** Applies damage to the local player (armor first, then hp) and restarts the regen delay. */
export function damageLocalPlayer(amount: number, now: number = performance.now()): DamageResult {
  const result = applyDamage({ hp: player.hp, armor: player.armor }, amount);
  player.hp = result.hp;
  player.armor = result.armor;
  if (result.dealt > 0) lastDamageAt = now;
  return result;
}

/** Solo: regenerates hp once REGEN_DELAY_MS passed without damage. */
export function updateLocalRegen(dt: number, now: number = performance.now()): void {
  player.hp = regenerate(player.hp, player.maxHp, now - lastDamageAt, dt * 1000);
}

/** Records a hit (e.g. reported by the multiplayer host) so regen waits again. */
export function noteLocalDamage(now: number = performance.now()): void {
  lastDamageAt = now;
}

/** Time (performance.now() ms) of the last recorded damage; -Infinity if none. */
export function getLastLocalDamageAt(): number {
  return lastDamageAt;
}

/** Fresh life: full hp and full armor. */
export function resetLocalVitals(): void {
  player.maxHp = MAX_HP;
  player.maxArmor = MAX_ARMOR_HP;
  player.hp = MAX_HP;
  player.armor = MAX_ARMOR_HP;
  lastDamageAt = -Infinity;
}

/** Multiplayer: applies the host's authoritative hp/armor (clamped to the local maxima). */
export function setLocalVitals(hp: number, armor: number): void {
  player.hp = clamp(hp, player.hp, player.maxHp);
  player.armor = clamp(armor, player.armor, player.maxArmor);
}
