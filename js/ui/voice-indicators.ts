// Voice activity is local to this client: muted or inaudible players are not shown.
const speaking = new Set<string>();

export function isSpeaking(id: string): boolean {
  return speaking.has(id);
}

export function speakingIds(): string[] {
  return [...speaking];
}

export function updateVoiceIndicators(
  ids: readonly string[],
  players: readonly { id: string; name: string }[],
): void {
  speaking.clear();
  for (const id of ids) speaking.add(id);
  for (const plate of document.querySelectorAll<HTMLElement>('.lineup-plate[data-member-id]')) {
    setPlateSpeaking(plate, speaking.has(plate.dataset.memberId ?? ''));
  }
  const list = document.querySelector<HTMLElement>('.mp-speaking');
  if (!list) return;
  list.replaceChildren();
  for (const player of players) {
    if (!speaking.has(player.id)) continue;
    const row = document.createElement('div');
    row.className = 'mp-speaking-row';
    const icon = document.createElement('span');
    icon.textContent = '🔊';
    icon.setAttribute('aria-hidden', 'true');
    const name = document.createElement('span');
    name.textContent = player.name;
    row.append(icon, name);
    list.append(row);
  }
}

export function setPlateSpeaking(plate: HTMLElement, active: boolean): void {
  const icon = plate.querySelector<HTMLElement>('.lineup-speaking');
  if (icon) icon.hidden = !active;
}
