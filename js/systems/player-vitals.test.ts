import { beforeEach, describe, expect, it } from 'vitest';
import { MAX_ARMOR_HP, MAX_HP, REGEN_DELAY_MS, REGEN_PER_SEC } from '../net/protocol.ts';
import { player } from '../entities/player.ts';
import {
  damageLocalPlayer,
  getLastLocalDamageAt,
  noteLocalDamage,
  resetLocalVitals,
  setLocalVitals,
  updateLocalRegen,
} from './player-vitals.ts';

describe('local player vitals', () => {
  beforeEach(() => {
    resetLocalVitals();
  });

  it('resets to full hp and armor', () => {
    player.hp = 3;
    player.armor = 0;
    resetLocalVitals();
    expect(player.hp).toBe(MAX_HP);
    expect(player.armor).toBe(MAX_ARMOR_HP);
    expect(getLastLocalDamageAt()).toBe(-Infinity);
  });

  it('routes damage through armor and records the hit time', () => {
    player.armor = 20;
    const r = damageLocalPlayer(50, 1000);
    expect(r.armorBroke).toBe(true);
    expect(player.armor).toBe(0);
    expect(player.hp).toBe(MAX_HP - 30);
    expect(getLastLocalDamageAt()).toBe(1000);
    damageLocalPlayer(0, 5000);
    expect(getLastLocalDamageAt()).toBe(1000);
  });

  it('regenerates hp only after the delay without damage', () => {
    player.armor = 0;
    damageLocalPlayer(40, 0);
    updateLocalRegen(1, REGEN_DELAY_MS - 100);
    expect(player.hp).toBe(60);
    updateLocalRegen(1, REGEN_DELAY_MS + 5000);
    expect(player.hp).toBeCloseTo(60 + REGEN_PER_SEC);
    noteLocalDamage(10_000);
    updateLocalRegen(1, 10_500);
    expect(player.hp).toBeCloseTo(60 + REGEN_PER_SEC);
  });

  it('applies host vitals clamped to the local maxima', () => {
    setLocalVitals(55, 30);
    expect(player.hp).toBe(55);
    expect(player.armor).toBe(30);
    setLocalVitals(500, -5);
    expect(player.hp).toBe(MAX_HP);
    expect(player.armor).toBe(0);
    setLocalVitals(Number.NaN, 10);
    expect(player.hp).toBe(MAX_HP);
    expect(player.armor).toBe(10);
  });
});
