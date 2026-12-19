let pending = false;

export function queueTouchSniperShot(): void {
  pending = true;
}

export function consumeTouchSniperShot(): boolean {
  const shot = pending;
  pending = false;
  return shot;
}
