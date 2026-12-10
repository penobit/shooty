// Grenade flight: gravity, bounces off walls/floors/ceilings and rolling friction.
// Pure (the world is injected) and stepped at a fixed rate, so every client in a
// multiplayer match simulates the same throw to the same resting spot.
import { GRENADE_GRAVITY, GRENADE_RADIUS } from '../weapons/grenades.ts';

export const GRENADE_STEP = 1 / 120;
const RESTITUTION = 0.42; // speed kept by a bounce
const BOUNCE_SLIDE = 0.72; // horizontal speed kept when hitting the floor
const ROLL_FRICTION = 6; // m/s^2 while rolling on the floor
const REST_SPEED = 0.9; // a floor bounce slower than this settles

export interface GrenadeWorld {
  isSolid(x: number, y: number, z: number): boolean;
  /** Highest floor surface at or below `y`. */
  groundAt(x: number, z: number, y: number): number;
}

export interface GrenadeBody {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rolling: boolean;
}

/** Advances one fixed step. Returns true if it bounced hard enough to make a sound. */
export function stepGrenade(b: GrenadeBody, world: GrenadeWorld, h = GRENADE_STEP): boolean {
  let impact = 0;
  const nx = b.x + b.vx * h;
  if (world.isSolid(nx, b.y, b.z)) {
    impact = Math.max(impact, Math.abs(b.vx));
    b.vx = -b.vx * RESTITUTION;
    b.vz *= 0.8;
  } else b.x = nx;

  const nz = b.z + b.vz * h;
  if (world.isSolid(b.x, b.y, nz)) {
    impact = Math.max(impact, Math.abs(b.vz));
    b.vz = -b.vz * RESTITUTION;
    b.vx *= 0.8;
  } else b.z = nz;

  const floor = world.groundAt(b.x, b.z, b.y - GRENADE_RADIUS + 0.05) + GRENADE_RADIUS;
  if (b.rolling && b.y - floor > 0.02) b.rolling = false; // rolled off a ledge

  if (b.rolling) {
    b.y = floor;
    b.vy = 0;
    const speed = Math.hypot(b.vx, b.vz);
    const slowed = Math.max(0, speed - ROLL_FRICTION * h);
    const k = speed > 0 ? slowed / speed : 0;
    b.vx *= k;
    b.vz *= k;
    return impact > 2;
  }

  b.vy -= GRENADE_GRAVITY * h;
  const ny = b.y + b.vy * h;
  if (b.vy < 0 && ny <= floor) {
    impact = Math.max(impact, -b.vy);
    b.y = floor;
    b.vy = -b.vy * RESTITUTION;
    b.vx *= BOUNCE_SLIDE;
    b.vz *= BOUNCE_SLIDE;
    if (b.vy < REST_SPEED) {
      b.vy = 0;
      b.rolling = true;
    }
  } else if (b.vy > 0 && world.isSolid(b.x, ny + GRENADE_RADIUS, b.z)) {
    impact = Math.max(impact, b.vy);
    b.vy = -b.vy * RESTITUTION; // ceiling
  } else {
    b.y = ny;
  }
  return impact > 2;
}

/** Steps a body for `seconds` (rounded to whole fixed steps); used for prediction and tests. */
export function simulateGrenade(b: GrenadeBody, world: GrenadeWorld, seconds: number): void {
  const steps = Math.round(seconds / GRENADE_STEP);
  for (let i = 0; i < steps; i++) stepGrenade(b, world);
}
