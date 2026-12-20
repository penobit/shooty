// Pre-game lobby helpers: lineup members, headline status, the match card and the compact
// two-team roster. Remote strings (player / room names) are set with textContent only.
import {
  GAME_MODE_NAMES,
  LOBBY_COUNTDOWN_MS,
  ROOM_PREFIX,
  TEAM_COLORS,
  TEAM_NAMES,
  type LobbyState,
  type NetMode,
  type PlayerInfo,
  type TeamId,
} from '../../net/protocol.ts';
import { MAPS } from '../../maps/definitions.ts';
import type { LineupMember } from '../lobby/lineup.ts';
import { CAMERA_LABELS, el, goalText, modeOf, netLabel } from './format.ts';

export function teamColor(t: TeamId): string {
  return '#' + TEAM_COLORS[t].toString(16).padStart(6, '0');
}

export function hostIdOf(code: string): string {
  return ROOM_PREFIX + code;
}

/** Stage seats: per team in team modes, everyone in free for all. */
export function teamCapacity(l: LobbyState): number {
  const max = Math.max(1, l.config.maxPlayers);
  return modeOf(l.config) === 'ffa' ? max : Math.ceil(max / 2);
}

/**
 * Everyone in the lobby for the 3D stage, me first. Team modes carry each player's team so the
 * stage groups them per team; free for all carries `null` (one squad).
 */
export function lineupMembers(
  l: LobbyState,
  myId: string,
  code: string,
  ownerId?: string,
): LineupMember[] {
  const ffa = modeOf(l.config) === 'ffa';
  const hostId = ownerId ?? hostIdOf(code);
  return [...l.players]
    .sort((a, b) => Number(b.id === myId) - Number(a.id === myId))
    .map((p) => {
      const m: LineupMember = {
        id: p.id,
        name: p.name,
        team: ffa ? null : p.team,
        isHost: p.id === hostId,
        isMe: p.id === myId,
        ready: p.id === hostId || p.ready === true,
      };
      if (p.loadout) m.loadout = p.loadout;
      if (p.skin) m.skin = p.skin;
      return m;
    });
}

/** Enough players (and both teams manned) for the match to start, ignoring ready state. */
export function hasPlayersToStart(l: LobbyState): boolean {
  if (l.players.length < 2) return false;
  if (modeOf(l.config) === 'ffa') return true;
  return l.players.some((p) => p.team === 0) && l.players.some((p) => p.team === 1);
}

export function readyCount(l: LobbyState, ownerId?: string): number {
  return l.players.filter(
    (p, index) => (ownerId ? p.id === ownerId : index === 0) || p.ready === true,
  ).length;
}

export interface LobbyStatusText {
  headline: string;
  detail: string;
}

/**
 * Top-centre lobby status (CoD "Match beginning in: 5"). `countdownLeftMs` is the locally
 * ticked countdown; `myId` picks the "READY UP" prompt when I still have to ready.
 */
export function lobbyStatusText(
  l: LobbyState,
  countdownLeftMs: number | null,
  myId?: string,
  ownerId?: string,
): LobbyStatusText {
  const ready = readyCount(l, ownerId);
  const n = l.players.length;
  const readyLine = ready + ' / ' + n + ' READY';
  if (l.phase !== 'lobby') return { headline: 'MATCH IN PROGRESS', detail: '' };
  if (countdownLeftMs !== null && countdownLeftMs > 0) {
    const secs = Math.ceil(countdownLeftMs / 1000);
    const clock = Math.floor(secs / 60) + ':' + String(secs % 60).padStart(2, '0');
    return { headline: 'MATCH STARTING IN ' + clock, detail: readyLine };
  }
  if (!hasPlayersToStart(l)) {
    const base = 'WAITING FOR PLAYERS ' + n + '/' + l.config.maxPlayers;
    return {
      headline: n >= 2 ? base + ' · BOTH TEAMS NEED A PLAYER' : base,
      detail: readyLine,
    };
  }
  if (ready < n) {
    const mine = myId === undefined ? undefined : l.players.find((p) => p.id === myId);
    const prefix =
      mine && (ownerId ? mine.id !== ownerId : mine !== l.players[0]) && mine.ready !== true
        ? 'READY UP'
        : 'WAITING FOR PLAYERS TO READY UP';
    return { headline: prefix + ' · ' + ready + '/' + n + ' READY', detail: readyLine };
  }
  return { headline: 'ALL PLAYERS READY', detail: readyLine };
}

/** Headline only (see lobbyStatusText). */
export function lobbyHeadline(
  l: LobbyState,
  countdownLeftMs: number | null,
  myId?: string,
  ownerId?: string,
): string {
  return lobbyStatusText(l, countdownLeftMs, myId, ownerId).headline;
}

/**
 * <mp-lobby-status>: the lobby headline. The host broadcasts `countdownMs` at most once a
 * second; between updates the countdown is ticked down locally.
 */
export class LobbyStatusElement extends HTMLElement {
  private lobby: LobbyState | null = null;
  private ownerId: string | undefined;
  private countdownMs: number | null = null;
  private receivedAt = 0;
  private timer = 0;
  private readonly text = el('div', 'mm-lobbyHeadline');
  private readonly bar = el('div', 'mm-countdownBar');
  private readonly fill = el('span');

  constructor() {
    super();
    this.text.setAttribute('aria-live', 'polite');
    this.bar.append(this.fill);
    this.bar.hidden = true;
  }

  connectedCallback(): void {
    if (this.text.parentNode !== this) this.append(this.text, this.bar);
    window.clearInterval(this.timer);
    this.timer = window.setInterval(() => this.render(), 200);
    this.render();
  }

  disconnectedCallback(): void {
    window.clearInterval(this.timer);
    this.timer = 0;
  }

  update(l: LobbyState, now = Date.now(), ownerId?: string): void {
    this.lobby = l;
    this.ownerId = ownerId;
    this.countdownMs = typeof l.countdownMs === 'number' ? l.countdownMs : null;
    this.receivedAt = now;
    this.render(now);
  }

  /** Countdown left right now, or null when none is running. */
  countdownLeft(now = Date.now()): number | null {
    if (this.countdownMs === null) return null;
    return Math.max(0, this.countdownMs - (now - this.receivedAt));
  }

  get headline(): string {
    return this.text.textContent ?? '';
  }

  private render(now = Date.now()): void {
    const l = this.lobby;
    if (!l) return;
    const left = this.countdownLeft(now);
    this.text.textContent = lobbyHeadline(l, left, undefined, this.ownerId);
    const counting = left !== null && left > 0 && l.phase === 'lobby';
    this.classList.toggle('counting', counting);
    this.bar.hidden = !counting;
    if (counting) {
      const frac = Math.max(0, Math.min(1, left / LOBBY_COUNTDOWN_MS));
      this.fill.style.width = (frac * 100).toFixed(1) + '%';
    }
  }
}

if (!customElements.get('mp-lobby-status'))
  customElements.define('mp-lobby-status', LobbyStatusElement);

export function createLobbyStatus(): LobbyStatusElement {
  return document.createElement('mp-lobby-status') as LobbyStatusElement;
}

export interface MatchCardInfo {
  lobby: LobbyState;
  code: string;
  net: NetMode;
  onCopy: () => void;
}

/** Side-column match card: mode, map, goal, camera, room name, room code, access. */
export function buildMatchCard({ lobby, code, net, onCopy }: MatchCardInfo): HTMLElement {
  const cfg = lobby.config;
  const m = modeOf(cfg);
  const card = el('section', 'mm-card mm-matchCard');
  card.append(el('div', 'mm-cardTitle', 'MATCH'));
  card.append(el('div', 'mm-matchName', cfg.name));
  const rows: [string, string][] = [
    ['MODE', GAME_MODE_NAMES[m]],
    ['MAP', MAPS[cfg.map]?.name ?? cfg.map],
    ['GOAL', goalText(m, cfg.maxScore)],
    ['CAMERA', CAMERA_LABELS[cfg.camera]],
    ['ACCESS', netLabel(net) + ' · ' + (cfg.visibility === 'public' ? 'PUBLIC' : 'PRIVATE')],
  ];
  const dl = el('dl', 'mm-facts');
  for (const [k, v] of rows) dl.append(el('dt', '', k), el('dd', '', v));
  const copy = el('button', 'mm-code', code);
  copy.type = 'button';
  copy.title = 'Copy invite code';
  copy.addEventListener('click', onCopy);
  const codeRow = el('div', 'mm-codeRow');
  codeRow.append(el('span', 'mm-label', 'ROOM CODE'), copy);
  card.append(dl, codeRow);
  return card;
}

function rosterRow(p: PlayerInfo, myId: string, hostId: string): HTMLElement {
  const ready = p.id === hostId || p.ready === true;
  const row = el('li', 'mm-rosterRow' + (p.id === myId ? ' me' : '') + (ready ? ' ready' : ''));
  const tick = el('span', 'mm-tick', ready ? '✓' : '');
  tick.title = ready ? 'Ready' : 'Not ready';
  row.append(tick, el('span', 'mm-rosterName', p.name));
  if (p.id !== myId) {
    const actions = el('button', 'mm-btn', '⋯');
    actions.type = 'button';
    actions.setAttribute('aria-label', `Actions for ${p.name}`);
    actions.addEventListener('click', () => {
      const rect = actions.getBoundingClientRect();
      document.dispatchEvent(
        new CustomEvent('lobby-player-select', {
          detail: { id: p.id, x: rect.right, y: rect.bottom },
        }),
      );
    });
    row.append(actions);
  }
  if (p.id === hostId) row.append(el('span', 'mm-tag', 'HOST'));
  if (p.id === myId) row.append(el('span', 'mm-tag you', 'YOU'));
  return row;
}

/** Compact roster of both teams (one list in free for all) with ready ticks and tags. */
export function buildRoster(
  l: LobbyState,
  myId: string,
  code: string,
  ownerId?: string,
): HTMLElement {
  const hostId = ownerId ?? hostIdOf(code);
  const box = el('section', 'mm-card mm-roster');
  box.append(el('div', 'mm-cardTitle', 'PLAYERS ' + l.players.length + '/' + l.config.maxPlayers));
  const group = (
    title: string,
    color: string,
    players: readonly PlayerInfo[],
    cap: number,
  ): void => {
    const g = el('div', 'mm-rosterTeam');
    g.style.setProperty('--tc', color);
    g.append(el('div', 'mm-rosterHead', title + ' ' + players.length + '/' + cap));
    const ul = el('ul');
    for (const p of players) ul.append(rosterRow(p, myId, hostId));
    if (players.length === 0) ul.append(el('li', 'mm-rosterRow empty', 'Waiting for players…'));
    g.append(ul);
    box.append(g);
  };
  if (modeOf(l.config) === 'ffa') group('PLAYERS', '#ff9b8a', l.players, l.config.maxPlayers);
  else
    for (const t of [0, 1] as const)
      group(
        TEAM_NAMES[t],
        teamColor(t),
        l.players.filter((p) => p.team === t),
        teamCapacity(l),
      );
  return box;
}
