// Throwable utility grenades. Pure data shared by gameplay (systems/grenades.ts) and the
// multiplayer host, which enforces the same per-life counts.

export type GrenadeKind = 'he' | 'flash' | 'smoke';
export const GRENADE_KINDS: readonly GrenadeKind[] = ['he', 'flash', 'smoke'];

export interface GrenadeDef {
  name: string;
  short: string; // HUD / kill-feed label
  key: string; // quick-throw key (KeyboardEvent.key)
  perLife: number; // carried on every spawn
  fuse: number; // seconds from release to detonation
}

export const GRENADES: Record<GrenadeKind, GrenadeDef> = {
  he: { name: 'HE GRENADE', short: 'HE', key: '5', perLife: 1, fuse: 1.6 },
  flash: { name: 'FLASHBANG', short: 'FB', key: '6', perLife: 2, fuse: 1.5 },
  smoke: { name: 'SMOKE GRENADE', short: 'SG', key: '7', perLife: 1, fuse: 1.8 },
};

export type GrenadeCounts = Record<GrenadeKind, number>;

export function createGrenadeCounts(): GrenadeCounts {
  return { he: GRENADES.he.perLife, flash: GRENADES.flash.perLife, smoke: GRENADES.smoke.perLife };
}

export function isGrenadeKind(v: unknown): v is GrenadeKind {
  return v === 'he' || v === 'flash' || v === 'smoke';
}

// Throw and blast tuning (metres, seconds).
export const GRENADE_THROW_SPEED = 15;
export const GRENADE_MAX_SPEED = 20; // host rejects faster throws
export const GRENADE_GRAVITY = 15;
export const GRENADE_RADIUS = 0.07;

export const HE_RADIUS = 8;
export const HE_MAX_DAMAGE = 98;
// Damage from an HE blast `distance` metres away: linear falloff to zero at HE_RADIUS.
export function heDamage(distance: number): number {
  if (!(distance >= 0) || distance >= HE_RADIUS) return 0;
  return Math.round(HE_MAX_DAMAGE * (1 - distance / HE_RADIUS));
}

export const FLASH_RADIUS = 22;
export const FLASH_MAX_BLIND = 4.5; // seconds of full white at point blank, facing it
// How strongly a flash blinds: 0..1 from distance and how directly the viewer faces it.
// `facing` is the cosine between the view direction and the direction to the flash.
export function flashStrength(distance: number, facing: number): number {
  if (!(distance >= 0) || distance >= FLASH_RADIUS) return 0;
  const range = 1 - distance / FLASH_RADIUS;
  // Looking away still dazzles a little (the flash lights the whole room).
  const view = facing >= 0.5 ? 1 : facing <= -0.3 ? 0.25 : 0.25 + ((facing + 0.3) / 0.8) * 0.75;
  return Math.min(1, range * 1.25) * view;
}

export const SMOKE_RADIUS = 4.2;
export const SMOKE_DURATION = 16;
