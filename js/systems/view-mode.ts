import type { CameraMode } from '../net/protocol.ts';

// First-person / third-person view state. The match rules decide whether the player may
// switch: a room can force FPP or TPP, or leave the camera free (Z toggles).
export type ViewMode = 'fpp' | 'tpp';

type Listener = (mode: ViewMode) => void;

let matchCameraMode: CameraMode = 'free';
let viewMode: ViewMode = 'fpp';
const listeners = new Set<Listener>();

function setViewMode(mode: ViewMode): void {
  if (viewMode === mode) return;
  viewMode = mode;
  for (const listener of listeners) listener(mode);
}

export function getViewMode(): ViewMode {
  return viewMode;
}

export function isThirdPerson(): boolean {
  return viewMode === 'tpp';
}

export function getMatchCameraMode(): CameraMode {
  return matchCameraMode;
}

export function canToggleViewMode(): boolean {
  return matchCameraMode === 'free';
}

/** Applies the room's camera rule. Free keeps the current view; fixed modes force theirs. */
export function setMatchCameraMode(mode: CameraMode): void {
  matchCameraMode = mode;
  if (mode === 'tpp' || mode === 'fpp') setViewMode(mode);
}

/** Solo play always uses free camera, starting in first person. */
export function resetViewModeForSolo(): void {
  matchCameraMode = 'free';
  setViewMode('fpp');
}

/** Switches FPP <-> TPP when the room allows it. Returns false when the camera is locked. */
export function toggleViewMode(): boolean {
  if (!canToggleViewMode()) return false;
  setViewMode(viewMode === 'fpp' ? 'tpp' : 'fpp');
  return true;
}

/** Subscribe to camera changes (used to show/hide the local third-person avatar at once). */
export function onViewModeChange(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
