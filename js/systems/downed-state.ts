// Local knock-down flag (bomb mode). Kept dependency-free so movement, input, shooting and the
// viewmodel can read it without pulling in the networking side (systems/downed.ts owns the
// transitions and their side effects).

let localDowned = false;

export function isLocalDowned(): boolean {
  return localDowned;
}

/** Raw flag write. Use setLocalDowned() from systems/downed.ts for the full transition. */
export function setLocalDownedFlag(downed: boolean): void {
  localDowned = downed;
}
