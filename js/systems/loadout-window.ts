import { requestGameControl, exitGameControl, isTouchDevice } from './touch-session.ts';
import { LOADOUT_WINDOW_MS } from '../net/protocol.ts';

let endsAt = 0;
let dialog: HTMLDialogElement | null = null;
let opening = false;
let generation = 0;
let closeDialog: ((dialog: HTMLDialogElement) => void) | null = null;
let suppressUnlock = false;
let timer: ReturnType<typeof setTimeout> | null = null;
let hint: HTMLElement | null = null;

export function isLoadoutWindowOpen(): boolean {
  return endsAt > performance.now();
}

export function isLoadoutPickerOpen(): boolean {
  return dialog !== null || opening;
}

export function consumeLoadoutUnlock(): boolean {
  const suppressed = suppressUnlock;
  suppressUnlock = false;
  return suppressed || isLoadoutPickerOpen();
}

export function tickLoadoutWindow(): void {
  if (!endsAt) return;
  const remaining = Math.max(0, endsAt - performance.now());
  if (!remaining) {
    stopLoadoutWindow(true);
    return;
  }
  if (hint) {
    hint.textContent = `[L] CHANGE LOADOUT · ${Math.ceil(remaining / 1000)}s`;
    hint.style.setProperty('--loadout-remaining', `${(remaining / LOADOUT_WINDOW_MS) * 100}%`);
  }
  const countdown = dialog?.querySelector<HTMLElement>('.loadoutDialogCountdown');
  if (countdown) countdown.textContent = `${Math.ceil(remaining / 1000)}s remaining`;
}

export function startLoadoutWindow(duration: number): void {
  stopLoadoutWindow(false);
  if (duration <= 0) return;
  endsAt = performance.now() + Math.min(duration, LOADOUT_WINDOW_MS);
  hint = document.createElement('div');
  hint.className = 'loadoutHint';
  hint.setAttribute('aria-live', 'off');
  document.getElementById('hud')?.append(hint);
  tickLoadoutWindow();
  timer = setTimeout(() => stopLoadoutWindow(true), duration);
}

export function stopLoadoutWindow(resume: boolean): void {
  const wasOpening = opening;
  generation++;
  opening = false;
  endsAt = 0;
  if (timer !== null) clearTimeout(timer);
  timer = null;
  hint?.remove();
  hint = null;
  if (dialog) {
    const active = dialog;
    if (!resume) dialog = null;
    closeDialog?.(active);
  }
  if (resume && wasOpening) window.dispatchEvent(new Event('loadout:resume-failed'));
}

export function openRespawnLoadout(): boolean {
  if (!isLoadoutWindowOpen() || isLoadoutPickerOpen()) return false;
  suppressUnlock = document.pointerLockElement === document.body || isTouchDevice();
  opening = true;
  const current = ++generation;
  exitGameControl();
  void import('../ui/menu/respawn-loadout.ts')
    .then(({ openLoadoutDialog, closeLoadoutDialog }) => {
      if (generation !== current || !isLoadoutWindowOpen()) return;
      closeDialog = closeLoadoutDialog;
      opening = false;
      dialog = openLoadoutDialog(() => {
        if (!dialog) return;
        dialog = null;
        // Pointer lock requires a user gesture; expiration may fall back to the pause menu.
        try {
          void Promise.resolve(requestGameControl()).catch(() => {
            window.dispatchEvent(new Event('loadout:resume-failed'));
          });
        } catch {
          window.dispatchEvent(new Event('loadout:resume-failed'));
        }
      }, true);
    })
    .catch(() => {
      if (generation !== current) return;
      opening = false;
      window.dispatchEvent(new Event('loadout:resume-failed'));
    });
  return true;
}
