// Tiny shared flag: whether the full-screen menu stage currently covers the game world.
// Kept dependency-free so js/systems/loop.ts can read it without pulling in the stage.

let active = false;

/** True while <menu-stage> is mounted and showing something (not 'off'). */
export function isMenuStageActive(): boolean {
  return active;
}

export function setMenuStageActive(value: boolean): void {
  active = value;
}
