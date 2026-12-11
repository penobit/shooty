// Pure movement math for the player controller. No game state is touched here
// so every piece can be unit tested in isolation.

export interface Vec2 {
  x: number;
  z: number;
}

export const GROUND_ACCEL_WALK = 12;
export const GROUND_ACCEL_SPRINT = 8;
export const GROUND_FRICTION = 9;
export const GROUND_STOP_SPEED = 1.5;
export const AIR_ACCEL = 8;
export const TERMINAL_VELOCITY = -40;
export const COYOTE_TIME = 0.1;
export const JUMP_BUFFER_TIME = 0.12;
export const SLIDE_BOOST = 1.2;
export const SLIDE_DECAY_RATE = 1.8;
export const SLIDE_STEER = 1.6;
export const SLIDE_MIN_SPEED_FRACTION = 0.5;
export const SOFT_LANDING_SPEED = 6;
export const HARD_LANDING_SPEED = 9;
export const MAX_LANDING_DIP = 0.28;
export const LANDING_SLOW_TIME = 0.3;

/** Exponentially approach a target velocity. Mutates and returns `vel`. */
export function accelerateToward(
  vel: Vec2,
  targetX: number,
  targetZ: number,
  rate: number,
  dt: number,
): Vec2 {
  const k = 1 - Math.exp(-rate * dt);
  vel.x += (targetX - vel.x) * k;
  vel.z += (targetZ - vel.z) * k;
  return vel;
}

/** Quake-style ground friction: the speed drop is proportional to max(speed, stopSpeed). */
export function applyFriction(vel: Vec2, friction: number, stopSpeed: number, dt: number): Vec2 {
  const speed = Math.hypot(vel.x, vel.z);
  if (speed < 1e-6) {
    vel.x = 0;
    vel.z = 0;
    return vel;
  }
  const drop = Math.max(speed, stopSpeed) * friction * dt;
  const scale = Math.max(0, speed - drop) / speed;
  vel.x *= scale;
  vel.z *= scale;
  return vel;
}

/**
 * Limited air control: only adds speed along the wish direction until the
 * velocity projected onto it reaches `wishSpeed`. Momentum above that is kept.
 */
export function airAccelerate(
  vel: Vec2,
  wishX: number,
  wishZ: number,
  wishSpeed: number,
  accel: number,
  dt: number,
): Vec2 {
  const len = Math.hypot(wishX, wishZ);
  if (len < 1e-6) return vel;
  const dx = wishX / len;
  const dz = wishZ / len;
  const current = vel.x * dx + vel.z * dz;
  const add = wishSpeed - current;
  if (add <= 0) return vel;
  const gain = Math.min(accel * dt, add);
  vel.x += dx * gain;
  vel.z += dz * gain;
  return vel;
}

/** Ground acceleration rate; sprinting ramps up slower than walking. */
export function groundAccelRate(sprinting: boolean): number {
  return sprinting ? GROUND_ACCEL_SPRINT : GROUND_ACCEL_WALK;
}

export interface JumpTimers {
  coyote: number;
  buffer: number;
}

/**
 * Advance coyote and buffer timers by one frame.
 * `pressed` is a fresh jump press this frame (already filtered for jump blocking).
 */
export function tickJumpTimers(
  timers: JumpTimers,
  onGround: boolean,
  pressed: boolean,
  dt: number,
): JumpTimers {
  timers.coyote = onGround ? COYOTE_TIME : Math.max(0, timers.coyote - dt);
  timers.buffer = pressed ? JUMP_BUFFER_TIME : Math.max(0, timers.buffer - dt);
  return timers;
}

export interface LandingState {
  /** Vertical camera offset in metres (negative is down). */
  offset: number;
  velocity: number;
  /** Seconds of reduced speed remaining. */
  slowTimer: number;
  /** Strength of the speed penalty (0..1) when the timer started. */
  slowAmount: number;
}

export function createLandingState(): LandingState {
  return { offset: 0, velocity: 0, slowTimer: 0, slowAmount: 0 };
}

export function resetLandingState(state: LandingState): void {
  state.offset = 0;
  state.velocity = 0;
  state.slowTimer = 0;
  state.slowAmount = 0;
}

/** Registers a landing at downward `impact` speed (positive m/s). Returns speed scale to apply now. */
export function applyLanding(state: LandingState, impact: number): number {
  if (impact <= SOFT_LANDING_SPEED) return 1;
  const dip = Math.min(MAX_LANDING_DIP, (impact - SOFT_LANDING_SPEED) * 0.035);
  state.offset = Math.min(state.offset, -dip);
  state.velocity = 0;
  if (impact <= HARD_LANDING_SPEED) return 1;
  const penalty = Math.min(0.4, (impact - HARD_LANDING_SPEED) * 0.04);
  state.slowAmount = penalty;
  state.slowTimer = LANDING_SLOW_TIME;
  return 1 - penalty * 0.5;
}

/** Spring the camera dip back to rest and tick the slow timer. */
export function updateLanding(state: LandingState, dt: number): void {
  state.slowTimer = Math.max(0, state.slowTimer - dt);
  if (state.offset === 0 && state.velocity === 0) return;
  const step = Math.min(dt, 1 / 30);
  state.velocity += (-140 * state.offset - 16 * state.velocity) * step;
  state.offset += state.velocity * step;
  if (Math.abs(state.offset) < 1e-4 && Math.abs(state.velocity) < 1e-3) {
    state.offset = 0;
    state.velocity = 0;
  }
}

/** Current target-speed multiplier from a recent hard landing (1 = no penalty). */
export function landingSpeedScale(state: LandingState): number {
  if (state.slowTimer <= 0) return 1;
  return 1 - state.slowAmount * (state.slowTimer / LANDING_SLOW_TIME);
}

/**
 * Decay slide speed and steer slightly toward the input direction.
 * Mutates `vel`; returns the new speed.
 */
export function updateSlideVelocity(vel: Vec2, steerX: number, steerZ: number, dt: number): number {
  let speed = Math.hypot(vel.x, vel.z);
  if (speed < 1e-6) return 0;
  let dx = vel.x / speed;
  let dz = vel.z / speed;
  const steerLen = Math.hypot(steerX, steerZ);
  if (steerLen > 1e-6) {
    dx += (steerX / steerLen) * SLIDE_STEER * dt;
    dz += (steerZ / steerLen) * SLIDE_STEER * dt;
    const n = Math.hypot(dx, dz);
    dx /= n;
    dz /= n;
  }
  speed *= Math.exp(-SLIDE_DECAY_RATE * dt);
  vel.x = dx * speed;
  vel.z = dz * speed;
  return speed;
}

/** Shared runtime state for the local player's movement (reset on respawn/new game). */
export const movementState = {
  jump: { coyote: 0, buffer: 0 } as JumpTimers,
  landing: createLandingState(),
  jumpWasDown: false,
};

export function resetMovementState(): void {
  movementState.jump.coyote = 0;
  movementState.jump.buffer = 0;
  movementState.jumpWasDown = false;
  resetLandingState(movementState.landing);
}
