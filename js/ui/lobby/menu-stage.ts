// <menu-stage>: the full-screen 3D backdrop behind every menu (Call of Duty MWIII style).
// The game map is never visible behind menus; this stage replaces it:
//  - 'showcase': the local player's operator up close in a dark lab hangar, holding the
//                primary from the stored loadout (updates live when the loadout changes)
//  - 'lobby':    everyone who joined, full-body, local player front, joiners walking in,
//                leavers fading out, with minimal nameplates (name + ready tick). Team
//                modes group each team in its own cluster (team 0 left, team 1 right);
//                free for all / solo search stand in one V.
//  - 'off':      hidden (in-match pause shows the game world behind the menu)
// One WebGL renderer / context (LineupStage) is created on first use and reused for every
// mode; switching between showcase and lobby fades through black. Without WebGL (jsdom,
// blocked GPU) a CSS gradient backdrop with soldier silhouettes is shown instead.
import { getLoadout, getProfile, onStoreChange } from '../../storage/store.ts';
import type { LineupMember } from './lineup.ts';
import { createSilhouette, teamCss } from './lineup-plate.ts';
import {
  assignSlots,
  assignTeamSlots,
  slotsLeftToRight,
  teamSeatCount,
  type SlotLayout,
  type TeamSlotMember,
} from './lineup-slots.ts';
import type { LineupStage } from './lineup-stage.ts';
import { isMenuStageActive, setMenuStageActive } from './menu-stage-state.ts';

export { isMenuStageActive };

export type MenuStageMode =
  /** The local player's operator up close (loadout from js/storage/store.ts). */
  | { kind: 'showcase' }
  /**
   * Everyone in the lobby. `maxSlots` is the total in a V (free for all) or the seats per
   * team when members carry teams (grouped layout).
   */
  | { kind: 'lobby'; members: readonly LineupMember[]; maxSlots: number; searching?: boolean }
  /** Stage hidden (in-match pause shows the game world behind a dark blur). */
  | { kind: 'off' };

export interface MenuStageElement extends HTMLElement {
  setMode(mode: MenuStageMode): void;
  readonly modeKind: MenuStageMode['kind'];
  /** '3d' WebGL stage, '2d' CSS fallback, null while nothing has been shown yet. */
  readonly renderMode: '3d' | '2d' | null;
}

/** The part of LineupStage the menu stage drives (lets tests pass a fake). */
export type MenuStageRenderer = Pick<
  LineupStage,
  | 'canvas'
  | 'setVariant'
  | 'setTeam'
  | 'setLayout'
  | 'setSlotCount'
  | 'setSize'
  | 'sync'
  | 'render'
  | 'memberAnchor'
  | 'slotAnchor'
  | 'rotateShowcase'
> &
  Partial<Pick<LineupStage, 'memberAt'>>;

export type MenuStageFactory = () => MenuStageRenderer;

export const BODY_CLASS = 'menu-stage-on';
/** Duration of each half of the fade-through-black between showcase and lobby (ms). */
export const FADE_MS = 220;
const FRAME_DT_MAX = 0.05;
const DRAG_SCALE = 0.01;
const MOMENTUM_DECAY = 5;
const MOMENTUM_MAX = 8;
const MOMENTUM_STALE_MS = 100;
const SHOWCASE_ID = '__menu-stage-local';

let stageFactory: MenuStageFactory | null = null;
let stageModule: Promise<typeof import('./lineup-stage.ts')> | null = null;
let instance: MenuStage | null = null;

/** Overrides how the WebGL stage is created (tests; null restores the default). */
export function setMenuStageFactory(factory: MenuStageFactory | null): void {
  stageFactory = factory;
}

function webglLikelyAvailable(): boolean {
  return (
    typeof window !== 'undefined' &&
    (typeof window.WebGL2RenderingContext !== 'undefined' ||
      typeof window.WebGLRenderingContext !== 'undefined')
  );
}

function isTeamLobby(members: readonly LineupMember[]): boolean {
  return members.length > 0 && members.every((m) => m.team !== null);
}

function lobbyLayout(members: readonly LineupMember[]): SlotLayout {
  return isTeamLobby(members) ? 'teams' : 'v';
}

function hasTeam(m: LineupMember): m is LineupMember & TeamSlotMember {
  return m.team !== null;
}

function lobbyTeam(members: readonly LineupMember[]): LineupMember['team'] {
  return (members.find((m) => m.isMe) ?? members[0])?.team ?? null;
}

function createMiniPlate(): HTMLElement {
  const plate = document.createElement('div');
  plate.className = 'msp';
  const name = document.createElement('span');
  name.className = 'msp-name';
  const tick = document.createElement('span');
  tick.className = 'msp-tick';
  tick.setAttribute('aria-hidden', 'true');
  tick.textContent = '✔';
  plate.append(name, tick);
  return plate;
}

function updateMiniPlate(plate: HTMLElement, member: LineupMember): void {
  const name = plate.querySelector('.msp-name');
  // player names are user input: textContent only
  if (name && name.textContent !== member.name) name.textContent = member.name;
  plate.classList.toggle('is-ready', member.ready);
  plate.classList.toggle('is-me', member.isMe);
  plate.style.setProperty('--team', teamCss(member.team));
}

function placePlate(plate: HTMLElement, x: number, y: number, alpha: number): void {
  const transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -100%)`;
  if (plate.style.transform !== transform) plate.style.transform = transform;
  const opacity = alpha.toFixed(2);
  if (plate.style.opacity !== opacity) plate.style.opacity = opacity;
  plate.style.visibility = alpha < 0.02 ? 'hidden' : '';
}

class MenuStage extends HTMLElement implements MenuStageElement {
  private mode: MenuStageMode = { kind: 'off' };
  /** Kind last pushed to the renderer / fallback (lags `mode` during a fade). */
  private appliedKind: MenuStageMode['kind'] = 'off';
  private stage: MenuStageRenderer | null = null;
  private currentRender: '3d' | '2d' | null = null;
  private loadRequested = false;
  private slots = new Map<string, number>();
  private slotLayout: SlotLayout = 'v';
  private readonly plates = new Map<string, HTMLElement>();
  private readonly plateLayer: HTMLElement;
  private readonly fallback: HTMLElement;
  private readonly fadeEl: HTMLElement;
  private fadeTimer: ReturnType<typeof setTimeout> | null = null;
  private raf = 0;
  private lastFrame = 0;
  private unsubscribe: (() => void) | null = null;
  private readonly onVisibility = (): void => this.updateLoop();
  private readonly onResize = (): void => this.resize();
  private drag: { id: number; x: number; time: number; velocity: number } | null = null;
  private spinVelocity = 0;
  private readonly onLobbyClick = (event: MouseEvent): void => {
    if (this.mode.kind !== 'lobby' || event.button !== 0 || !(event.target instanceof Element))
      return;
    if (
      !event.target.closest("menu-shell[data-layout='lobby']") ||
      event.target.closest('button, input, select, textarea, a, dialog')
    )
      return;
    const rect = this.getBoundingClientRect();
    let id = this.stage?.memberAt?.(event.clientX - rect.left, event.clientY - rect.top) ?? null;
    if (!this.stage) {
      for (const figure of this.fallback.querySelectorAll<HTMLElement>('[data-member-id]')) {
        const bounds = figure.getBoundingClientRect();
        if (
          event.clientX >= bounds.left &&
          event.clientX <= bounds.right &&
          event.clientY >= bounds.top &&
          event.clientY <= bounds.bottom
        )
          id = figure.dataset.memberId ?? null;
      }
    }
    if (id)
      document.dispatchEvent(
        new CustomEvent('lobby-player-select', {
          detail: { id, x: event.clientX, y: event.clientY },
        }),
      );
  };
  private readonly onPointerDown = (event: PointerEvent): void => {
    if (this.mode.kind !== 'showcase' || !this.stage || event.button !== 0 || this.drag) return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    const shell = target.closest("menu-shell[data-tab='play'], menu-shell[data-tab='character']");
    if (
      !shell ||
      target.closest('button, input, select, textarea, a, [contenteditable], .characterPanel')
    )
      return;
    this.spinVelocity = 0;
    this.drag = { id: event.pointerId, x: event.clientX, time: event.timeStamp, velocity: 0 };
  };
  private readonly onPointerMove = (event: PointerEvent): void => {
    if (!this.drag || event.pointerId !== this.drag.id) return;
    if (this.mode.kind !== 'showcase') {
      this.drag = null;
      return;
    }
    const delta = (event.clientX - this.drag.x) * DRAG_SCALE;
    const elapsed = event.timeStamp - this.drag.time;
    this.stage?.rotateShowcase(delta);
    this.drag.velocity =
      elapsed > 0 ? Math.max(-MOMENTUM_MAX, Math.min(MOMENTUM_MAX, (delta * 1000) / elapsed)) : 0;
    this.drag.x = event.clientX;
    this.drag.time = event.timeStamp;
  };
  private readonly onPointerEnd = (event: PointerEvent): void => {
    if (this.drag?.id !== event.pointerId) return;
    this.spinVelocity =
      event.type === 'pointerup' && event.timeStamp - this.drag.time < MOMENTUM_STALE_MS
        ? this.drag.velocity
        : 0;
    this.drag = null;
  };

  constructor() {
    super();
    this.plateLayer = document.createElement('div');
    this.plateLayer.className = 'menu-stage-plates';
    this.fallback = document.createElement('div');
    this.fallback.className = 'menu-stage-fallback';
    this.fadeEl = document.createElement('div');
    this.fadeEl.className = 'menu-stage-fade';
  }

  get modeKind(): MenuStageMode['kind'] {
    return this.mode.kind;
  }

  get renderMode(): '3d' | '2d' | null {
    return this.currentRender;
  }

  connectedCallback(): void {
    this.setAttribute('aria-hidden', 'true');
    this.dataset.mode = this.mode.kind;
    if (!this.contains(this.plateLayer)) {
      const vignette = document.createElement('div');
      vignette.className = 'menu-stage-vignette';
      this.replaceChildren(
        ...(this.stage ? [this.stage.canvas] : []),
        this.fallback,
        this.plateLayer,
        vignette,
        this.fadeEl,
      );
    }
    document.addEventListener('visibilitychange', this.onVisibility);
    window.addEventListener('resize', this.onResize);
    document.addEventListener('pointerdown', this.onPointerDown);
    document.addEventListener('pointermove', this.onPointerMove);
    document.addEventListener('pointerup', this.onPointerEnd);
    document.addEventListener('pointercancel', this.onPointerEnd);
    document.addEventListener('click', this.onLobbyClick);
    this.unsubscribe ??= onStoreChange((section) => {
      if (
        (section === 'loadout' || section === 'profile') &&
        this.mode.kind === 'showcase' &&
        this.appliedKind === 'showcase'
      ) {
        this.apply();
      }
    });
    this.syncActive();
    this.ensureStage();
    this.apply();
  }

  disconnectedCallback(): void {
    document.removeEventListener('visibilitychange', this.onVisibility);
    window.removeEventListener('resize', this.onResize);
    document.removeEventListener('pointerdown', this.onPointerDown);
    document.removeEventListener('pointermove', this.onPointerMove);
    document.removeEventListener('pointerup', this.onPointerEnd);
    document.removeEventListener('pointercancel', this.onPointerEnd);
    document.removeEventListener('click', this.onLobbyClick);
    this.drag = null;
    this.spinVelocity = 0;
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.clearFade();
    setMenuStageActive(false);
    document.body.classList.remove(BODY_CLASS);
    this.updateLoop();
  }

  setMode(mode: MenuStageMode): void {
    if (mode.kind !== 'showcase') {
      this.drag = null;
      this.spinVelocity = 0;
    }
    const prev = this.mode.kind;
    this.mode =
      mode.kind === 'lobby' ? { ...mode, members: mode.members.map((m) => ({ ...m })) } : mode;
    this.dataset.mode = mode.kind;
    this.syncActive();
    if (!this.isConnected) return;
    if (mode.kind !== 'off') this.ensureStage();
    // Showcase <-> lobby on a live stage: fade through black, swap while dark.
    const swap = prev !== 'off' && mode.kind !== 'off' && prev !== mode.kind;
    if (this.fadeTimer !== null) return; // the pending swap applies the latest mode
    if (swap && this.stage) {
      this.fadeEl.classList.add('is-on');
      this.fadeTimer = setTimeout(() => {
        this.fadeTimer = null;
        this.apply();
        this.fadeEl.classList.remove('is-on');
      }, FADE_MS);
      return;
    }
    this.apply();
  }

  private syncActive(): void {
    const on = this.isConnected && this.mode.kind !== 'off';
    setMenuStageActive(on);
    document.body.classList.toggle(BODY_CLASS, on);
    this.updateLoop();
  }

  private clearFade(): void {
    if (this.fadeTimer !== null) clearTimeout(this.fadeTimer);
    this.fadeTimer = null;
    this.fadeEl.classList.remove('is-on');
  }

  /** Creates the WebGL stage once (async: three.js loads on demand); 2D fallback until then. */
  private ensureStage(): void {
    if (this.stage || this.loadRequested || this.mode.kind === 'off') return;
    this.loadRequested = true;
    if (stageFactory) {
      this.mountStage(this.tryCreate(stageFactory));
      return;
    }
    if (!webglLikelyAvailable()) {
      this.mountStage(null);
      return;
    }
    this.currentRender = '2d';
    this.dataset.render = '2d';
    stageModule ??= import('./lineup-stage.ts');
    stageModule
      .then(({ LineupStage }) => {
        this.mountStage(this.tryCreate(() => new LineupStage()));
        this.apply();
      })
      .catch(() => {
        this.mountStage(null);
        this.apply();
      });
  }

  private tryCreate(factory: MenuStageFactory): MenuStageRenderer | null {
    try {
      return factory();
    } catch {
      return null;
    }
  }

  private mountStage(stage: MenuStageRenderer | null): void {
    this.stage = stage;
    this.currentRender = stage ? '3d' : '2d';
    this.dataset.render = this.currentRender;
    if (!stage) return;
    stage.canvas.classList.add('menu-stage-canvas');
    this.prepend(stage.canvas);
    this.fallback.replaceChildren();
    this.appliedKind = 'off'; // force a full sync on the next apply
    this.resize();
    this.updateLoop();
  }

  private resize(): void {
    this.stage?.setSize(Math.max(1, window.innerWidth), Math.max(1, window.innerHeight));
  }

  /** Pushes the current mode to the renderer (or the fallback). */
  private apply(): void {
    if (!this.isConnected) return;
    const mode = this.mode;
    if (mode.kind === 'off') {
      this.updateLoop();
      return; // keep the last frame; CSS fades the element out
    }
    const stage = this.stage;
    const wasLobby = this.appliedKind === 'lobby';
    const layout = mode.kind === 'lobby' ? lobbyLayout(mode.members) : 'v';
    if (mode.kind === 'showcase') {
      this.slots = new Map([[SHOWCASE_ID, 0]]);
      const me: LineupMember = {
        id: SHOWCASE_ID,
        name: '',
        team: null,
        isHost: false,
        isMe: true,
        ready: false,
        loadout: { ...getLoadout() },
        skin: getProfile().skin,
      };
      if (stage) {
        stage.setVariant('showcase');
        stage.setSlotCount(1);
        stage.sync([me], this.slots, false);
      }
      this.syncPlates([]);
      this.removeAttribute('data-searching');
    } else {
      if (!wasLobby || this.slotLayout !== layout) this.slots = new Map();
      this.slotLayout = layout;
      this.slots =
        layout === 'teams'
          ? assignTeamSlots(this.slots, mode.members.filter(hasTeam), mode.maxSlots)
          : assignSlots(this.slots, mode.members, mode.maxSlots);
      const shown = mode.members.filter((m) => this.slots.has(m.id));
      const team = layout === 'teams' ? null : lobbyTeam(mode.members);
      this.style.setProperty('--stage-team', teamCss(team));
      this.toggleAttribute('data-searching', mode.searching === true);
      if (stage) {
        stage.setVariant('lobby');
        stage.setLayout(layout);
        stage.setTeam(team);
        stage.setSlotCount(layout === 'teams' ? teamSeatCount(mode.maxSlots) : mode.maxSlots);
        stage.sync(shown, this.slots, wasLobby);
      }
      this.syncPlates(stage ? shown : []);
    }
    this.appliedKind = mode.kind;
    this.dataset.variant = mode.kind;
    if (!stage) this.renderFallback();
    this.updateLoop();
  }

  private syncPlates(members: readonly LineupMember[]): void {
    const keep = new Set<string>();
    for (const member of members) {
      keep.add(member.id);
      let plate = this.plates.get(member.id);
      if (!plate) {
        plate = createMiniPlate();
        plate.style.opacity = '0';
        this.plates.set(member.id, plate);
        this.plateLayer.append(plate);
      }
      updateMiniPlate(plate, member);
    }
    for (const [id, plate] of this.plates) {
      if (keep.has(id)) continue;
      plate.remove();
      this.plates.delete(id);
    }
  }

  private renderFallback(): void {
    const mode = this.mode;
    if (mode.kind === 'off') return;
    const figures: HTMLElement[] = [];
    if (mode.kind === 'showcase') {
      figures.push(this.figure(true, null));
    } else {
      const layout = lobbyLayout(mode.members);
      const count = layout === 'teams' ? teamSeatCount(mode.maxSlots) : mode.maxSlots;
      const bySlot = new Map<number, LineupMember>();
      for (const member of mode.members) {
        const slot = this.slots.get(member.id);
        if (slot !== undefined) bySlot.set(slot, member);
      }
      for (const slot of slotsLeftToRight(count, layout)) {
        const member = bySlot.get(slot);
        if (!member) continue;
        const fig = this.figure(layout === 'teams' ? member.isMe : slot === 0, member);
        fig.style.setProperty('--team', teamCss(member.team));
        figures.push(fig);
      }
    }
    this.fallback.replaceChildren(...figures);
  }

  private figure(front: boolean, member: LineupMember | null): HTMLElement {
    const fig = document.createElement('div');
    fig.className = 'menu-stage-figure';
    if (front) fig.classList.add('is-front');
    fig.append(createSilhouette());
    if (member) {
      fig.dataset.memberId = member.id;
      const plate = createMiniPlate();
      updateMiniPlate(plate, member);
      fig.append(plate);
    }
    return fig;
  }

  private updateLoop(): void {
    const run =
      this.isConnected && this.stage !== null && this.mode.kind !== 'off' && !document.hidden;
    if (run && !this.raf) {
      this.lastFrame = performance.now();
      this.raf = requestAnimationFrame((now) => this.frame(now));
    } else if (!run && this.raf) {
      cancelAnimationFrame(this.raf);
      this.raf = 0;
    }
  }

  private frame(now: number): void {
    this.raf = 0;
    const stage = this.stage;
    if (!stage || !this.isConnected || this.mode.kind === 'off' || document.hidden) return;
    const dt = Math.min(FRAME_DT_MAX, Math.max(0, (now - this.lastFrame) / 1000));
    this.lastFrame = now;
    if (this.mode.kind === 'showcase' && !this.drag && this.spinVelocity !== 0) {
      const decay = Math.exp(-MOMENTUM_DECAY * dt);
      stage.rotateShowcase((this.spinVelocity * (1 - decay)) / MOMENTUM_DECAY);
      this.spinVelocity *= decay;
      if (Math.abs(this.spinVelocity) < 0.01) this.spinVelocity = 0;
    }
    stage.render(dt);
    for (const [id, plate] of this.plates) {
      const at = stage.memberAnchor(id);
      if (at) placePlate(plate, at.x, at.y, at.alpha);
    }
    this.raf = requestAnimationFrame((t) => this.frame(t));
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('menu-stage')) {
  customElements.define('menu-stage', MenuStage);
}

/** Singleton: created on first call, appended to <body>, position fixed full-bleed BEHIND #msg. */
export function mountMenuStage(): MenuStageElement {
  instance ??= document.createElement('menu-stage') as MenuStage;
  if (!instance.isConnected) document.body.append(instance);
  return instance;
}

/** Drops the singleton (tests). */
export function resetMenuStageForTests(): void {
  instance?.remove();
  instance = null;
  setMenuStageActive(false);
  document.body.classList.remove(BODY_CLASS);
}
