// <lobby-lineup>: the Call of Duty style pre-game lineup. The local player's soldier stands
// centre-front on a lit pedestal, teammates fan out left / right behind, walking in as they
// join and fading out as they leave, each with a projected nameplate (name, HOST, YOU,
// READY / NOT READY). Empty pedestals show "+ OPEN SLOT / SEARCHING…".
// Renders with its own small WebGL renderer; when WebGL is unavailable (jsdom, blocked GPU)
// it falls back to a 2D row of silhouette cards with the same nameplates.
import type { TeamId } from '../../net/protocol.ts';
import type { Loadout } from '../../weapons/loadout.ts';
import type { SkinKey } from '../../skins/definitions.ts';
import {
  createMemberPlate,
  createOpenPlate,
  createSilhouette,
  setOpenPlateSearching,
  teamCss,
  updateMemberPlate,
} from './lineup-plate.ts';
import { assignSlots, slotsLeftToRight, visibleSlotCount } from './lineup-slots.ts';
import type { LineupStage } from './lineup-stage.ts';
import { isSpeaking, setPlateSpeaking } from '../voice-indicators.ts';

export interface LineupMember {
  id: string;
  name: string;
  team: TeamId | null; // null = free for all
  isHost: boolean;
  isMe: boolean;
  ready: boolean;
  loadout?: Loadout; // shown weapon in the avatar's hands, when known
  skin?: SkinKey;
}

export interface LobbyLineupElement extends HTMLElement {
  /** Members to show (caller passes the local player's team, or everyone in FFA). */
  setMembers(members: readonly LineupMember[], maxSlots: number): void;
  /** Whether empty slots read "SEARCHING…" (matchmaking) or "WAITING" (private lobby). Default true. */
  setSearching(searching: boolean): void;
  /** Which renderer is active while connected ('3d' WebGL stage, '2d' fallback cards). */
  readonly mode: '3d' | '2d' | null;
}

export type LineupStageFactory = () => LineupStage;

let stageFactory: LineupStageFactory | null = null;
let stageModule: Promise<typeof import('./lineup-stage.ts')> | null = null;

/** Overrides how the WebGL stage is created (tests; null restores the default). */
export function setLineupStageFactory(factory: LineupStageFactory | null): void {
  stageFactory = factory;
}

function webglLikelyAvailable(): boolean {
  return (
    typeof window !== 'undefined' &&
    (typeof window.WebGL2RenderingContext !== 'undefined' ||
      typeof window.WebGLRenderingContext !== 'undefined')
  );
}

/** Lineup team: the local player's, else the first member's (null = FFA / unknown). */
export function lineupTeam(members: readonly LineupMember[]): TeamId | null {
  return (members.find((m) => m.isMe) ?? members[0])?.team ?? null;
}

const FRAME_DT_MAX = 0.05;

class LobbyLineup extends HTMLElement implements LobbyLineupElement {
  private members: LineupMember[] = [];
  private maxSlots = 4;
  private searching = true;
  private slots = new Map<string, number>();
  private stage: LineupStage | null = null;
  private currentMode: '3d' | '2d' | null = null;
  private plateLayer: HTMLElement | null = null;
  private cardRow: HTMLElement | null = null;
  private memberPlates = new Map<string, HTMLElement>();
  private openPlates = new Map<number, HTMLElement>();
  private cards: HTMLElement[] = [];
  private raf = 0;
  private lastFrame = 0;
  private resizeObserver: ResizeObserver | null = null;
  private loading = 0; // bumps on every connect so a stale async stage load is dropped
  private readonly onVisibility = (): void => this.updateLoop();

  get mode(): '3d' | '2d' | null {
    return this.currentMode;
  }

  connectedCallback(): void {
    this.classList.add('lobby-lineup');
    if (!this.hasAttribute('role')) this.setAttribute('role', 'group');
    if (!this.hasAttribute('aria-label')) this.setAttribute('aria-label', 'Squad lineup');
    document.addEventListener('visibilitychange', this.onVisibility);
    const ticket = ++this.loading;
    if (stageFactory) {
      this.mountStage(this.tryCreate(stageFactory));
      return;
    }
    if (!webglLikelyAvailable()) {
      this.mountStage(null);
      return;
    }
    // The three.js stage (rig, weapon models) loads on demand to keep the menu chunk small.
    this.mountFallback(); // shown until the stage is ready
    stageModule ??= import('./lineup-stage.ts');
    stageModule
      .then(({ LineupStage }) => {
        if (ticket !== this.loading || !this.isConnected) return;
        this.mountStage(this.tryCreate(() => new LineupStage()));
      })
      .catch(() => {});
  }

  disconnectedCallback(): void {
    this.loading++;
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.teardown();
  }

  setMembers(members: readonly LineupMember[], maxSlots: number): void {
    this.members = members.map((m) => ({ ...m }));
    this.maxSlots = maxSlots;
    this.slots = assignSlots(this.slots, this.members, maxSlots);
    this.refresh(true);
  }

  setSearching(searching: boolean): void {
    this.searching = searching;
    for (const plate of this.openPlates.values()) setOpenPlateSearching(plate, searching);
    for (const card of this.cards) {
      const plate = card.querySelector<HTMLElement>('.lineup-plate-open');
      if (plate) setOpenPlateSearching(plate, searching);
    }
  }

  private tryCreate(factory: LineupStageFactory): LineupStage | null {
    try {
      return factory();
    } catch {
      return null;
    }
  }

  private mountStage(stage: LineupStage | null): void {
    this.teardown();
    if (!stage) {
      this.mountFallback();
      this.refresh(false);
      return;
    }
    this.stage = stage;
    this.currentMode = '3d';
    this.dataset.mode = '3d';
    const plates = document.createElement('div');
    plates.className = 'lineup-plates';
    this.plateLayer = plates;
    this.replaceChildren(stage.canvas, plates);
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(this);
    }
    this.resize();
    this.refresh(false);
    this.updateLoop();
  }

  private mountFallback(): void {
    this.teardown();
    this.currentMode = '2d';
    this.dataset.mode = '2d';
    const row = document.createElement('div');
    row.className = 'lineup-cards';
    this.cardRow = row;
    this.replaceChildren(row);
    this.refresh(false);
  }

  private teardown(): void {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.stage?.dispose();
    this.stage = null;
    this.plateLayer = null;
    this.cardRow = null;
    this.memberPlates.clear();
    this.openPlates.clear();
    this.cards = [];
    this.currentMode = null;
    delete this.dataset.mode;
    this.replaceChildren();
  }

  private resize(): void {
    if (!this.stage) return;
    const rect = this.getBoundingClientRect();
    this.stage.setSize(Math.round(rect.width), Math.round(rect.height));
  }

  /** Brings the view in line with this.members / this.slots. */
  private refresh(animate: boolean): void {
    if (!this.isConnected) return;
    const count = visibleSlotCount(this.maxSlots);
    this.style.setProperty('--lineup-team', teamCss(lineupTeam(this.members)));
    this.dataset.slots = String(count);
    if (this.stage) this.refresh3d(count, animate);
    else if (this.cardRow) this.refresh2d(count, animate);
  }

  private shownMembers(): LineupMember[] {
    return this.members.filter((m) => this.slots.has(m.id));
  }

  private refresh3d(count: number, animate: boolean): void {
    const stage = this.stage;
    const layer = this.plateLayer;
    if (!stage || !layer) return;
    stage.setTeam(lineupTeam(this.members));
    stage.setSlotCount(count);
    const shown = this.shownMembers();
    stage.sync(shown, this.slots, animate);
    // member plates, keyed by id
    const keep = new Set<string>();
    for (const member of shown) {
      keep.add(member.id);
      let plate = this.memberPlates.get(member.id);
      if (!plate) {
        plate = createMemberPlate();
        plate.dataset.memberId = member.id;
        plate.tabIndex = 0;
        plate.setAttribute('role', 'button');
        plate.addEventListener('click', () => this.selectMember(member.id));
        plate.addEventListener('keydown', (event) => {
          if (event.key === 'Enter' || event.key === ' ') this.selectMember(member.id);
        });
        plate.style.opacity = '0';
        this.memberPlates.set(member.id, plate);
        layer.append(plate);
      }
      updateMemberPlate(plate, member);
      setPlateSpeaking(plate, isSpeaking(member.id));
    }
    for (const [id, plate] of this.memberPlates) {
      if (keep.has(id)) continue;
      plate.remove();
      this.memberPlates.delete(id);
    }
    // open-slot plates, keyed by slot
    const used = new Set(this.slots.values());
    for (let slot = 0; slot < count; slot++) {
      let plate = this.openPlates.get(slot);
      if (used.has(slot)) {
        plate?.remove();
        this.openPlates.delete(slot);
        continue;
      }
      if (!plate) {
        plate = createOpenPlate(this.searching);
        plate.style.opacity = '0';
        this.openPlates.set(slot, plate);
        layer.append(plate);
      }
    }
    for (const [slot, plate] of this.openPlates) {
      if (slot < count) continue;
      plate.remove();
      this.openPlates.delete(slot);
    }
    this.updateLoop();
  }

  private refresh2d(count: number, animate: boolean): void {
    const row = this.cardRow;
    if (!row) return;
    const order = slotsLeftToRight(count);
    if (this.cards.length !== count) {
      this.cards = order.map((slot) => {
        const card = document.createElement('div');
        card.className = 'lineup-card';
        card.dataset.slot = String(slot);
        card.addEventListener('click', () => {
          if (card.dataset.memberId) this.selectMember(card.dataset.memberId);
        });
        if (slot === 0) card.classList.add('is-centre');
        return card;
      });
      row.replaceChildren(...this.cards);
    }
    const bySlot = new Map<number, LineupMember>();
    for (const member of this.shownMembers()) {
      const slot = this.slots.get(member.id);
      if (slot !== undefined) bySlot.set(slot, member);
    }
    for (const card of this.cards) {
      const slot = Number(card.dataset.slot);
      const member = bySlot.get(slot);
      if (!member) {
        if (card.dataset.state !== 'open') {
          const wasMember = card.dataset.state === 'member';
          card.dataset.state = 'open';
          delete card.dataset.memberId;
          card.style.removeProperty('--team');
          card.classList.remove('is-joining');
          card.classList.toggle('is-leaving', animate && wasMember);
          const silhouette = createSilhouette();
          silhouette.classList.add('is-empty');
          card.replaceChildren(silhouette, createOpenPlate(this.searching));
        }
        continue;
      }
      if (card.dataset.memberId !== member.id) {
        card.dataset.state = 'member';
        card.dataset.memberId = member.id;
        card.classList.remove('is-leaving');
        card.classList.toggle('is-joining', animate);
        card.replaceChildren(createSilhouette(), createMemberPlate());
      }
      card.style.setProperty('--team', teamCss(member.team));
      card.classList.toggle('is-me', member.isMe);
      card.classList.toggle('is-ready', member.ready);
      const plate = card.querySelector<HTMLElement>('.lineup-plate');
      if (plate) {
        plate.dataset.memberId = member.id;
        updateMemberPlate(plate, member);
        setPlateSpeaking(plate, isSpeaking(member.id));
      }
    }
  }

  private selectMember(id: string): void {
    this.dispatchEvent(new CustomEvent('lobby-player-select', { bubbles: true, detail: id }));
  }

  private updateLoop(): void {
    const run = this.isConnected && this.stage !== null && !document.hidden;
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
    if (!stage || !this.isConnected || document.hidden) return;
    const dt = Math.min(FRAME_DT_MAX, Math.max(0, (now - this.lastFrame) / 1000));
    this.lastFrame = now;
    stage.render(dt);
    for (const [id, plate] of this.memberPlates) {
      const at = stage.memberAnchor(id);
      if (at) placePlate(plate, at.x, at.y, at.alpha);
    }
    for (const [slot, plate] of this.openPlates) {
      const at = stage.slotAnchor(slot);
      placePlate(plate, at.x, at.y, at.alpha);
    }
    this.raf = requestAnimationFrame((t) => this.frame(t));
  }
}

function placePlate(plate: HTMLElement, x: number, y: number, alpha: number): void {
  const transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -100%)`;
  if (plate.style.transform !== transform) plate.style.transform = transform;
  const opacity = alpha.toFixed(2);
  if (plate.style.opacity !== opacity) plate.style.opacity = opacity;
  plate.style.visibility = alpha < 0.02 ? 'hidden' : '';
}

if (typeof customElements !== 'undefined' && !customElements.get('lobby-lineup')) {
  customElements.define('lobby-lineup', LobbyLineup);
}

export function createLobbyLineup(): LobbyLineupElement {
  return document.createElement('lobby-lineup') as LobbyLineupElement;
}
