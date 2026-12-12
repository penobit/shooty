// <player-card>: emblem + callsign in the menu top bar. Clicking it opens a small dialog to
// edit the name and pick an emblem; both persist through the store (profile section).
import { getProfile, onStoreChange, updateProfile } from '../../storage/store.ts';

export const EMBLEM_IDS = [
  'skull',
  'wolf',
  'star',
  'chevron',
  'crosshair',
  'shield',
  'flame',
  'bolt',
] as const;
export type EmblemId = (typeof EMBLEM_IDS)[number];

export const NAME_MAX = 16;

export function isEmblemId(value: unknown): value is EmblemId {
  return typeof value === 'string' && (EMBLEM_IDS as readonly string[]).includes(value);
}

interface EmblemShape {
  d: string;
  evenodd?: boolean;
}

// Star polygon with `points` tips, generated rather than hand-written.
function starPath(points: number, outer: number, inner: number, cx = 32, cy = 33): string {
  const parts: string[] = [];
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = -Math.PI / 2 + (i * Math.PI) / points;
    const x = (cx + Math.cos(a) * r).toFixed(2);
    const y = (cy + Math.sin(a) * r).toFixed(2);
    parts.push((i === 0 ? 'M' : 'L') + x + ' ' + y);
  }
  return parts.join(' ') + 'Z';
}

// Circle as a closed path (two arcs) so it can punch holes with evenodd.
function circlePath(cx: number, cy: number, r: number): string {
  return `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${r * 2} 0a${r} ${r} 0 1 0 ${-r * 2} 0Z`;
}

const EMBLEMS: Record<EmblemId, EmblemShape[]> = {
  skull: [
    {
      d:
        'M32 8C19 8 10 17 10 29c0 7 3 12 8 15v10h28V44c5-3 8-8 8-15C54 17 45 8 32 8Z' +
        circlePath(23, 30, 6) +
        circlePath(41, 30, 6) +
        'M32 37l-3 6h6Z M26 48h2v6h-2Z M31 48h2v6h-2Z M36 48h2v6h-2Z',
      evenodd: true,
    },
  ],
  wolf: [
    {
      d:
        'M12 8l11 15h18L52 8l-2 24-8 10-4 14H26l-4-14-8-10Z' +
        'M22 31l8 3-7 2Z M42 31l-8 3 7 2Z M29 47h6l-3 4Z',
      evenodd: true,
    },
  ],
  star: [{ d: circlePath(32, 33, 26) + starPath(5, 20, 8), evenodd: true }],
  chevron: [
    { d: 'M12 10l20 12 20-12v8L32 30 12 18Z' },
    { d: 'M12 24l20 12 20-12v8L32 44 12 32Z' },
    { d: 'M12 38l20 12 20-12v8L32 58 12 46Z' },
  ],
  crosshair: [
    { d: circlePath(32, 32, 22) + circlePath(32, 32, 17), evenodd: true },
    { d: 'M30 4h4v18h-4Z M30 42h4v18h-4Z M4 30h18v4H4Z M42 30h18v4H42Z' },
    { d: circlePath(32, 32, 3) },
  ],
  shield: [
    {
      d: 'M32 6l22 8v16c0 14-9 24-22 28C19 54 10 44 10 30V14Z M20 24l12 8 12-8v7L32 39l-12-8Z',
      evenodd: true,
    },
  ],
  flame: [
    {
      d:
        'M32 4c4 10 16 16 16 32a16 16 0 0 1-32 0c0-8 4-12 8-16 0 6 2 9 5 10-2-10 1-18 3-26Z' +
        'M32 34c3 5 7 7 7 12a7 7 0 0 1-14 0c0-4 4-7 7-12Z',
      evenodd: true,
    },
  ],
  bolt: [{ d: 'M37 4L14 36h14l-5 24 27-34H35l6-22Z' }],
};

const SVG_NS = 'http://www.w3.org/2000/svg';

/** Inline SVG emblem; unknown ids fall back to the first emblem. */
export function buildEmblem(id: string): SVGSVGElement {
  const key: EmblemId = isEmblemId(id) ? id : EMBLEM_IDS[0];
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 64 64');
  svg.setAttribute('class', 'emblem');
  svg.setAttribute('aria-hidden', 'true');
  svg.dataset['emblem'] = key;
  for (const shape of EMBLEMS[key]) {
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', shape.d);
    path.setAttribute('fill', 'currentColor');
    if (shape.evenodd) path.setAttribute('fill-rule', 'evenodd');
    svg.append(path);
  }
  return svg;
}

/** Trimmed callsign if valid (1..16 chars), else null. */
export function validateName(raw: string): string | null {
  const name = raw.trim().replace(/\s+/g, ' ');
  return name.length >= 1 && name.length <= NAME_MAX ? name : null;
}

function openDialog(dialog: HTMLDialogElement): void {
  if (typeof dialog.showModal === 'function') {
    try {
      dialog.showModal();
      return;
    } catch {
      // not connected / unsupported: fall through to the plain attribute
    }
  }
  dialog.setAttribute('open', '');
}

function closeDialog(dialog: HTMLDialogElement): void {
  if (typeof dialog.close === 'function') dialog.close();
  dialog.removeAttribute('open');
}

class PlayerCardElement extends HTMLElement {
  private unsubscribe: (() => void) | null = null;
  private button: HTMLButtonElement | null = null;
  private dialog: HTMLDialogElement | null = null;

  connectedCallback(): void {
    this.renderCard();
    this.unsubscribe?.();
    this.unsubscribe = onStoreChange((section) => {
      if (section === 'profile') this.renderCard();
    });
  }

  disconnectedCallback(): void {
    this.unsubscribe?.();
    this.unsubscribe = null;
    if (this.dialog) closeDialog(this.dialog);
  }

  private renderCard(): void {
    const profile = getProfile();
    if (!this.button) {
      this.button = document.createElement('button');
      this.button.type = 'button';
      this.button.className = 'pcButton';
      this.button.title = 'Edit profile';
      this.button.addEventListener('click', () => this.openEditor());
      this.prepend(this.button);
    }
    const badge = document.createElement('span');
    badge.className = 'pcEmblem';
    badge.append(buildEmblem(profile.emblem));
    const text = document.createElement('span');
    text.className = 'pcText';
    const name = document.createElement('span');
    name.className = 'pcName';
    name.textContent = profile.name;
    const hint = document.createElement('span');
    hint.className = 'pcHint';
    hint.textContent = 'EDIT PROFILE';
    text.append(name, hint);
    this.button.replaceChildren(badge, text);
  }

  openEditor(): void {
    const profile = getProfile();
    let emblem: string = isEmblemId(profile.emblem) ? profile.emblem : EMBLEM_IDS[0];

    const dialog = document.createElement('dialog');
    dialog.className = 'pcDialog';
    dialog.setAttribute('aria-label', 'Edit profile');
    const form = document.createElement('form');
    form.method = 'dialog';

    const heading = document.createElement('h2');
    heading.className = 'pcDialogTitle';
    heading.textContent = 'OPERATOR PROFILE';

    const label = document.createElement('label');
    label.className = 'pcField';
    const labelText = document.createElement('span');
    labelText.textContent = 'CALLSIGN';
    const input = document.createElement('input');
    input.type = 'text';
    input.name = 'callsign';
    input.maxLength = NAME_MAX;
    input.required = true;
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.value = profile.name;
    label.append(labelText, input);

    const emblemLabel = document.createElement('span');
    emblemLabel.className = 'pcFieldLabel';
    emblemLabel.textContent = 'EMBLEM';
    const grid = document.createElement('div');
    grid.className = 'pcEmblems';
    grid.setAttribute('role', 'radiogroup');
    grid.setAttribute('aria-label', 'Emblem');
    const choices: HTMLButtonElement[] = EMBLEM_IDS.map((id) => {
      const choice = document.createElement('button');
      choice.type = 'button';
      choice.className = 'pcEmblemChoice';
      choice.dataset['emblem'] = id;
      choice.setAttribute('role', 'radio');
      choice.setAttribute('aria-label', id);
      choice.append(buildEmblem(id));
      choice.addEventListener('click', () => {
        emblem = id;
        sync();
      });
      return choice;
    });
    grid.append(...choices);
    const sync = (): void => {
      for (const c of choices) {
        const on = c.dataset['emblem'] === emblem;
        c.classList.toggle('selected', on);
        c.setAttribute('aria-checked', String(on));
      }
    };
    sync();

    const error = document.createElement('p');
    error.className = 'pcError';
    error.setAttribute('role', 'alert');
    error.hidden = true;

    const buttons = document.createElement('div');
    buttons.className = 'pcDialogButtons';
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'pcCancel';
    cancel.textContent = 'CANCEL';
    const save = document.createElement('button');
    save.type = 'submit';
    save.className = 'pcSave';
    save.textContent = 'SAVE';
    buttons.append(cancel, save);

    form.append(heading, label, emblemLabel, grid, error, buttons);
    dialog.append(form);

    const close = (): void => {
      closeDialog(dialog);
      dialog.remove();
      if (this.dialog === dialog) this.dialog = null;
    };
    cancel.addEventListener('click', close);
    dialog.addEventListener('cancel', (e) => {
      e.preventDefault();
      close();
    });
    dialog.addEventListener('click', (e) => {
      if (e.target === dialog) close();
    });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const name = validateName(input.value);
      if (!name) {
        error.textContent = `Callsign must be 1-${NAME_MAX} characters.`;
        error.hidden = false;
        input.focus();
        return;
      }
      close();
      updateProfile({ name, emblem });
    });
    // Typing must not reach gameplay / menu hotkeys.
    for (const t of ['keydown', 'keyup'] as const) {
      input.addEventListener(t, (e) => e.stopPropagation());
    }

    if (this.dialog) {
      closeDialog(this.dialog);
      this.dialog.remove();
    }
    this.dialog = dialog;
    this.append(dialog);
    openDialog(dialog);
    input.focus();
    input.select();
  }
}

if (!customElements.get('player-card')) customElements.define('player-card', PlayerCardElement);
