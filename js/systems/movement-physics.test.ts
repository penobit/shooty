import { describe, expect, it } from 'vitest';
import {
  AIR_ACCEL,
  COYOTE_TIME,
  JUMP_BUFFER_TIME,
  accelerateToward,
  airAccelerate,
  applyFriction,
  applyLanding,
  createLandingState,
  groundAccelRate,
  landingSpeedScale,
  tickJumpTimers,
  updateLanding,
  updateSlideVelocity,
} from './movement-physics.ts';

describe('movement physics', () => {
  it('ramps up toward the target speed without overshooting', () => {
    const v = { x: 0, z: 0 };
    accelerateToward(v, 5, 0, 12, 0.05);
    const first = v.x;
    expect(first).toBeGreaterThan(0);
    expect(first).toBeLessThan(5);
    for (let i = 0; i < 100; i++) accelerateToward(v, 5, 0, 12, 0.05);
    expect(v.x).toBeCloseTo(5, 3);
  });

  it('ramps sprint slower than walk', () => {
    expect(groundAccelRate(true)).toBeLessThan(groundAccelRate(false));
  });

  it('friction brings the player to a full stop', () => {
    const v = { x: 3, z: 4 };
    applyFriction(v, 9, 1.5, 0.1);
    expect(Math.hypot(v.x, v.z)).toBeLessThan(5);
    for (let i = 0; i < 30; i++) applyFriction(v, 9, 1.5, 0.1);
    expect(v).toEqual({ x: 0, z: 0 });
  });

  it('air control is limited and keeps momentum', () => {
    const v = { x: 0, z: -8 };
    airAccelerate(v, 1, 0, 5, AIR_ACCEL, 0.1);
    expect(v.x).toBeCloseTo(AIR_ACCEL * 0.1);
    expect(v.z).toBe(-8);
    // Already faster than wish speed along the wish direction: unchanged.
    const fast = { x: 0, z: -8 };
    airAccelerate(fast, 0, -1, 5, AIR_ACCEL, 0.1);
    expect(fast.z).toBe(-8);
  });

  it('coyote time lasts briefly after leaving the ground', () => {
    const t = { coyote: 0, buffer: 0 };
    tickJumpTimers(t, true, false, 0.016);
    expect(t.coyote).toBe(COYOTE_TIME);
    tickJumpTimers(t, false, false, 0.06);
    expect(t.coyote).toBeGreaterThan(0);
    tickJumpTimers(t, false, false, 0.06);
    expect(t.coyote).toBe(0);
  });

  it('jump buffer is armed by a press and expires', () => {
    const t = { coyote: 0, buffer: 0 };
    tickJumpTimers(t, false, true, 0.016);
    expect(t.buffer).toBe(JUMP_BUFFER_TIME);
    tickJumpTimers(t, false, false, 0.1);
    expect(t.buffer).toBeGreaterThan(0);
    tickJumpTimers(t, false, false, 0.1);
    expect(t.buffer).toBe(0);
  });

  it('slide decays speed and can be steered', () => {
    const v = { x: 0, z: -10 };
    const s1 = updateSlideVelocity(v, 1, 0, 0.1);
    expect(s1).toBeLessThan(10);
    expect(v.x).toBeGreaterThan(0);
    let speed = s1;
    for (let i = 0; i < 10; i++) speed = updateSlideVelocity(v, 0, 0, 0.1);
    expect(speed).toBeLessThan(s1 * 0.5);
  });

  it('soft landings do nothing and hard landings dip then recover', () => {
    const soft = createLandingState();
    expect(applyLanding(soft, 5)).toBe(1);
    expect(soft.offset).toBe(0);

    const hard = createLandingState();
    const scale = applyLanding(hard, 15);
    expect(scale).toBeLessThan(1);
    expect(hard.offset).toBeLessThan(0);
    expect(landingSpeedScale(hard)).toBeLessThan(1);
    for (let i = 0; i < 120; i++) updateLanding(hard, 1 / 60);
    expect(hard.offset).toBe(0);
    expect(landingSpeedScale(hard)).toBe(1);
  });
});
