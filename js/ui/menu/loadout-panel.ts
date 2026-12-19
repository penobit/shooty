import { FIREARM_CATALOG, type FirearmKey } from '../../weapons/catalog.ts';
import { GRENADES, GRENADE_KINDS, type GrenadeKind } from '../../weapons/grenades.ts';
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
import { SKINS, isSkinKey } from '../../skins/definitions.ts';
import {
  CUSTOMIZATION_OPTIONS,
  DEFAULT_CUSTOMIZATION,
  type CustomizationSlot,
  type WeaponCustomization,
} from '../../weapons/customization.ts';
import {
  STAT_DEFINITIONS,
  loadoutWithKit,
  statValueLabel,
  weaponStats,
  type StatKey,
} from './loadout-stats.ts';

export type LoadoutSlot = 'primary' | 'secondary';

const SVG_NS = 'http://www.w3.org/2000/svg';

/** Distinct canister silhouettes for grenade tiles and the detail preview. */
export function buildGrenadeIcon(kind: Exclude<GrenadeKind, 'explosive'>): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 64 96');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('loadoutGrenadeIcon');
  const body = document.createElementNS(SVG_NS, 'path');
  body.setAttribute(
    'd',
    kind === 'flash'
      ? 'M20 26 H44 L47 33 V82 Q47 89 40 89 H24 Q17 89 17 82 V33 Z'
      : 'M19 30 H45 L48 37 V79 Q48 87 41 87 H23 Q16 87 16 79 V37 Z',
  );
  body.setAttribute('fill', kind === 'flash' ? '#9eaab3' : '#718680');
  body.setAttribute('stroke', 'currentColor');
  body.setAttribute('stroke-width', '2');
  const detail = document.createElementNS(SVG_NS, 'path');
  detail.setAttribute(
    'd',
    kind === 'flash'
      ? 'M20 44 H44 M20 69 H44 M26 34 V80 M38 34 V80 M23 24 V16 H41 V24 M40 17 L51 12 L54 15 L45 31 M24 16 Q15 7 11 15 Q9 22 17 24'
      : 'M19 48 H45 M19 60 H45 M23 29 V20 H41 V29 M39 21 L51 16 L53 19 L45 34 M24 20 Q15 11 11 19 Q9 26 17 28',
  );
  detail.setAttribute('fill', 'none');
  detail.setAttribute('stroke', 'currentColor');
  detail.setAttribute('stroke-width', '3');
  detail.setAttribute('stroke-linecap', 'round');
  svg.append(body, detail);
  return svg;
}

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

interface Inspect {
  slot: LoadoutSlot;
  key: FirearmKey;
}

function choiceName(choice: string): string {
  if (isSkinKey(choice)) return SKINS[choice].name.toUpperCase();
  return choice === 'default' ? 'STANDARD' : choice.toUpperCase();
}

function optionDescription(slot: CustomizationSlot, choice: string): string {
  if (slot === 'camo')
    return choice === 'default'
      ? 'ORIGINAL FINISH'
      : isSkinKey(choice)
        ? 'OPERATOR SOLID COLOR'
        : 'TACTICAL FINISH';
  const descriptions: Record<string, string> = {
    'barrel:long': '+ DAMAGE  /  − RECOIL CONTROL & AIM SPEED',
    'barrel:short': '+ AIM SPEED & RECOIL CONTROL  /  − DAMAGE',
    'scope:reflex': '+ AIM SPEED  /  − AIMED ACCURACY',
    'scope:magnified': '+ ZOOM  /  − AIM SPEED',
    'stock:heavy': '+ RECOIL CONTROL  /  − MOBILITY & AIM SPEED',
    'stock:light': '+ MOBILITY & AIM SPEED  /  − RECOIL CONTROL',
    'stock:none': '+ MOBILITY & AIM SPEED  /  −− RECOIL CONTROL',
    'grip:vertical': '+ RECOIL CONTROL  /  − HIP ACCURACY',
    'grip:angled': '+ HIP ACCURACY  /  − RECOIL CONTROL',
    'magazine:extended': '+ CAPACITY  /  − MOBILITY & RELOAD SPEED',
    'magazine:fast': '+ RELOAD SPEED  /  − CAPACITY',
  };
  return descriptions[`${slot}:${choice}`] ?? 'NO MODIFIERS';
}

/**
 * Class + loadout editor: CLASS cards (left), PRIMARY / SECONDARY weapon tiles (middle) and the
 * selected weapon's turntable preview with stat bars (right). Every pick saves via setLoadout.
 */
export class LoadoutPanelElement extends HTMLElement {
  private loadout: Loadout = currentLoadout();
  private activeSlot: LoadoutSlot = 'primary';
  private inspect: Inspect | null = null;
  private grenadeInspect: Exclude<GrenadeKind, 'explosive'> | null = null;
  private grenadeActive = false;
  private unsubscribe: (() => void) | null = null;

  private readonly kitButtons = new Map<KitKey, HTMLButtonElement>();
  private readonly primaryGrid = el('div', 'loadoutTiles');
  private readonly secondaryGrid = el('div', 'loadoutTiles');
  private readonly grenadeGrid = el('div', 'loadoutTiles');
  private primaryKit: KitKey | null = null;
  private readonly detailSlot = el('div', 'loadoutDetailSlot');
  private readonly detailName = el('h3', 'loadoutDetailName');
  private readonly detailCategory = el('div', 'loadoutDetailCategory');
  private readonly preview = new LoadoutWeaponPreviewElement();
  private readonly grenadePreview = el('div', 'loadoutPreview loadoutGrenadePreview');
  private readonly customizeButton = el('button', 'loadoutCustomize', 'CUSTOMIZE WEAPON  →');
  private readonly stats = el('div', 'loadoutStats');
  private readonly gunsmith = el('section', 'gunsmith');
  private readonly gunsmithPreview = new LoadoutWeaponPreviewElement();
  private readonly gunsmithName = el('h2', 'gunsmithName');
  private readonly gunsmithParts = el('div', 'gunsmithParts');
  private readonly gunsmithPicker = el('div', 'gunsmithPicker');
  private readonly gunsmithStats = el('div', 'gunsmithStats');
  private editing = false;
  private activePart: CustomizationSlot = 'barrel';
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
    this.grenadeActive = false;
    this.grenadeInspect = null;
    this.inspect = null;
    const customization = { ...this.loadout.customization };
    if (this.loadout[slot] !== key) delete customization[slot];
    const next = { ...this.loadout, [slot]: key };
    if (Object.keys(customization).length) next.customization = customization;
    else delete next.customization;
    this.commit(next);
  }

  selectGrenade(grenade: Exclude<GrenadeKind, 'explosive'>): void {
    this.grenadeActive = true;
    this.grenadeInspect = null;
    this.commit({ ...this.loadout, grenade });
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
    this.grenadeGrid.setAttribute('role', 'group');
    this.grenadeGrid.setAttribute('aria-label', 'Grenade');
    for (const kind of GRENADE_KINDS) {
      if (kind === 'explosive') continue;
      const button = el('button', 'loadoutTile');
      button.type = 'button';
      button.dataset.grenade = kind;
      const icon = el('span', 'loadoutTileIcon');
      icon.append(buildGrenadeIcon(kind));
      button.append(
        icon,
        el('span', 'loadoutTileName', GRENADES[kind].name),
        el('span', 'loadoutTileCategory', 'SECONDARY GRENADE'),
      );
      button.addEventListener('click', () => this.selectGrenade(kind));
      const inspect = (): void => {
        this.grenadeInspect = kind;
        this.renderDetail();
      };
      button.addEventListener('mouseenter', inspect);
      button.addEventListener('focus', inspect);
      this.grenadeGrid.append(button);
    }
    this.grenadeGrid.addEventListener('mouseleave', () => {
      this.grenadeInspect = null;
      this.renderDetail();
    });
    this.grenadeGrid.addEventListener('focusout', (event) => {
      if (!this.grenadeGrid.contains(event.relatedTarget as Node | null)) {
        this.grenadeInspect = null;
        this.renderDetail();
      }
    });
    bindArrowNavigation(this.grenadeGrid);
    slots.append(el('h2', 'loadoutHeading', 'SECONDARY GRENADE · 2 PER SPAWN'), this.grenadeGrid);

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
    const customize = this.customizeButton;
    customize.type = 'button';
    customize.addEventListener('click', () => {
      this.inspect = null;
      this.editing = true;
      this.classList.add('is-customizing');
      this.renderDetail();
    });
    detail.append(info, this.preview, this.grenadePreview, this.stats, customize);

    this.buildGunsmith();
    this.append(classes, slots, detail, this.gunsmith);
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
    if (inspect) {
      this.grenadeActive = false;
      this.grenadeInspect = null;
    }
    if (inspect?.key === this.inspect?.key && inspect?.slot === this.inspect?.slot) return;
    this.inspect = inspect;
    this.renderDetail();
  }

  private update(): void {
    const { kit, primary, secondary } = this.loadout;
    for (const button of this.grenadeGrid.querySelectorAll<HTMLButtonElement>('button')) {
      const selected = button.dataset.grenade === (this.loadout.grenade ?? 'flash');
      button.classList.toggle('selected', selected);
      button.setAttribute('aria-pressed', String(selected));
    }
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
    const grenade =
      this.grenadeInspect ?? (this.grenadeActive ? (this.loadout.grenade ?? 'flash') : null);
    this.preview.hidden = grenade !== null;
    this.grenadePreview.hidden = grenade === null;
    this.stats.hidden = grenade !== null;
    this.customizeButton.hidden = grenade !== null;
    if (grenade) {
      this.detailSlot.textContent =
        grenade === (this.loadout.grenade ?? 'flash')
          ? 'SECONDARY GRENADE · EQUIPPED'
          : 'SECONDARY GRENADE · PREVIEW';
      this.detailName.textContent = GRENADES[grenade].name;
      this.detailCategory.textContent =
        grenade === 'flash' ? 'BLINDS PLAYERS · 2 PER SPAWN' : 'BLOCKS VISION · 2 PER SPAWN';
      this.grenadePreview.setAttribute('role', 'img');
      this.grenadePreview.setAttribute('aria-label', `${GRENADES[grenade].name} preview`);
      this.grenadePreview.replaceChildren(buildGrenadeIcon(grenade));
      return;
    }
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
    this.preview.customization = comparing ? undefined : this.loadout.customization?.[slot];
    if (this.editing) this.renderGunsmith();
    this.classList.toggle('comparing', comparing);

    const build = this.loadout.customization?.[slot];
    const now = weaponStats(shown, comparing ? undefined : build);
    const base = weaponStats(equipped, build);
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
      row.value.textContent = statValueLabel(shown, key, comparing ? undefined : build);
    }
  }

  private buildGunsmith(): void {
    this.gunsmithPreview.gunsmith = true;
    this.gunsmith.setAttribute('aria-label', 'Weapon customization');
    const header = el('header', 'gunsmithHeader');
    const back = el('button', 'gunsmithBack', '←  LOADOUT');
    back.type = 'button';
    back.addEventListener('click', () => {
      this.editing = false;
      this.classList.remove('is-customizing');
    });
    const title = el('div', '');
    title.append(
      el('div', 'gunsmithEyebrow', 'WEAPON CUSTOMIZATION / GUNSMITH'),
      this.gunsmithName,
    );
    header.append(back, title, el('div', 'gunsmithHint', 'SELECT A PART TO CUSTOMIZE'));
    const stage = el('div', 'gunsmithStage');
    this.gunsmithParts.setAttribute('role', 'group');
    this.gunsmithParts.setAttribute('aria-label', 'Weapon parts');
    stage.append(this.gunsmithPreview, this.gunsmithParts, this.gunsmithStats);
    this.gunsmithPicker.setAttribute('aria-label', 'Part options');
    this.gunsmith.append(header, stage, this.gunsmithPicker);
  }

  private renderGunsmith(): void {
    const slot = this.activeSlot;
    const weapon = this.loadout[slot];
    const build = this.loadout.customization?.[slot] ?? DEFAULT_CUSTOMIZATION;
    this.gunsmithName.textContent = FIREARM_CATALOG[weapon].name;
    this.gunsmithPreview.weapon = weapon;
    this.gunsmithPreview.customization = this.loadout.customization?.[slot];
    this.gunsmithParts.replaceChildren();
    for (const key of Object.keys(CUSTOMIZATION_OPTIONS) as CustomizationSlot[]) {
      const button = el('button', `gunsmithPart gunsmithPart-${key}`);
      button.type = 'button';
      button.dataset.part = key;
      button.setAttribute('aria-pressed', String(this.activePart === key));
      button.classList.toggle('selected', this.activePart === key);
      button.append(
        el('span', 'gunsmithPartLabel', key === 'magazine' ? 'MAGAZINE' : key.toUpperCase()),
        el('strong', '', choiceName(build[key])),
      );
      button.addEventListener('click', () => {
        this.activePart = key;
        this.renderGunsmith();
        this.gunsmithParts.querySelector<HTMLButtonElement>(`[data-part="${key}"]`)?.focus();
      });
      this.gunsmithParts.append(button);
    }
    this.gunsmithStats.replaceChildren(el('div', 'gunsmithStatsTitle', 'WEAPON STATS'));
    const stats = weaponStats(weapon, this.loadout.customization?.[slot]);
    for (const { key, label } of STAT_DEFINITIONS) {
      const row = el('div', 'gunsmithStat');
      const bar = el('span', 'gunsmithStatBar');
      const fill = el('span', 'gunsmithStatFill');
      fill.style.width = `${stats[key] * 100}%`;
      bar.append(fill);
      row.append(
        el('span', '', label),
        bar,
        el('b', '', statValueLabel(weapon, key, this.loadout.customization?.[slot])),
      );
      this.gunsmithStats.append(row);
    }
    const head = el('div', 'gunsmithPickerHead');
    head.append(
      el('div', 'gunsmithPickerTitle', `${this.activePart.toUpperCase()} / SELECT OPTION`),
      el(
        'div',
        'gunsmithPickerHint',
        this.activePart === 'camo'
          ? 'COSMETIC ONLY · NO STAT CHANGES'
          : 'CHOOSE A SETUP TO SEE ITS TRADE-OFFS',
      ),
    );
    const list = el('div', 'gunsmithOptions');
    list.setAttribute('role', 'group');
    list.setAttribute('aria-label', `${this.activePart} options`);
    list.addEventListener('keydown', (event) => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      const buttons = Array.from(list.querySelectorAll<HTMLButtonElement>('button'));
      const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
      if (index < 0) return;
      event.preventDefault();
      buttons[
        (index + (event.key === 'ArrowRight' ? 1 : -1) + buttons.length) % buttons.length
      ]?.focus();
    });
    list.addEventListener(
      'wheel',
      (event) => {
        if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
        const next = Math.max(
          0,
          Math.min(list.scrollWidth - list.clientWidth, list.scrollLeft + event.deltaY),
        );
        if (next !== list.scrollLeft) {
          event.preventDefault();
          list.scrollLeft = next;
        }
      },
      { passive: false },
    );
    for (const choice of CUSTOMIZATION_OPTIONS[this.activePart]) {
      const option = el('button', 'gunsmithOption');
      option.type = 'button';
      option.dataset.choice = choice;
      const selected = build[this.activePart] === choice;
      option.classList.toggle('selected', selected);
      option.setAttribute('aria-pressed', String(selected));
      if (this.activePart === 'camo') {
        const swatch = el('span', 'gunsmithSwatch');
        const colors: Record<string, string> = {
          default: '#323a3e',
          desert: '#b69b67',
          woodland: '#58683f',
          urban: '#737e83',
        };
        swatch.style.backgroundColor = isSkinKey(choice)
          ? `#${SKINS[choice].color.toString(16).padStart(6, '0')}`
          : (colors[choice] ?? '#323a3e');
        option.append(swatch);
      } else option.append(el('span', 'gunsmithOptionIndex', choice === 'default' ? '—' : '+'));
      option.append(
        el('strong', '', choiceName(choice)),
        el('span', 'gunsmithOptionDescription', optionDescription(this.activePart, choice)),
      );
      option.addEventListener('click', () => {
        const next = { ...build, [this.activePart]: choice } as WeaponCustomization;
        this.commit({
          ...this.loadout,
          customization: { ...this.loadout.customization, [slot]: next },
        });
        this.gunsmithPicker.querySelector<HTMLButtonElement>(`[data-choice="${choice}"]`)?.focus();
      });
      list.append(option);
    }
    this.gunsmithPicker.replaceChildren(head, list);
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
    if (event.key !== 'Escape' && !(inMatch && event.code === 'KeyL')) return;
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
