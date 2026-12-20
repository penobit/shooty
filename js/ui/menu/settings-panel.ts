// SETTINGS screen content: a category list (GRAPHICS / CONTROLS / INTERFACE) on the left,
// option rows in the middle and a description panel for the hovered/focused option on the
// right. The menu shell embeds buildSettingsPanel() in its SETTINGS tab; in-match screens
// use openSettingsDialog(). Values persist through the store (via js/settings/quality.ts).
// Styles: assets/menu/settings.css.
import {
  QUALITY_NAMES,
  QUALITY_PRESETS,
  getQualityName,
  isFpsShown,
  needsReload,
  setFpsShown,
  setQuality,
  type QualityName,
  type QualityPreset,
} from '../../settings/quality.ts';
import { onStoreChange } from '../../storage/store.ts';
import { getExecutionType, setExecutionType } from '../../settings/execution.ts';
import { KEYBIND_GROUPS } from './settings-keybinds.ts';

export type SettingsCategory = 'graphics' | 'controls' | 'interface';

export const SETTINGS_CATEGORIES: readonly { id: SettingsCategory; label: string }[] = [
  { id: 'graphics', label: 'GRAPHICS' },
  { id: 'controls', label: 'CONTROLS' },
  { id: 'interface', label: 'INTERFACE' },
];

interface InfoContent {
  title: string;
  text: string;
  specs?: readonly [string, string][];
}

const CATEGORY_INFO: Record<SettingsCategory, InfoContent> = {
  graphics: {
    title: 'GRAPHICS',
    text: 'Rendering quality. Most options apply instantly; antialiasing and texture resolution apply after a reload.',
  },
  controls: {
    title: 'CONTROLS',
    text: 'Execution preference and keyboard and mouse bindings. Bindings are fixed in this build.',
  },
  interface: {
    title: 'INTERFACE',
    text: 'On-screen elements shown during a match.',
  },
};

const PRESET_TEXT: Record<QualityName, string> = {
  low: 'Lowest render scale, no shadows or lamps. Best for older hardware.',
  medium: 'Balanced quality with shadows and a couple of lamps.',
  high: 'Sharper textures, soft shadows, all lamps and scene decor.',
  ultra: 'Maximum shadow resolution and texture filtering.',
};

function onOff(on: boolean): string {
  return on ? 'ON' : 'OFF';
}

// Pixel ratio as a percentage; presets capped by the display's DPR read "UP TO".
function renderScale(q: QualityPreset): string {
  const base = Math.round(q.pixelRatio(1) * 100);
  const max = Math.round(q.pixelRatio(8) * 100);
  return base === max ? `${base}%` : `UP TO ${max}%`;
}

export function presetSpecs(q: QualityPreset): [string, string][] {
  return [
    ['RENDER SCALE', renderScale(q)],
    ['TEXTURES', `${q.texSize}px`],
    ['ANTIALIASING', onOff(q.antialias)],
    ['SHADOWS', q.shadows ? `${q.shadowSize}px` : 'OFF'],
    ['LAMPS', String(q.pointLights)],
    ['TEXTURE FILTERING', `${q.anisotropy}x`],
    ['REFLECTIONS', onOff(q.environment)],
    ['SCENE DECOR', onOff(q.decor)],
  ];
}

function presetInfo(name: QualityName): InfoContent {
  const q = QUALITY_PRESETS[name];
  return { title: `QUALITY: ${q.label}`, text: PRESET_TEXT[name], specs: presetSpecs(q) };
}

const QUALITY_INFO: InfoContent = {
  title: 'QUALITY PRESET',
  text: 'Overall graphics preset. Higher presets need a faster GPU.',
};
const FPS_INFO: InfoContent = {
  title: 'SHOW FPS COUNTER',
  text: 'Shows the current frame rate in the corner of the screen.',
};
const EXECUTION_INFO: InfoContent = {
  title: 'EXECUTION TYPE',
  text: 'Choose the execution performed against a downed opponent.',
};

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

interface SegOption {
  value: string;
  label: string;
  info?: InfoContent;
}

export class SettingsPanelElement extends HTMLElement {
  private category: SettingsCategory = 'graphics';
  private built = false;
  private unsubscribe: (() => void) | null = null;
  private readonly catButtons = new Map<SettingsCategory, HTMLButtonElement>();
  private body: HTMLElement | null = null;
  private infoTitle: HTMLElement | null = null;
  private infoText: HTMLElement | null = null;
  private infoSpecs: HTMLElement | null = null;
  private pinnedInfo: InfoContent = CATEGORY_INFO.graphics;

  connectedCallback(): void {
    if (!this.built) this.build();
    this.unsubscribe ??= onStoreChange((section) => {
      if (section === 'settings') this.refresh();
    });
    this.refresh();
  }

  disconnectedCallback(): void {
    this.unsubscribe?.();
    this.unsubscribe = null;
  }

  get selectedCategory(): SettingsCategory {
    return this.category;
  }

  selectCategory(category: SettingsCategory): void {
    if (!this.built) this.build();
    this.category = category;
    for (const [id, btn] of this.catButtons) {
      const on = id === category;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-selected', String(on));
      btn.tabIndex = on ? 0 : -1;
    }
    this.renderBody();
    this.pinnedInfo = CATEGORY_INFO[category];
    this.showInfo(this.pinnedInfo);
  }

  /** Re-syncs every control with the stored values without rebuilding the rows. */
  refresh(): void {
    if (!this.built) return;
    const quality = getQualityName();
    const fps = onOff(isFpsShown()).toLowerCase();
    const execution = getExecutionType();
    for (const b of this.querySelectorAll<HTMLButtonElement>('.setOpt')) {
      const group = b.closest<HTMLElement>('[data-setting]')?.dataset.setting;
      const current =
        group === 'quality'
          ? quality
          : group === 'fps'
            ? fps
            : group === 'execution'
              ? execution
              : null;
      const on = b.dataset.value === current;
      b.classList.toggle('active', on);
      b.setAttribute('aria-checked', String(on));
      b.tabIndex = on ? 0 : -1;
    }
    const note = this.querySelector<HTMLElement>('.setNote');
    if (note) note.hidden = !needsReload();
  }

  private build(): void {
    this.built = true;
    this.classList.add('settingsPanel');
    this.replaceChildren();

    const cats = el('nav', 'setCats');
    cats.setAttribute('role', 'tablist');
    cats.setAttribute('aria-label', 'Settings categories');
    for (const { id, label } of SETTINGS_CATEGORIES) {
      const btn = el('button', 'setCat', label);
      btn.type = 'button';
      btn.dataset.category = id;
      btn.setAttribute('role', 'tab');
      btn.addEventListener('click', () => this.selectCategory(id));
      this.catButtons.set(id, btn);
      cats.append(btn);
    }
    cats.addEventListener('keydown', (e) => this.onCategoryKey(e));

    this.body = el('div', 'setBody');
    this.body.setAttribute('role', 'tabpanel');

    const info = el('aside', 'setInfo');
    info.setAttribute('aria-live', 'polite');
    this.infoTitle = el('div', 'setInfoTitle');
    this.infoText = el('p', 'setInfoText');
    this.infoSpecs = el('dl', 'setInfoSpecs');
    info.append(this.infoTitle, this.infoText, this.infoSpecs);

    // Hover/focus anywhere with a data-info target updates the description; leaving the
    // rows restores the category description.
    this.body.addEventListener('pointerleave', () => this.showInfo(this.pinnedInfo));

    this.append(cats, this.body, info);
    this.selectCategory(this.category);
  }

  private onCategoryKey(e: KeyboardEvent): void {
    const dir =
      e.key === 'ArrowDown' || e.key === 'ArrowRight'
        ? 1
        : e.key === 'ArrowUp' || e.key === 'ArrowLeft'
          ? -1
          : 0;
    if (!dir) return;
    e.preventDefault();
    const ids = SETTINGS_CATEGORIES.map((c) => c.id);
    const next = ids[(ids.indexOf(this.category) + dir + ids.length) % ids.length] ?? this.category;
    this.selectCategory(next);
    this.catButtons.get(next)?.focus();
  }

  private renderBody(): void {
    const body = this.body;
    if (!body) return;
    body.replaceChildren(el('div', 'setHead', CATEGORY_INFO[this.category].title));
    if (this.category === 'graphics') {
      body.append(
        this.segRow(
          'quality',
          'QUALITY PRESET',
          QUALITY_INFO,
          QUALITY_NAMES.map((name) => ({
            value: name,
            label: QUALITY_PRESETS[name].label,
            info: presetInfo(name),
          })),
          (value) => setQuality(value),
        ),
      );
      const note = el('div', 'setNote', 'Antialiasing and texture resolution apply after reload');
      note.hidden = true;
      body.append(note);
    } else if (this.category === 'interface') {
      body.append(
        this.segRow(
          'fps',
          'SHOW FPS COUNTER',
          FPS_INFO,
          [
            { value: 'off', label: 'OFF' },
            { value: 'on', label: 'ON' },
          ],
          (value) => setFpsShown(value === 'on'),
        ),
      );
    } else {
      body.append(
        this.segRow(
          'execution',
          'EXECUTION TYPE',
          EXECUTION_INFO,
          [
            { value: 'neck-snap', label: 'NECK SNAP' },
            { value: 'kick-pistol', label: 'KICK AND PISTOL' },
            { value: 'knife', label: 'SLIT THROAT' },
          ],
          setExecutionType,
        ),
      );
      const groups = el('div', 'setBindGroups');
      for (const group of KEYBIND_GROUPS) {
        const section = el('section', 'setBindGroup');
        section.append(el('div', 'setSub', group.title));
        for (const bind of group.binds) {
          const row = el('div', 'setRow setBind');
          const keys = el('span', 'setKeys');
          for (const part of bind.keys.split(' / ')) {
            if (keys.childElementCount) keys.append(el('span', 'setKeySep', '/'));
            keys.append(el('kbd', 'setKey', part));
          }
          row.append(el('span', 'setLabel', bind.action.toUpperCase()), keys);
          this.hoverInfo(row, { title: bind.action.toUpperCase(), text: `Bound to ${bind.keys}.` });
          section.append(row);
        }
        groups.append(section);
      }
      body.append(groups);
    }
    this.refresh();
  }

  private segRow(
    setting: string,
    label: string,
    info: InfoContent,
    options: readonly SegOption[],
    onPick: (value: string) => void,
  ): HTMLElement {
    const row = el('div', 'setRow');
    row.dataset.setting = setting;
    const seg = el('div', 'setSeg');
    seg.setAttribute('role', 'radiogroup');
    seg.setAttribute('aria-label', label);
    for (const opt of options) {
      const b = el('button', 'setOpt', opt.label);
      b.type = 'button';
      b.dataset.value = opt.value;
      b.setAttribute('role', 'radio');
      b.addEventListener('click', () => {
        onPick(opt.value);
        this.refresh();
      });
      if (opt.info) this.hoverInfo(b, opt.info, info);
      seg.append(b);
    }
    seg.addEventListener('keydown', (e) => {
      const dir = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!dir) return;
      e.preventDefault();
      const buttons = [...seg.querySelectorAll<HTMLButtonElement>('.setOpt')];
      const i = buttons.findIndex((b) => b.classList.contains('active'));
      const next = buttons[Math.max(0, Math.min(buttons.length - 1, i + dir))];
      next?.click();
      next?.focus();
    });
    row.append(el('span', 'setLabel', label), seg);
    this.hoverInfo(row, info);
    return row;
  }

  /** `restore` is shown again when the pointer leaves `target` but stays in its row. */
  private hoverInfo(target: HTMLElement, info: InfoContent, restore?: InfoContent): void {
    const show = (e: Event): void => {
      e.stopPropagation();
      this.showInfo(info);
    };
    target.addEventListener('pointerenter', show);
    target.addEventListener('focusin', show);
    if (restore) target.addEventListener('pointerleave', () => this.showInfo(restore));
  }

  private showInfo(info: InfoContent): void {
    if (!this.infoTitle || !this.infoText || !this.infoSpecs) return;
    this.infoTitle.textContent = info.title;
    this.infoText.textContent = info.text;
    this.infoSpecs.replaceChildren();
    for (const [k, v] of info.specs ?? []) {
      const row = el('div', 'setSpec');
      row.append(el('dt', '', k), el('dd', '', v));
      this.infoSpecs.append(row);
    }
    this.infoSpecs.hidden = !info.specs?.length;
  }
}

if (!customElements.get('settings-panel'))
  customElements.define('settings-panel', SettingsPanelElement);

/** Settings screen content: graphics, controls/keybind reference, interface. */
export function buildSettingsPanel(category: SettingsCategory = 'graphics'): SettingsPanelElement {
  const panel = document.createElement('settings-panel') as SettingsPanelElement;
  panel.selectCategory(category);
  return panel;
}

let openDialog: HTMLDialogElement | null = null;

// close() fires 'close'; the fallback covers environments without the dialog API.
function closeDialog(dialog: HTMLDialogElement): void {
  if (typeof dialog.close === 'function') {
    dialog.close();
    return;
  }
  if (!dialog.hasAttribute('open')) return;
  dialog.removeAttribute('open');
  dialog.dispatchEvent(new Event('close'));
}

/** Closes the settings dialog opened by openSettingsDialog(), if any. */
export function closeSettingsDialog(): void {
  if (openDialog) closeDialog(openDialog);
}

/**
 * Modal settings dialog (pause screens). CLOSE or ESC closes it; ESC does not reach the
 * game's own key handlers. `onClose` runs once after the dialog is removed.
 */
export function openSettingsDialog(onClose?: () => void): HTMLDialogElement {
  if (openDialog) return openDialog;
  const dialog = el('dialog', 'settingsDialog');
  dialog.setAttribute('aria-label', 'Settings');

  const head = el('div', 'setDialogHead');
  head.append(el('div', 'setDialogKicker', 'OPTIONS'), el('div', 'setDialogTitle', 'SETTINGS'));

  const bar = el('div', 'setDialogBar');
  const close = el('button', 'setDialogClose');
  close.type = 'button';
  close.append(el('kbd', 'setKey', 'ESC'), document.createTextNode(' CLOSE'));
  close.addEventListener('click', () => closeDialog(dialog));
  bar.append(close);

  dialog.append(head, buildSettingsPanel(), bar);

  dialog.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    closeDialog(dialog);
  });
  // Native ESC handling (fires 'cancel' then 'close').
  dialog.addEventListener('cancel', (e) => {
    e.preventDefault();
    closeDialog(dialog);
  });
  dialog.addEventListener(
    'close',
    () => {
      dialog.remove();
      if (openDialog === dialog) openDialog = null;
      onClose?.();
    },
    { once: true },
  );

  document.body.append(dialog);
  openDialog = dialog;
  if (typeof dialog.showModal === 'function') dialog.showModal();
  else dialog.setAttribute('open', '');
  return dialog;
}
