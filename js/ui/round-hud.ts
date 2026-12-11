// Match HUD (top centre) for every multiplayer mode. Self-contained Web Component (shadow DOM +
// inline styles) mounted by ui/multiplayer.ts when a match starts and removed on leave.
//   tdm  — RED x / max — BLUE y
//   ffa  — YOU k · LEADER name k, my place
//   bomb — round number, round wins, ATTACK/DEFEND, local countdown, alive icons, plant/defuse
//          notice, end-of-round banner, spectate label
// The pure buildRoundHudView() turns the match data into display text; the element only renders.
import {
  BOMB_ROUNDS,
  DEFUSE_TIME_MS,
  PLANT_TIME_MS,
  TEAM_COLORS,
  TEAM_NAMES,
  type GameMode,
  type PlayerInfo,
  type RoundEndReason,
  type RoundState,
  type TeamId,
} from '../net/protocol.ts';

export interface RoundHudInput {
  mode: GameMode;
  myId: string;
  myTeam: TeamId;
  maxScore: number;
  players: readonly PlayerInfo[];
  /** tdm: team kills; bomb: rounds won; ffa: unused. */
  scores: readonly [number, number];
  round: RoundState | null;
  /** performance.now() ms when `round` was received. */
  roundAt: number;
  spectating: string | null;
}

export interface HudSegment {
  text: string;
  color?: string;
}

export interface RoundHudView {
  bar: HudSegment[];
  sub: HudSegment | null;
  timer: string | null;
  timerUrgent: boolean;
  phase: string | null;
  alive: { team: TeamId; up: number; total: number }[] | null;
  notice: { text: string; progress: number } | null;
  banner: { title: string; detail: string; color: string } | null;
  spectate: string | null;
}

export const ROUND_END_TEXT: Record<RoundEndReason, string> = {
  defused: 'Bomb defused',
  detonated: 'Bomb detonated',
  eliminated: 'Team eliminated',
  time: 'Time expired',
};

export function teamColorCss(team: TeamId): string {
  return '#' + TEAM_COLORS[team].toString(16).padStart(6, '0');
}

/** m:ss, rounded up so the clock reads 0:00 only when the time is over. */
export function formatClock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/** Remaining phase time of `round` at `now`, counted down locally from the received snapshot. */
export function roundRemainingMs(round: RoundState, roundAt: number, now: number): number {
  return Math.max(0, round.remainingMs - Math.max(0, now - roundAt));
}

/** FFA ranking: kills desc, then deaths asc, then name. */
export function rankPlayers(players: readonly PlayerInfo[]): PlayerInfo[] {
  return [...players].sort(
    (a, b) => b.kills - a.kills || a.deaths - b.deaths || a.name.localeCompare(b.name),
  );
}

/** 1-based place: players with strictly more kills rank above. */
export function placeOf(players: readonly PlayerInfo[], id: string): number {
  const me = players.find((p) => p.id === id);
  if (!me) return players.length;
  return players.filter((p) => p.kills > me.kills).length + 1;
}

export function ordinal(n: number): string {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}TH`;
  const last = n % 10;
  return `${n}${last === 1 ? 'ST' : last === 2 ? 'ND' : last === 3 ? 'RD' : 'TH'}`;
}

function aliveCounts(players: readonly PlayerInfo[]): RoundHudView['alive'] {
  return ([0, 1] as const).map((team) => {
    const members = players.filter((p) => p.team === team);
    return {
      team,
      up: members.filter((p) => p.alive && !p.downed).length,
      total: members.length,
    };
  });
}

function emptyView(): RoundHudView {
  return {
    bar: [],
    sub: null,
    timer: null,
    timerUrgent: false,
    phase: null,
    alive: null,
    notice: null,
    banner: null,
    spectate: null,
  };
}

function tdmView(input: RoundHudInput): RoundHudView {
  const view = emptyView();
  const team = (t: TeamId): HudSegment => ({
    text: `${TEAM_NAMES[t]} ${input.scores[t]}`,
    color: teamColorCss(t),
  });
  view.bar = [team(0), { text: ` / ${input.maxScore} — ` }, team(1)];
  return view;
}

function ffaView(input: RoundHudInput): RoundHudView {
  const view = emptyView();
  const ranked = rankPlayers(input.players);
  const me = ranked.find((p) => p.id === input.myId);
  const myKills = me?.kills ?? 0;
  const top = ranked[0];
  view.bar = [{ text: `YOU ${myKills}`, color: '#ffffff' }];
  if (top && top.id !== input.myId) {
    view.bar.push({ text: ' · ' }, { text: `LEADER ${top.name} ${top.kills}`, color: '#ffcf4a' });
  } else {
    const next = ranked.find((p) => p.id !== input.myId);
    if (next) view.bar.push({ text: ' · ' }, { text: `NEXT ${next.name} ${next.kills}` });
  }
  view.bar.push({ text: ` / ${input.maxScore}` });
  if (ranked.length > 0) {
    view.sub = { text: `${ordinal(placeOf(ranked, input.myId))} OF ${ranked.length}` };
  }
  return view;
}

function bombView(input: RoundHudInput, now: number): RoundHudView {
  const view = emptyView();
  view.spectate = input.spectating ? `SPECTATING ${input.spectating}` : null;
  view.alive = aliveCounts(input.players);
  const round = input.round;
  const wins = round?.wins ?? input.scores;
  const team = (t: TeamId): HudSegment => ({
    text: `${TEAM_NAMES[t]} ${wins[t]}`,
    color: teamColorCss(t),
  });
  const roundNo = round?.round ?? 1;
  view.bar = [team(0), { text: ` · ROUND ${roundNo}/${BOMB_ROUNDS} · ` }, team(1)];
  if (!round) return view;

  const attacking = round.attackers === input.myTeam;
  view.sub = { text: attacking ? 'ATTACK' : 'DEFEND', color: teamColorCss(input.myTeam) };
  const left = roundRemainingMs(round, input.roundAt, now);
  const nameOf = (id: string): string => input.players.find((p) => p.id === id)?.name ?? 'Someone';

  switch (round.phase) {
    case 'pre':
      view.timer = formatClock(left);
      view.phase = `ROUND STARTS IN ${Math.max(1, Math.ceil(left / 1000))}`;
      break;
    case 'live':
      view.timer = formatClock(left);
      view.timerUrgent = left <= 30_000;
      view.phase = attacking ? 'PLANT THE BOMB AT A OR B' : 'DEFEND SITES A AND B';
      break;
    case 'planted':
      view.timer = formatClock(left);
      view.timerUrgent = true;
      view.phase = `BOMB PLANTED — SITE ${round.bomb?.site ?? '?'}`;
      break;
    case 'post': {
      const winner = round.winner ?? round.attackers;
      view.banner = {
        title: `${TEAM_NAMES[winner]} WINS THE ROUND`,
        detail: round.reason ? ROUND_END_TEXT[round.reason] : '',
        color: teamColorCss(winner),
      };
      break;
    }
  }

  const action = round.action;
  if (action && action.player !== input.myId && round.phase !== 'post') {
    const total = action.kind === 'plant' ? PLANT_TIME_MS : DEFUSE_TIME_MS;
    const remaining = Math.max(0, action.remainingMs - Math.max(0, now - input.roundAt));
    view.notice = {
      text: `${nameOf(action.player)} is ${action.kind === 'plant' ? 'planting' : 'defusing'}`,
      progress: Math.min(1, Math.max(0, 1 - remaining / total)),
    };
  }
  return view;
}

export function buildRoundHudView(input: RoundHudInput, now: number): RoundHudView {
  if (input.mode === 'ffa') return ffaView(input);
  if (input.mode === 'bomb') return bombView(input, now);
  return tdmView(input);
}

// ---------------------------------------------------------------- element

const STYLE = `
:host {
  position: absolute;
  top: 12px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 12;
  pointer-events: none;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  font: bold 18px/1.2 system-ui, sans-serif;
  color: #fff;
  text-shadow: 0 1px 3px #000;
  letter-spacing: 2px;
  white-space: nowrap;
}
[hidden] { display: none !important; }
.bar {
  padding: 6px 20px;
  background: rgba(10, 15, 25, 0.75);
  border: 1px solid rgba(255, 255, 255, 0.15);
}
.dim { color: #8a9ab8; }
.sub { font-size: 13px; letter-spacing: 4px; }
.timer { font-size: 34px; letter-spacing: 3px; font-variant-numeric: tabular-nums; }
.timer.urgent { color: #ff4b4b; }
.phase { font-size: 14px; letter-spacing: 3px; color: #ffd36b; }
.alive { display: flex; gap: 18px; font-size: 13px; }
.alive span { letter-spacing: 1px; }
.notice {
  margin-top: 4px;
  padding: 4px 12px 6px;
  background: rgba(0, 0, 0, 0.45);
  font-size: 13px;
  letter-spacing: 1px;
}
.nbar { height: 4px; margin-top: 4px; background: rgba(255, 255, 255, 0.2); }
.nfill { height: 100%; width: 0%; background: #ffcf4a; }
.banner {
  position: fixed;
  left: 50%;
  top: 30vh;
  transform: translateX(-50%);
  text-align: center;
  padding: 14px 34px;
  background: rgba(0, 0, 0, 0.55);
}
.btitle { font-size: 40px; letter-spacing: 5px; }
.bdetail { font-size: 18px; letter-spacing: 3px; margin-top: 6px; color: #ddd; }
.spectate {
  position: fixed;
  left: 50%;
  bottom: 18vh;
  transform: translateX(-50%);
  font-size: 18px;
  letter-spacing: 3px;
  padding: 6px 16px;
  background: rgba(0, 0, 0, 0.45);
}
.shint { display: block; font-size: 11px; letter-spacing: 1px; opacity: 0.75; margin-top: 2px; }
`;

function part<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls: string,
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = cls;
  return e;
}

export class RoundHudElement extends HTMLElement {
  private input: RoundHudInput = {
    mode: 'tdm',
    myId: '',
    myTeam: 0,
    maxScore: 0,
    players: [],
    scores: [0, 0],
    round: null,
    roundAt: 0,
    spectating: null,
  };
  private els: {
    bar: HTMLElement;
    sub: HTMLElement;
    timer: HTMLElement;
    phase: HTMLElement;
    alive: HTMLElement;
    notice: HTMLElement;
    noticeText: HTMLElement;
    noticeFill: HTMLElement;
    banner: HTMLElement;
    bannerTitle: HTMLElement;
    bannerDetail: HTMLElement;
    spectate: HTMLElement;
    spectateText: HTMLElement;
  } | null = null;
  private shownKey = '';

  connectedCallback(): void {
    this.ensureDom();
    this.tick();
  }

  private ensureDom(): NonNullable<RoundHudElement['els']> {
    if (this.els) return this.els;
    const root = this.shadowRoot ?? this.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = STYLE;
    const bar = part('div', 'bar');
    const sub = part('div', 'sub');
    const timer = part('div', 'timer');
    const phase = part('div', 'phase');
    const alive = part('div', 'alive');
    const notice = part('div', 'notice');
    const noticeText = part('div', 'ntext');
    const nbar = part('div', 'nbar');
    const noticeFill = part('div', 'nfill');
    nbar.append(noticeFill);
    notice.append(noticeText, nbar);
    const banner = part('div', 'banner');
    const bannerTitle = part('div', 'btitle');
    const bannerDetail = part('div', 'bdetail');
    banner.append(bannerTitle, bannerDetail);
    const spectate = part('div', 'spectate');
    const spectateText = part('span', 'stext');
    const hint = part('span', 'shint');
    hint.textContent = 'CLICK / SPACE — NEXT PLAYER';
    spectate.append(spectateText, hint);
    root.replaceChildren(style, bar, sub, timer, phase, alive, notice, banner, spectate);
    this.els = {
      bar,
      sub,
      timer,
      phase,
      alive,
      notice,
      noticeText,
      noticeFill,
      banner,
      bannerTitle,
      bannerDetail,
      spectate,
      spectateText,
    };
    return this.els;
  }

  /** Static match info (mode, me, max score). */
  setMatch(info: Pick<RoundHudInput, 'mode' | 'myId' | 'myTeam' | 'maxScore'>): void {
    this.input = { ...this.input, ...info };
    this.tick();
  }

  /** Roster and scores from the latest lobby / kill message. */
  setLobby(players: readonly PlayerInfo[], scores: readonly [number, number]): void {
    this.input = { ...this.input, players: [...players], scores: [scores[0], scores[1]] };
    this.tick();
  }

  setScores(scores: readonly [number, number]): void {
    this.input = { ...this.input, scores: [scores[0], scores[1]] };
    this.tick();
  }

  setMyTeam(team: TeamId): void {
    if (this.input.myTeam === team) return;
    this.input = { ...this.input, myTeam: team };
    this.tick();
  }

  /** Bomb round snapshot; `at` is when it arrived (local clock counts down from there). */
  setRound(round: RoundState | null, at: number = performance.now()): void {
    this.input = { ...this.input, round, roundAt: at };
    this.tick(at);
  }

  setSpectating(name: string | null): void {
    if (this.input.spectating === name) return;
    this.input = { ...this.input, spectating: name };
    this.tick();
  }

  getInput(): Readonly<RoundHudInput> {
    return this.input;
  }

  view(now: number = performance.now()): RoundHudView {
    return buildRoundHudView(this.input, now);
  }

  /** Re-renders (cheap when nothing visible changed). Call every frame for the countdown. */
  tick(now: number = performance.now()): void {
    const v = this.view(now);
    const key = JSON.stringify(v);
    if (key === this.shownKey) return;
    this.shownKey = key;
    const e = this.ensureDom();
    e.bar.replaceChildren(
      ...v.bar.map((seg) => {
        const s = document.createElement('span');
        s.textContent = seg.text;
        if (seg.color) s.style.color = seg.color;
        else s.className = 'dim';
        return s;
      }),
    );
    e.bar.hidden = v.bar.length === 0;
    e.sub.hidden = !v.sub;
    e.sub.textContent = v.sub?.text ?? '';
    e.sub.style.color = v.sub?.color ?? '';
    e.timer.hidden = v.timer === null;
    e.timer.textContent = v.timer ?? '';
    e.timer.classList.toggle('urgent', v.timerUrgent);
    e.phase.hidden = v.phase === null;
    e.phase.textContent = v.phase ?? '';
    e.alive.hidden = !v.alive;
    e.alive.replaceChildren(
      ...(v.alive ?? []).map((a) => {
        const s = document.createElement('span');
        s.style.color = teamColorCss(a.team);
        s.textContent = '●'.repeat(a.up) + '○'.repeat(Math.max(0, a.total - a.up));
        s.title = `${TEAM_NAMES[a.team]} ${a.up} alive`;
        return s;
      }),
    );
    e.notice.hidden = !v.notice;
    e.noticeText.textContent = v.notice?.text ?? '';
    e.noticeFill.style.width = `${Math.round((v.notice?.progress ?? 0) * 100)}%`;
    e.banner.hidden = !v.banner;
    e.bannerTitle.textContent = v.banner?.title ?? '';
    e.bannerTitle.style.color = v.banner?.color ?? '';
    e.bannerDetail.textContent = v.banner?.detail ?? '';
    e.spectate.hidden = v.spectate === null;
    e.spectateText.textContent = v.spectate ?? '';
  }

  /** Visible text, for tests. */
  get text(): string {
    const root = this.shadowRoot;
    if (!root) return '';
    const parts: string[] = [];
    for (const child of Array.from(root.children)) {
      if (child instanceof HTMLStyleElement || (child as HTMLElement).hidden) continue;
      const t = child.textContent?.trim();
      if (t) parts.push(t);
    }
    return parts.join(' | ');
  }
}

if (!customElements.get('round-hud')) customElements.define('round-hud', RoundHudElement);

export function getRoundHud(): RoundHudElement | null {
  return document.querySelector<RoundHudElement>('round-hud');
}

/** Creates the HUD inside `host` (one per document); returns the existing one if mounted. */
export function mountRoundHud(host: HTMLElement = document.body): RoundHudElement {
  const existing = getRoundHud();
  if (existing) {
    if (existing.parentElement !== host) host.append(existing);
    return existing;
  }
  const el = document.createElement('round-hud') as RoundHudElement;
  host.append(el);
  return el;
}

export function removeRoundHud(): void {
  getRoundHud()?.remove();
}
