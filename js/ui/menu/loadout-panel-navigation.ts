/** Arrow keys move focus between the buttons of one group (roving within a list). */
export function bindArrowNavigation(group: HTMLElement): void {
  group.addEventListener('keydown', (event) => {
    const keys = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End'];
    if (!keys.includes(event.key)) return;
    const buttons = Array.from(group.querySelectorAll<HTMLButtonElement>('button'));
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (index < 0 || !buttons.length) return;
    event.preventDefault();
    let next = index;
    if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = buttons.length - 1;
    else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') next = index - 1;
    else next = index + 1;
    next = (next + buttons.length) % buttons.length;
    buttons[next]?.focus();
  });
}

/** Navigate all picker choices by their on-screen position. */
export function bindMatchNavigation(dialog: HTMLDialogElement): void {
  dialog.addEventListener(
    'keydown',
    (event) => {
      if ((event.target as HTMLElement).closest('.gunsmith')) return;
      if (event.key === ' ' || event.key === 'Enter') {
        event.stopPropagation();
        return;
      }
      const directions: Record<string, [number, number]> = {
        ArrowLeft: [-1, 0],
        a: [-1, 0],
        ArrowRight: [1, 0],
        d: [1, 0],
        ArrowUp: [0, -1],
        w: [0, -1],
        ArrowDown: [0, 1],
        s: [0, 1],
      };
      const direction = directions[event.key] ?? directions[event.key.toLowerCase()];
      if (!direction) return;
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      const buttons = Array.from(
        dialog.querySelectorAll<HTMLButtonElement>('.loadoutKit, .loadoutTile'),
      );
      const current = document.activeElement;
      if (!(current instanceof HTMLButtonElement) || !buttons.includes(current)) {
        buttons[0]?.focus();
        return;
      }
      const rect = current.getBoundingClientRect();
      const x = rect.left + rect.width / 2;
      const y = rect.top + rect.height / 2;
      let best: HTMLButtonElement | undefined;
      let bestScore = Infinity;
      for (const button of buttons) {
        if (button === current) continue;
        const r = button.getBoundingClientRect();
        const dx = r.left + r.width / 2 - x;
        const dy = r.top + r.height / 2 - y;
        const forward = dx * direction[0] + dy * direction[1];
        if (forward <= 0) continue;
        const sideways = Math.abs(dx * direction[1] - dy * direction[0]);
        const score = forward + sideways * 2;
        if (score < bestScore) {
          best = button;
          bestScore = score;
        }
      }
      best?.focus();
    },
    true,
  );
}
