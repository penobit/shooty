// Read-only keybind reference shown in SETTINGS > CONTROLS. Mirrors js/systems/input.ts.

export interface Keybind {
  keys: string;
  action: string;
}

export interface KeybindGroup {
  title: string;
  binds: readonly Keybind[];
}

export const KEYBIND_GROUPS: readonly KeybindGroup[] = [
  {
    title: 'MOVEMENT',
    binds: [
      { keys: 'W A S D', action: 'Move' },
      { keys: 'MOUSE', action: 'Look' },
      { keys: 'SPACE', action: 'Jump' },
      { keys: 'SHIFT', action: 'Sprint' },
    ],
  },
  {
    title: 'COMBAT',
    binds: [
      { keys: 'LMB', action: 'Shoot' },
      { keys: 'RMB', action: 'Aim' },
      { keys: 'R', action: 'Reload' },
      { keys: 'LMB / RMB', action: 'Knife slash / stab' },
    ],
  },
  {
    title: 'WEAPONS',
    binds: [
      { keys: '1 / 2 / 3', action: 'Primary / Pistol / Knife' },
      { keys: 'Q', action: 'Previous weapon' },
      { keys: 'F', action: 'Interact / pick up weapon' },
      { keys: 'G', action: 'Drop weapon' },
      { keys: 'E', action: 'Inspect weapon / change loadout after respawn' },
      { keys: 'H', action: 'Switch weapon hand' },
    ],
  },
  {
    title: 'GENERAL',
    binds: [
      { keys: '4', action: 'Use armor' },
      { keys: 'ESC', action: 'Pause' },
    ],
  },
];
