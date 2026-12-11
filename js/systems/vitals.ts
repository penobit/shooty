// Pure health/armor rules shared by solo, the multiplayer host and the local HUD.
import {
  DOWNED_MAX_HIT,
  MAX_ARMOR_HP,
  PLATE_ARMOR,
  REGEN_DELAY_MS,
  REGEN_PER_SEC,
} from '../net/protocol.ts';

export interface Vitals {
  hp: number;
  armor: number;
}

export interface DamageResult extends Vitals {
  /** Damage actually removed from armor + hp. */
  dealt: number;
  /** Armor went from > 0 to 0 on this hit. */
  armorBroke: boolean;
}

/** Armor soaks damage first; any overflow goes to hp. */
export function applyDamage(v: Vitals, damage: number): DamageResult {
  const amount = Math.max(0, Number.isFinite(damage) ? damage : 0);
  const absorbed = Math.min(v.armor, amount);
  const armor = v.armor - absorbed;
  const hpLoss = Math.min(v.hp, amount - absorbed);
  return {
    hp: v.hp - hpLoss,
    armor,
    dealt: absorbed + hpLoss,
    armorBroke: v.armor > 0 && armor <= 0,
  };
}

/** Damage to a downed player drains the bleed pool, capped per hit so finishing takes several shots. */
export function applyDownedDamage(bleedHp: number, damage: number): number {
  const amount = Math.min(DOWNED_MAX_HIT, Math.max(0, Number.isFinite(damage) ? damage : 0));
  return Math.max(0, bleedHp - amount);
}

/** Health regenerated over `dtMs`, given the time since the last damage. */
export function regenerate(hp: number, maxHp: number, msSinceDamage: number, dtMs: number): number {
  if (hp <= 0 || hp >= maxHp) return hp;
  const regenMs = Math.min(dtMs, msSinceDamage - REGEN_DELAY_MS);
  if (regenMs <= 0) return hp;
  return Math.min(maxHp, hp + (REGEN_PER_SEC * regenMs) / 1000);
}

/** Armor after applying one plate. */
export function applyPlate(armor: number): number {
  return Math.min(MAX_ARMOR_HP, armor + PLATE_ARMOR);
}

/** 0 = healthy colour, 1 = fully black & white. Starts at LOW_HEALTH_FRACTION and below. */
export function desaturation(hpFraction: number, lowFraction: number): number {
  if (hpFraction > lowFraction) return 0;
  return Math.min(1, Math.max(0, 1 - hpFraction / lowFraction) * 0.6 + 0.4);
}

/** 0 = no blood, 1 = maximum blood on the screen edges. Grows with damage taken. */
export function bloodAmount(hpFraction: number): number {
  return Math.min(1, Math.max(0, 1 - hpFraction));
}
