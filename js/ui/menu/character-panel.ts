import { getProfile, onStoreChange, updateProfile } from '../../storage/store.ts';
import { SKINS, SKIN_KEYS } from '../../skins/definitions.ts';

export class CharacterPanelElement extends HTMLElement {
  private unsubscribe: (() => void) | null = null;
  private readonly onWheel = (event: WheelEvent): void => {
    if (event.ctrlKey || event.shiftKey || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return;
    const scale =
      event.deltaMode === WheelEvent.DOM_DELTA_LINE
        ? 16
        : event.deltaMode === WheelEvent.DOM_DELTA_PAGE
          ? this.clientWidth
          : 1;
    const max = Math.max(0, this.scrollWidth - this.clientWidth);
    const next = Math.max(0, Math.min(max, this.scrollLeft + event.deltaY * scale));
    if (next === this.scrollLeft) return;
    event.preventDefault();
    this.scrollLeft = next;
  };

  connectedCallback(): void {
    this.classList.add('characterPanel');
    this.setAttribute('role', 'group');
    this.setAttribute('aria-label', 'Choose operator');
    this.addEventListener('wheel', this.onWheel, { passive: false });
    if (!this.firstChild) this.render();
    else this.updateSelection();
    this.unsubscribe?.();
    this.unsubscribe = onStoreChange((section) => {
      if (section === 'profile') this.updateSelection();
    });
  }

  disconnectedCallback(): void {
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.removeEventListener('wheel', this.onWheel);
  }

  private render(): void {
    for (const key of SKIN_KEYS) {
      const def = SKINS[key];
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'characterOption';
      button.dataset.skin = key;
      button.style.setProperty('--character-color', `#${def.color.toString(16).padStart(6, '0')}`);
      const portrait = document.createElement('img');
      portrait.className = 'characterPortrait';
      portrait.src = `/assets/menu/characters/${key}.svg`;
      portrait.alt = '';
      portrait.draggable = false;
      const name = document.createElement('strong');
      name.textContent = def.name;
      button.title = def.description;
      button.append(portrait, name);
      button.addEventListener('click', () => updateProfile({ skin: key }));
      button.addEventListener('keydown', (event) => {
        const index = SKIN_KEYS.indexOf(key);
        const delta =
          event.key === 'ArrowDown' || event.key === 'ArrowRight'
            ? 1
            : event.key === 'ArrowUp' || event.key === 'ArrowLeft'
              ? -1
              : 0;
        if (!delta) return;
        event.preventDefault();
        this.querySelectorAll<HTMLButtonElement>('button')[
          (index + delta + SKIN_KEYS.length) % SKIN_KEYS.length
        ]?.focus();
      });
      this.append(button);
    }
    this.updateSelection();
  }

  private updateSelection(): void {
    for (const button of this.querySelectorAll<HTMLButtonElement>('button')) {
      const selected = button.dataset.skin === getProfile().skin;
      button.classList.toggle('selected', selected);
      button.setAttribute('aria-pressed', String(selected));
    }
  }
}

if (!customElements.get('character-panel'))
  customElements.define('character-panel', CharacterPanelElement);

export function buildCharacterPanel(): CharacterPanelElement {
  return new CharacterPanelElement();
}
