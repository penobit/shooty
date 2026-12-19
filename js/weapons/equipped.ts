import { game } from '../state.ts';
import { WEAPONS } from './definitions.ts';
import { effectiveWeapon } from './customization.ts';
import type { WeaponKey } from './types.ts';

export function getWeaponDefinition(key: WeaponKey) {
  return effectiveWeapon(
    WEAPONS[key],
    key === 'knife' ? undefined : game.weaponCustomizations?.[key],
  );
}
