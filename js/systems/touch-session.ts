export function isTouchDevice(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
}

export function requestGameControl(): Promise<void> | void {
  if (!isTouchDevice()) return document.body.requestPointerLock();
  window.dispatchEvent(new CustomEvent('touch-control', { detail: true }));
}

export function exitGameControl(): void {
  if (!isTouchDevice()) document.exitPointerLock();
  else window.dispatchEvent(new CustomEvent('touch-control', { detail: false }));
}
