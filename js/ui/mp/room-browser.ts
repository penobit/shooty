// <mp-room-browser>: server browser list (mode / map / players / phase, JOIN). It polls its
// `load` function only while connected, so leaving the screen always stops the polling.
// Room names come from other players and are written with textContent only.
import { GAME_MODE_NAMES, type RoomListing } from '../../net/protocol.ts';
import { MAPS } from '../../maps/definitions.ts';
import { CAMERA_LABELS, el, errText, goalText, modeOf } from './format.ts';

export interface RoomBrowserConfig {
  load: () => Promise<RoomListing[]>;
  onJoin: (room: RoomListing) => void;
  intervalMs: number;
  /** While true, polls are skipped and JOIN buttons stay disabled. */
  isBusy?: () => boolean;
  emptyText?: string;
}

export class RoomBrowserElement extends HTMLElement {
  config: RoomBrowserConfig | null = null;
  private timer = 0;
  private readonly head = el('div', 'mm-roomRow mm-roomHead');
  private readonly list = el('div', 'mm-roomList');
  private readonly pages = el('div', 'mm-roomPages');
  private rooms: readonly RoomListing[] = [];
  private page = 0;
  private static readonly pageSize = 6;

  constructor() {
    super();
    this.list.append(el('div', 'mm-empty', 'Scanning for servers…'));
    for (const [cls, text] of [
      ['name', 'SERVER'],
      ['mode', 'MODE'],
      ['map', 'MAP'],
      ['players', 'PLAYERS'],
      ['phase', 'STATUS'],
      ['join', ''],
    ] as const)
      this.head.append(el('span', 'mm-roomCell ' + cls, text));
  }

  connectedCallback(): void {
    if (this.head.parentNode !== this) this.append(this.head, this.list, this.pages);
    this.stop();
    if (!this.config) return;
    void this.refresh();
    this.timer = window.setInterval(() => void this.refresh(), this.config.intervalMs);
  }

  disconnectedCallback(): void {
    this.stop();
  }

  get polling(): boolean {
    return this.timer !== 0;
  }

  stop(): void {
    window.clearInterval(this.timer);
    this.timer = 0;
  }

  async refresh(): Promise<void> {
    const cfg = this.config;
    if (!cfg) return;
    if (!this.isConnected) {
      this.stop();
      return;
    }
    if (cfg.isBusy?.()) return;
    try {
      const rooms = await cfg.load();
      if (this.isConnected) this.render(rooms);
    } catch (e) {
      if (this.isConnected) {
        this.list.replaceChildren(el('div', 'mm-empty err', errText(e)));
        this.pages.replaceChildren();
      }
    }
  }

  render(rooms: readonly RoomListing[]): void {
    this.rooms = rooms;
    this.page = Math.min(
      this.page,
      Math.max(0, Math.ceil(rooms.length / RoomBrowserElement.pageSize) - 1),
    );
    this.renderPage();
  }

  private renderPage(): void {
    const cfg = this.config;
    const rooms = this.rooms;
    const pageCount = Math.ceil(rooms.length / RoomBrowserElement.pageSize);
    this.pages.replaceChildren();
    if (pageCount > 1) {
      const previous = el('button', 'mm-btn', 'PREVIOUS');
      const next = el('button', 'mm-btn', 'NEXT');
      previous.type = next.type = 'button';
      previous.disabled = this.page === 0;
      next.disabled = this.page >= pageCount - 1;
      previous.addEventListener('click', () => {
        this.page--;
        this.renderPage();
      });
      next.addEventListener('click', () => {
        this.page++;
        this.renderPage();
      });
      this.pages.append(previous, el('span', '', `${this.page + 1} / ${pageCount}`), next);
    }
    if (rooms.length === 0) {
      this.list.replaceChildren(
        el('div', 'mm-empty', cfg?.emptyText ?? 'No servers found. Create a match!'),
      );
      return;
    }
    const busy = cfg?.isBusy?.() ?? false;
    this.list.replaceChildren(
      ...rooms
        .slice(
          this.page * RoomBrowserElement.pageSize,
          (this.page + 1) * RoomBrowserElement.pageSize,
        )
        .map((r) => {
          const row = el('div', 'mm-roomRow mm-room');
          const m = modeOf(r);
          const full = r.players >= r.maxPlayers;
          const name = el('span', 'mm-roomCell name');
          name.append(
            el('span', 'mm-roomName', r.name),
            el('span', 'mm-roomSub', goalText(m, r.maxScore) + ' · ' + CAMERA_LABELS[r.camera]),
          );
          const join = el('button', 'mm-btn small', full ? 'FULL' : 'JOIN');
          join.type = 'button';
          join.disabled = full || busy;
          join.addEventListener('click', () => {
            if (!(cfg?.isBusy?.() ?? false)) cfg?.onJoin(r);
          });
          const joinCell = el('span', 'mm-roomCell join');
          joinCell.append(join);
          row.append(
            name,
            el('span', 'mm-roomCell mode', GAME_MODE_NAMES[m]),
            el('span', 'mm-roomCell map', MAPS[r.map]?.name ?? r.map),
            el('span', 'mm-roomCell players', r.players + '/' + r.maxPlayers),
            el(
              'span',
              'mm-roomCell phase ' + r.phase,
              r.phase === 'lobby' ? 'IN LOBBY' : r.phase.toUpperCase(),
            ),
            joinCell,
          );
          return row;
        }),
    );
  }
}

if (!customElements.get('mp-room-browser'))
  customElements.define('mp-room-browser', RoomBrowserElement);

export function createRoomBrowser(config: RoomBrowserConfig): RoomBrowserElement {
  const b = document.createElement('mp-room-browser') as RoomBrowserElement;
  b.config = config;
  return b;
}
