// Which hand carries the weapon. Kept dependency-free so the third-person camera can
// read it without pulling in the whole viewmodel (and its camera attachment).
let handSide: 1 | -1 = 1;

export function getWeaponHandSide(): 1 | -1 {
  return handSide;
}

export function toggleWeaponHandSide(): void {
  handSide = handSide === 1 ? -1 : 1;
}
