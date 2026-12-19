import { FIREARM_CATALOG, type FirearmKey } from '../../weapons/catalog.ts';
import { KITS, KIT_KEYS, type KitKey } from '../../weapons/kits.ts';
import {
  isValidLoadout,
  kitPrimaries,
  secondaryOptions,
  type Loadout,
} from '../../weapons/loadout.ts';
import { getLoadout, onStoreChange, setLoadout } from '../../storage/store.ts';
import { buildWeaponIcon } from '../weapon-icon.ts';
import { LoadoutWeaponPreviewElement } from './loadout-preview.ts';
import {
  STAT_DEFINITIONS,
  loadoutWithKit,
  statValueLabel,
  weaponStats,
  type StatKey,
} from './loadout-stats.ts';

export type LoadoutSlot = 'primary' | 'secondary';

const SVG_NS = 'http://www.w3.org/2000/svg';

const KIT_ICON_PATHS: Record<KitKey, string> = {
  // twin chevrons: frontline assault
  assault: 'M4 14l8-6 8 6v4l-8-6-8 6zM4 8l8-6 8 6v3l-8-6-8 6z',
  // scope reticle
  recon:
    'M12 3a9 9 0 110 18 9 9 0 010-18zm0 2.2a6.8 6.8 0 100 13.6 6.8 6.8 0 000-13.6zM11 1h2v6h-2zM11 17h2v6h-2zM1 11h6v2H1zM17 11h6v2h-6z',
  // wrench
  engineer:
    'M21 6.5a5 5 0 01-6.7 4.7L6.6 19a2 2 0 11-2.8-2.8l7.8-7.7A5 5 0 0116.5 2l-3 3 .9 3.6L18 9.5z',
  // medical cross
  medic: 'M9 3h6v6h6v6h-6v6H9v-6H3V9h6z',
};

export function buildKitIcon(kit: KitKey): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('loadoutKitIcon');
  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', KIT_ICON_PATHS[kit]);
  path.setAttribute('fill', 'currentColor');
  path.setAttribute('fill-rule', 'evenodd');
  svg.append(path);
  return svg;
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/** Current stored loadout, repaired if it no longer matches the allowed weapons. */
function currentLoadout(): Loadout {
  const stored = getLoadout();
  if (isValidLoadout(stored)) return { ...stored };
  const kit: KitKey = stored.kit in KITS ? stored.kit : 'assault';
  return loadoutWithKit(stored, kit);
}

/** Arrow keys move focus between the buttons of one group (roving within a list). */
function bindArrowNavigation(group: HTMLElement): void {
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
function bindMatchNavigation(dialog: HTMLDialogElement): void {
  dialog.addEventListener(
    'keydown',
    (event) => {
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

interface Inspect {
  slot: LoadoutSlot;
  key: FirearmKey;
}

/**
 * Class + loadout editor: CLASS cards (left), PRIMARY / SECONDARY weapon tiles (middle) and the
 * selected weapon's turntable preview with stat bars (right). Every pick saves via setLoadout.
 */
export class LoadoutPanelElement extends HTMLElement {
  private loadout: Loadout = currentLoadout();
  private activeSlot: LoadoutSlot = 'primary';
  private inspect: Inspect | null = null;
  private unsubscribe: (() => void) | null = null;

  private readonly kitButtons = new Map<KitKey, HTMLButtonElement>();
  private readonly primaryGrid = el('div', 'loadoutTiles');
  private readonly secondaryGrid = el('div', 'loadoutTiles');
  private primaryKit: KitKey | null = null;
  private readonly detailSlot = el('div', 'loadoutDetailSlot');
  private readonly detailName = el('h3', 'loadoutDetailName');
  private readonly detailCategory = el('div', 'loadoutDetailCategory');
  private readonly preview = new LoadoutWeaponPreviewElement();
  private readonly stats = el('div', 'loadoutStats');
  private readonly statRows = new Map<
    StatKey,
    {
      row: HTMLElement;
      base: HTMLElement;
      delta: HTMLElement;
      value: HTMLElement;
      diff: HTMLElement;
    }
  >();

  connectedCallback(): void {
    this.classList.add('loadoutPanel');
    if (!this.firstChild) this.build();
    this.loadout = currentLoadout();
    this.unsubscribe?.();
    this.unsubscribe = onStoreChange((section) => {
      if (section !== 'loadout') return;
      this.loadout = currentLoadout();
      this.update();
    });
    this.update();
  }

  disconnectedCallback(): void {
    this.unsubscribe?.();
    this.unsubscribe = null;
  }

  /** The loadout the panel currently shows. */
  get value(): Readonly<Loadout> {
    return this.loadout;
  }

  selectKit(kit: KitKey): void {
    this.commit(loadoutWithKit(this.loadout, kit));
  }

  selectWeapon(slot: LoadoutSlot, key: FirearmKey): void {
    const allowed = slot === 'primary' ? kitPrimaries(this.loadout.kit) : secondaryOptions();
    if (!allowed.includes(key)) return;
    this.activeSlot = slot;
    this.inspect = null;
    this.commit({ ...this.loadout, [slot]: key });
  }

  private commit(next: Loadout): void {
    if (!isValidLoadout(next)) return;
    this.loadout = next;
    setLoadout(next);
    this.update();
  }

  private build(): void {
    const classes = el('section', 'loadoutColumn loadoutClasses');
    classes.setAttribute('aria-label', 'Class');
    const classList = el('div', 'loadoutKitList');
    classList.setAttribute('role', 'group');
    classList.setAttribute('aria-label', 'Class');
    for (const kit of KIT_KEYS) {
      const def = KITS[kit];
      const button = el('button', 'loadoutKit');
      button.type = 'button';
      button.dataset.kit = kit;
      const text = el('span', 'loadoutKitText');
      text.append(el('span', 'loadoutKitName', def.name), el('span', 'loadoutKitDesc', def.desc));
      button.append(buildKitIcon(kit), text);
      button.addEventListener('click', () => this.selectKit(kit));
      this.kitButtons.set(kit, button);
      classList.append(button);
    }
    bindArrowNavigation(classList);
    classes.append(el('h2', 'loadoutHeading', 'CLASS'), classList);

    const slots = el('section', 'loadoutColumn loadoutSlots');
    slots.setAttribute('aria-label', 'Weapons');
    for (const [slot, grid] of [
      ['primary', this.primaryGrid],
      ['secondary', this.secondaryGrid],
    ] as const) {
      grid.setAttribute('role', 'group');
      grid.setAttribute('aria-label', slot === 'primary' ? 'Primary weapon' : 'Secondary weapon');
      grid.dataset.slot = slot;
      grid.addEventListener('mouseleave', () => this.setInspect(null));
      grid.addEventListener('focusout', (event) => {
        if (!grid.contains(event.relatedTarget as Node | null)) this.setInspect(null);
      });
      bindArrowNavigation(grid);
      slots.append(el('h2', 'loadoutHeading', slot === 'primary' ? 'PRIMARY' : 'SECONDARY'), grid);
    }
    this.fillTiles(this.secondaryGrid, 'secondary', secondaryOptions());

    const detail = el('section', 'loadoutColumn loadoutDetail');
    detail.setAttribute('aria-label', 'Weapon details');
    detail.setAttribute('aria-live', 'polite');
    for (const { key, label } of STAT_DEFINITIONS) {
      const row = el('div', 'loadoutStat');
      row.dataset.stat = key;
      const head = el('div', 'loadoutStatHead');
      const value = el('span', 'loadoutStatValue');
      const diff = el('span', 'loadoutStatDiff');
      head.append(el('span', 'loadoutStatLabel', label), diff, value);
      const bar = el('div', 'loadoutStatBar');
      const base = el('div', 'loadoutStatFill');
      const delta = el('div', 'loadoutStatDelta');
      bar.append(base, delta);
      row.append(head, bar);
      this.stats.append(row);
      this.statRows.set(key, { row, base, delta, value, diff });
    }
    const info = el('div', 'loadoutDetailInfo');
    info.append(this.detailSlot, this.detailName, this.detailCategory);
    detail.append(info, this.preview, this.stats);

    this.append(classes, slots, detail);
  }

  private fillTiles(grid: HTMLElement, slot: LoadoutSlot, keys: FirearmKey[]): void {
    grid.replaceChildren();
    for (const key of keys) {
      const tile = el('button', 'loadoutTile');
      tile.type = 'button';
      tile.dataset.weapon = key;
      const icon = el('span', 'loadoutTileIcon');
      icon.append(buildWeaponIcon(key));
      tile.append(
        icon,
        el('span', 'loadoutTileName', FIREARM_CATALOG[key].name),
        el('span', 'loadoutTileCategory', FIREARM_CATALOG[key].category),
      );
      tile.addEventListener('click', () => this.selectWeapon(slot, key));
      tile.addEventListener('mouseenter', () => this.setInspect({ slot, key }));
      tile.addEventListener('focus', () => this.setInspect({ slot, key }));
      grid.append(tile);
    }
  }

  private setInspect(inspect: Inspect | null): void {
    if (inspect?.key === this.inspect?.key && inspect?.slot === this.inspect?.slot) return;
    this.inspect = inspect;
    this.renderDetail();
  }

  private update(): void {
    const { kit, primary, secondary } = this.loadout;
    for (const [key, button] of this.kitButtons) {
      const selected = key === kit;
      button.classList.toggle('selected', selected);
      button.setAttribute('aria-pressed', String(selected));
    }
    if (this.primaryKit !== kit) {
      this.primaryKit = kit;
      this.fillTiles(this.primaryGrid, 'primary', kitPrimaries(kit));
    }
    for (const [grid, equipped] of [
      [this.primaryGrid, primary],
      [this.secondaryGrid, secondary],
    ] as const) {
      for (const tile of grid.querySelectorAll<HTMLButtonElement>('.loadoutTile')) {
        const selected = tile.dataset.weapon === equipped;
        tile.classList.toggle('selected', selected);
        tile.setAttribute('aria-pressed', String(selected));
      }
    }
    if (this.inspect?.slot === 'primary' && !kitPrimaries(kit).includes(this.inspect.key)) {
      this.inspect = null;
    }
    this.renderDetail();
  }

  private renderDetail(): void {
    const slot = this.inspect?.slot ?? this.activeSlot;
    const equipped = this.loadout[slot];
    const shown = this.inspect?.key ?? equipped;
    const comparing = shown !== equipped;
    const entry = FIREARM_CATALOG[shown];
    this.detailSlot.textContent = comparing
      ? `${slot.toUpperCase()} · COMPARING TO ${FIREARM_CATALOG[equipped].name.toUpperCase()}`
      : `${slot.toUpperCase()} · EQUIPPED`;
    this.detailName.textContent = entry.name;
    this.detailCategory.textContent = entry.category;
    this.preview.weapon = shown;
    this.classList.toggle('comparing', comparing);

    const now = weaponStats(shown);
    const base = weaponStats(equipped);
    for (const { key } of STAT_DEFINITIONS) {
      const row = this.statRows.get(key);
      if (!row) continue;
      const a = base[key];
      const b = now[key];
      const lo = Math.min(a, b);
      const hi = Math.max(a, b);
      row.base.style.width = `${(comparing ? lo : b) * 100}%`;
      row.delta.style.left = `${lo * 100}%`;
      row.delta.style.width = comparing ? `${(hi - lo) * 100}%` : '0%';
      const change = Math.round((b - a) * 100);
      const trend = !comparing || change === 0 ? 'same' : change > 0 ? 'up' : 'down';
      row.row.dataset.trend = trend;
      row.diff.textContent = trend === 'same' ? '' : `${change > 0 ? '+' : ''}${change}`;
      row.value.textContent = statValueLabel(shown, key);
    }
  }
}

if (!customElements.get('loadout-panel'))
  customElements.define('loadout-panel', LoadoutPanelElement);

/** Full loadout editor (kit, primary, secondary) bound to js/storage/store.ts. */
export function buildLoadoutPanel(): LoadoutPanelElement {
  return new LoadoutPanelElement();
}

function showDialog(dialog: HTMLDialogElement): void {
  if (typeof dialog.showModal === 'function') {
    try {
      dialog.showModal();
      return;
    } catch {
      // fall through: not supported in this environment
    }
  }
  dialog.setAttribute('open', '');
}

function closeDialog(dialog: HTMLDialogElement): void {
  if (typeof dialog.close === 'function' && dialog.open) {
    dialog.close();
    return;
  }
  if (!dialog.hasAttribute('open')) return;
  dialog.removeAttribute('open');
  dialog.dispatchEvent(new Event('close'));
}

let openDialog: HTMLDialogElement | null = null;

/** Same editor in a modal dialog (used from the lobby). onClose fires after it closes. */
export function openLoadoutDialog(onClose?: () => void, inMatch = false): HTMLDialogElement {
  if (openDialog?.isConnected) return openDialog;
  const dialog = el('dialog', 'loadoutDialog');
  dialog.setAttribute('aria-label', 'Loadout');
  const header = el('header', 'loadoutDialogHeader');
  header.append(
    el('span', 'loadoutDialogKicker', 'CUSTOMIZE'),
    el('h2', 'loadoutDialogTitle', 'LOADOUT'),
  );
  if (inMatch) header.append(el('span', 'loadoutDialogCountdown', '15s remaining'));
  const footer = el('footer', 'loadoutDialogFooter');
  const done = el('button', 'loadoutDialogDone');
  done.type = 'button';
  done.append(el('kbd', 'loadoutKey', 'ESC'), document.createTextNode(' DONE'));
  done.addEventListener('click', () => closeDialog(dialog));
  footer.append(done);
  dialog.append(header, buildLoadoutPanel(), footer);
  if (inMatch) bindMatchNavigation(dialog);

  dialog.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' && !(inMatch && event.code === 'KeyE')) return;
    event.preventDefault();
    event.stopPropagation();
    closeDialog(dialog);
  });
  // native ESC handling fires `cancel`; let it close normally
  dialog.addEventListener('close', () => {
    dialog.remove();
    if (openDialog === dialog) openDialog = null;
    onClose?.();
  });
  document.body.append(dialog);
  openDialog = dialog;
  showDialog(dialog);
  if (inMatch) dialog.querySelector<HTMLButtonElement>('.loadoutKit.selected')?.focus();
  else done.focus();
  return dialog;
}

export function closeLoadoutDialog(dialog: HTMLDialogElement): void {
  closeDialog(dialog);
}

/** Compact clickable "LOADOUT · ASSAULT — M4A1 / DESERT EAGLE" card that opens the editor. */
export class LoadoutSummaryElement extends HTMLElement {
  private unsubscribe: (() => void) | null = null;
  private button: HTMLButtonElement | null = null;

  connectedCallback(): void {
    this.classList.add('loadoutSummary');
    if (!this.button) {
      const button = el('button', 'loadoutSummaryButton');
      button.type = 'button';
      button.addEventListener('click', () => openLoadoutDialog(() => button.focus()));
      this.button = button;
      this.append(button);
    }
    this.unsubscribe?.();
    this.unsubscribe = onStoreChange((section) => {
      if (section === 'loadout') this.render();
    });
    this.render();
  }

  disconnectedCallback(): void {
    this.unsubscribe?.();
    this.unsubscribe = null;
  }

  private render(): void {
    const button = this.button;
    if (!button) return;
    const { kit, primary, secondary } = currentLoadout();
    const primaryName = FIREARM_CATALOG[primary].name;
    const secondaryName = FIREARM_CATALOG[secondary].name;
    button.dataset.kit = kit;
    button.setAttribute(
      'aria-label',
      `Loadout: ${KITS[kit].name}, ${primaryName} and ${secondaryName}. Change loadout`,
    );
    const label = el('span', 'loadoutSummaryLabel');
    label.append(
      el('span', 'loadoutSummaryKicker', 'LOADOUT'),
      el('span', 'loadoutSummaryKit', KITS[kit].name),
    );
    const weapon = (key: FirearmKey, name: string): HTMLElement => {
      const node = el('span', 'loadoutSummaryWeapon');
      node.dataset.weapon = key;
      const icon = el('span', 'loadoutSummaryIcon');
      icon.append(buildWeaponIcon(key));
      node.append(icon, el('span', 'loadoutSummaryName', name));
      return node;
    };
    button.replaceChildren(
      buildKitIcon(kit),
      label,
      weapon(primary, primaryName),
      el('span', 'loadoutSummarySep', '/'),
      weapon(secondary, secondaryName),
      el('span', 'loadoutSummaryEdit', 'EDIT'),
    );
  }
}

if (!customElements.get('loadout-summary')) {
  customElements.define('loadout-summary', LoadoutSummaryElement);
}

/** Compact one-line summary card of the current loadout (for lobby/play screens). */
export function buildLoadoutSummary(): LoadoutSummaryElement {
  return new LoadoutSummaryElement();
}
