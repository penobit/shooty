// <menu-shell>: the frame every menu screen lives in (top nav + player card, title block,
// content stage, optional side column, bottom action bar). Rendered into the #msg overlay,
// which sits transparently above the live 3D canvas.
import { mountMenuStage } from '../lobby/menu-stage.ts';
import type { MenuAction, MenuLayout, MenuScreen, MenuTab } from './types.ts';
import './player-card.ts';

export interface MenuShellElement extends HTMLElement {
  setActions(actions: MenuAction[]): void;
  setStatus(text: string, kind?: 'info' | 'error'): void;
}

export const MENU_TABS: ReadonlyArray<{ tab: MenuTab; label: string }> = [
  { tab: 'play', label: 'PLAY' },
  { tab: 'multiplayer', label: 'MULTIPLAYER' },
  { tab: 'loadout', label: 'LOADOUT' },
  { tab: 'character', label: 'OPERATOR' },
  { tab: 'settings', label: 'SETTINGS' },
];

// Escape releases pointer lock and (through input.ts) opens the pause menu in the same
// gesture; ignore ESC this long after a render so that press can't also trigger an action.
const ESC_GRACE_MS = 300;

/** Keep the menu's desktop-sized controls proportional to both viewport dimensions. */
export function menuScale(width: number, height: number): number {
  return Math.max(0.01, Math.min(width / 1280, height / 900));
}

function updateMenuScale(): void {
  const viewport = window.visualViewport;
  const width = viewport?.width ?? window.innerWidth;
  const height = viewport?.height ?? window.innerHeight;
  document.documentElement.style.setProperty('--menu-scale', String(menuScale(width, height)));
}

updateMenuScale();
window.addEventListener('resize', updateMenuScale);
window.visualViewport?.addEventListener('resize', updateMenuScale);

const tabHandlers = new Map<MenuTab, () => void>();

/** Top-nav tab handlers; the shell calls them when a tab is clicked. */
export function registerTabHandler(tab: MenuTab, fn: () => void): void {
  tabHandlers.set(tab, fn);
}

/** Canonical key name for an action hint: 'Esc'/'Escape' -> 'ESC', 'enter' -> 'ENTER', 'l' -> 'L'. */
export function normalizeKey(key: string): string {
  const k = key.trim().toUpperCase();
  if (k === 'ESCAPE') return 'ESC';
  if (k === 'RETURN') return 'ENTER';
  if (k === ' ' || k === 'SPACEBAR') return 'SPACE';
  return k;
}

/** Key name for a keyboard event, layout independent for letters and digits. */
export function eventKeyName(e: KeyboardEvent): string {
  const code = e.code;
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit[0-9]$/.test(code)) return code.slice(5);
  if (code === 'NumpadEnter') return 'ENTER';
  return normalizeKey(e.key === ' ' ? 'SPACE' : e.key);
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  if (target.closest('input, textarea, select')) return true;
  return target instanceof HTMLElement && target.isContentEditable;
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

class MenuShell extends HTMLElement implements MenuShellElement {
  private actions: MenuAction[] = [];
  private actionBar: HTMLElement = el('div', 'msActions');
  private ctaHost: HTMLElement | null = null;
  private buttons: HTMLButtonElement[] = [];
  private layout: MenuLayout = 'panel';
  private statusEl: HTMLElement = el('div', 'msStatus');
  private shownAt = 0;

  render(screen: MenuScreen): void {
    this.shownAt = performance.now();
    this.dataset['tab'] = screen.tab ?? 'none';

    const fx = el('div', 'msFx');
    fx.setAttribute('aria-hidden', 'true');
    fx.append(el('div', 'msVignette'), el('div', 'msScan'), el('div', 'msSweep'));

    const top = el('header', 'msTop');
    const brand = el('div', 'msBrand');
    brand.append(el('span', 'msLogo', 'SHOOTY'), el('span', 'msLogoTag', 'TACTICAL'));
    top.append(brand);
    if (screen.tab !== null) top.append(this.buildNav(screen.tab));
    top.append(el('span', 'msTopSpacer'), document.createElement('player-card'));

    this.layout = screen.layout ?? 'panel';
    this.dataset['layout'] = this.layout;
    this.toggleAttribute('data-dock-primary', screen.dockPrimary === true);
    const titleBlock = el('div', 'msTitleBlock');
    if (screen.kicker) titleBlock.append(el('div', 'msKicker', screen.kicker));
    titleBlock.append(el('h1', 'msTitle', screen.title));
    if (screen.subtitle) titleBlock.append(el('p', 'msSubtitle', screen.subtitle));

    const stage = el('div', 'msStage');
    stage.append(...screen.content);
    const body = el('div', 'msBody');
    const overStage = this.layout !== 'panel';
    if (this.layout === 'lobby') {
      // title top-left, status top-centre, roster top-right (the squad stands in between)
      body.classList.add('msLobbyBody');
      const side = el('aside', 'msRoster');
      side.append(...(screen.side ?? []));
      body.append(titleBlock, stage, side);
    } else {
      const main = el('section', 'msMain');
      main.append(titleBlock, stage);
      body.append(main);
      if (!overStage && screen.side && screen.side.length > 0) {
        body.classList.add('hasSide');
        const side = el('aside', 'msSide');
        side.append(...screen.side);
        body.append(side);
      }
    }

    const bottom = el('footer', 'msBottom');
    this.statusEl = el('div', 'msStatus');
    this.statusEl.setAttribute('role', 'status');
    this.statusEl.hidden = true;
    this.actionBar = el('div', 'msActions');
    let externalDock: HTMLElement | null = null;
    if (overStage || screen.dockPrimary) {
      const left = el('div', 'msBottomLeft');
      if (screen.bottomLeft && screen.bottomLeft.length > 0) {
        const card = el('div', 'msCorner');
        card.append(...screen.bottomLeft);
        left.append(card);
      }
      left.append(this.statusEl, this.actionBar);
      const dock = el('div', 'msCtaDock');
      if (screen.ctaInfo && screen.ctaInfo.length > 0) {
        const info = el('div', 'msCtaInfo');
        info.append(...screen.ctaInfo);
        dock.append(info);
      }
      this.ctaHost = el('div', 'msCtaHost');
      dock.append(this.ctaHost);
      bottom.append(left);
      if (screen.dockPrimary && !overStage) externalDock = dock;
      else bottom.append(dock);
    } else {
      this.ctaHost = null;
      bottom.append(this.statusEl, this.actionBar);
    }

    this.replaceChildren(fx, top, body, bottom);
    if (externalDock) this.append(externalDock);
    this.setActions(screen.actions);
  }

  private buildNav(active: MenuTab): HTMLElement {
    const nav = el('nav', 'msNav');
    nav.setAttribute('aria-label', 'Main menu');
    for (const { tab, label } of MENU_TABS) {
      const button = el('button', 'msTab', label);
      button.type = 'button';
      button.dataset['tab'] = tab;
      if (tab === active) {
        button.classList.add('active');
        button.setAttribute('aria-current', 'page');
      }
      button.addEventListener('click', () => {
        if (tab !== active) tabHandlers.get(tab)?.();
      });
      nav.append(button);
    }
    return nav;
  }

  setActions(actions: MenuAction[]): void {
    this.actions = actions;
    const cta = this.ctaHost ? actions.findIndex((a) => a.primary === true) : -1;
    this.buttons = actions.map((action, index) => {
      const button = el('button', 'msAction');
      button.type = 'button';
      button.dataset['action'] = action.id;
      if (action.elementId) button.id = action.elementId;
      if (action.primary) button.classList.add('primary');
      if (index === cta) button.classList.add('msCta');
      button.disabled = action.disabled === true;
      if (action.key) {
        const kbd = el('kbd', 'msKey', normalizeKey(action.key));
        button.append(kbd);
        button.setAttribute('aria-keyshortcuts', normalizeKey(action.key));
      }
      button.append(el('span', 'msLabel', action.label));
      button.addEventListener('click', () => {
        if (!button.disabled) action.onSelect();
      });
      return button;
    });
    const cur = this.buttons[cta];
    this.ctaHost?.replaceChildren(...(cur ? [cur] : []));
    this.actionBar.replaceChildren(...this.buttons.filter((_, index) => index !== cta));
  }

  setStatus(text: string, kind: 'info' | 'error' = 'info'): void {
    this.statusEl.textContent = text;
    this.statusEl.hidden = text === '';
    this.statusEl.classList.toggle('error', kind === 'error');
  }

  /** Runs the action bound to this key; true when one matched. */
  handleKey(e: KeyboardEvent): boolean {
    const name = eventKeyName(e);
    const index = this.actions.findIndex(
      (a) => a.key !== undefined && normalizeKey(a.key) === name,
    );
    const action = this.actions[index];
    if (!action) return false;
    e.preventDefault();
    e.stopPropagation();
    if (action.disabled || e.repeat) return true;
    if (name === 'ESC' && performance.now() - this.shownAt < ESC_GRACE_MS) return true;
    // Click the button rather than calling onSelect directly, so delegated listeners on #msg
    // (game-flow.ts reacts to #menuBtn / #quitBtn) see keyboard activation too.
    const button = this.buttons[index];
    if (button) button.click();
    else action.onSelect();
    return true;
  }
}

if (!customElements.get('menu-shell')) customElements.define('menu-shell', MenuShell);

let active: MenuShell | null = null;

function overlayHost(): HTMLElement {
  const host = document.getElementById('msg');
  if (!host) throw new Error('#msg overlay missing');
  return host;
}

/** The shell currently on screen (connected and its overlay visible), if any. */
export function getActiveShell(): MenuShellElement | null {
  if (!active?.isConnected) return null;
  const host = active.parentElement;
  if (!host || host.hidden || host.classList.contains('hidden')) return null;
  return active;
}

let hostObserver: MutationObserver | null = null;
let observedHost: HTMLElement | null = null;

function overlayHidden(host: HTMLElement): boolean {
  return host.hasAttribute('hidden') || host.classList.contains('hidden');
}

// Whoever hides the overlay (match start, resume ...) wants the game world back, so the stage
// follows: it goes 'off' the moment #msg is hidden, whichever module hid it.
function watchOverlay(host: HTMLElement): void {
  if (observedHost === host) return;
  hostObserver?.disconnect();
  observedHost = host;
  hostObserver = new MutationObserver(() => {
    if (!overlayHidden(host)) return;
    const stage = mountMenuStage();
    if (stage.modeKind !== 'off') stage.setMode({ kind: 'off' });
  });
  hostObserver.observe(host, { attributes: true, attributeFilter: ['class', 'hidden'] });
}

/** Render a screen into the #msg overlay (replacing what is there) and show the overlay. */
export function showMenuScreen(screen: MenuScreen): MenuShellElement {
  const host = overlayHost();
  watchOverlay(host);
  const existing = host.firstElementChild;
  const shell =
    existing instanceof MenuShell && host.childElementCount === 1
      ? existing
      : (document.createElement('menu-shell') as MenuShell);
  if (shell !== existing || host.childElementCount !== 1) host.replaceChildren(shell);
  shell.render(screen);
  host.classList.remove('hidden');
  host.hidden = false;
  mountMenuStage().setMode(screen.stage ?? { kind: 'showcase' });
  active = shell;
  return shell;
}

function onKeyDown(e: KeyboardEvent): void {
  const shell = getActiveShell();
  if (!(shell instanceof MenuShell)) return;
  if (document.pointerLockElement) return; // in game: the overlay is hidden anyway
  if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
  if (isTypingTarget(e.target)) return;
  if (document.querySelector('dialog[open]')) return; // a modal owns the keyboard
  // ENTER / SPACE on a focused button activate that button natively.
  const name = eventKeyName(e);
  if ((name === 'ENTER' || name === 'SPACE') && e.target instanceof Element) {
    if (e.target.closest('button, a[href], [role="button"]')) return;
  }
  shell.handleKey(e);
}

// Capture on window so menu keys win over the gameplay listeners on document (e.g. R restart).
window.addEventListener('keydown', onKeyDown, true);
