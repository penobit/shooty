import { game } from '../state.ts';
import { msgEl, showMenu, registerMenuHooks, buildKitPicker } from './hud.ts';
import { buildMapPicker } from './map-picker.ts';
import {
  CAMERA_MODES,
  DEFAULT_MAX_SCORE,
  MAX_PLAYERS,
  ROOM_PREFIX,
  TEAM_COLORS,
  TEAM_NAMES,
} from '../net/protocol.ts';
import type {
  CameraMode,
  HostMsg,
  LobbyState,
  NetMode,
  PlayerInfo,
  RoomListing,
  Session,
  TeamId,
} from '../net/protocol.ts';
import { createRoom, joinRoom, listRooms } from '../net/session.ts';
import { preloadPeer } from '../net/transport.ts';
import { startMultiplayerMatch, leaveMultiplayer } from '../systems/mp-game.ts';
import { MAPS, DEFAULT_MAP } from '../maps/definitions.ts';
import { getSelectedMapKey } from '../maps/selection.ts';
import { buildHeadshotIcon, buildWeaponIcon } from './weapon-icon.ts';
import { buildDialogPicker } from './dialog-picker.ts';

// Multiplayer menus, lobby and in-match overlays. All remote strings (player/room names) are
// written with textContent only, never innerHTML.

type KillMsg = Extract<HostMsg, { t: 'kill' }>;
type PingMsg = Extract<HostMsg, { t: 'ping' }>;
type EndMsg = Extract<HostMsg, { t: 'end' }>;
type Screen = 'none' | 'menu' | 'lobby' | 'playing' | 'ended';

const NAME_KEY = 'fps.mpName';
const CAMERA_KEY = 'fps.mpCamera';
const LAN_POLL_MS = 2000;
const FEED_MAX = 5;
const FEED_MS = 5000;

const CAMERA_LABELS: Record<CameraMode, string> = {
  free: 'FREE CAMERA · Z SWITCHES',
  tpp: 'THIRD PERSON',
  fpp: 'FIRST PERSON',
};

const CAMERA_DESCRIPTIONS: Record<CameraMode, string> = {
  free: 'Players switch between FPP and TPP with Z',
  tpp: 'Everyone plays over the shoulder',
  fpp: 'Everyone plays in first person',
};

function loadCameraMode(): CameraMode {
  try {
    const v = localStorage.getItem(CAMERA_KEY);
    if (v === 'tpp' || v === 'fpp' || v === 'free') return v;
  } catch {
    /* storage unavailable */
  }
  return 'free';
}

let selectedCamera: CameraMode = loadCameraMode();

function saveCameraMode(mode: CameraMode): void {
  selectedCamera = mode;
  try {
    localStorage.setItem(CAMERA_KEY, mode);
  } catch {
    /* ignore */
  }
}

let screen: Screen = 'none';
let mode: NetMode = 'internet';
let session: Session | null = null;
let unsubs: Array<() => void> = [];
let busy = false;
let lanTimer = 0;
let statusEl: HTMLElement | null = null;

// ---------- helpers ----------
function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

function button(label: string, cls: string, onClick: () => void): HTMLButtonElement {
  const b = el('button', cls, label);
  b.type = 'button';
  b.addEventListener('click', onClick);
  return b;
}

function teamColor(t: TeamId): string {
  return '#' + TEAM_COLORS[t].toString(16).padStart(6, '0');
}

function modeLabel(m: NetMode): string {
  return m === 'lan' ? 'LAN MULTIPLAYER' : 'ONLINE MULTIPLAYER';
}

function errText(e: unknown): string {
  return e instanceof Error && e.message ? e.message : 'Something went wrong';
}

function loadName(): string {
  try {
    const v = localStorage.getItem(NAME_KEY);
    if (v) return v;
  } catch {
    /* storage unavailable */
  }
  return 'Player' + String(Math.floor(100 + Math.random() * 900));
}
let playerName = loadName();

function saveName(v: string): void {
  playerName = v;
  try {
    localStorage.setItem(NAME_KEY, v);
  } catch {
    /* ignore */
  }
}
function cleanName(): string {
  return playerName.trim().slice(0, 16) || 'Player';
}

function field(label: string, input: HTMLInputElement): HTMLLabelElement {
  const l = el('label', 'mpField');
  l.append(el('span', 'mpLabel', label), input);
  return l;
}

function input(type: string, value: string, max?: number): HTMLInputElement {
  const i = el('input', 'mpInput');
  i.type = type;
  i.value = value;
  i.autocomplete = 'off';
  i.spellcheck = false;
  if (max) i.maxLength = max;
  return i;
}

function numInput(value: number, min: number, max: number): HTMLInputElement {
  const i = input('number', String(value));
  i.min = String(min);
  i.max = String(max);
  return i;
}

function clampInt(v: string, min: number, max: number, def: number): number {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : def;
}

function show(...nodes: Node[]): void {
  stopLanPoll();
  msgEl.replaceChildren(...nodes);
  msgEl.classList.remove('hidden');
}

function setStatus(text: string, kind: 'info' | 'error' = 'info'): void {
  if (!statusEl) return;
  statusEl.textContent = text;
  statusEl.className = 'mpStatus' + (kind === 'error' ? ' err' : '');
}

function setBusy(b: boolean): void {
  busy = b;
  msgEl.querySelectorAll<HTMLButtonElement | HTMLInputElement>('button, input').forEach((c) => {
    c.disabled = b;
  });
}

function buildCameraPicker(): HTMLElement {
  return buildDialogPicker({
    label: 'CAMERA MODE',
    options: CAMERA_MODES.map((key) => ({
      key,
      name: CAMERA_LABELS[key],
      description: CAMERA_DESCRIPTIONS[key],
    })),
    getSelected: () => selectedCamera,
    onSelect: saveCameraMode,
  });
}

// typing in menu fields must not trigger game hotkeys (Q/R/1/2/4 ...) on document
for (const t of ['keydown', 'keyup'] as const)
  msgEl.addEventListener(t, (e: Event) => {
    if ((e.target as Element).closest('input')) e.stopPropagation();
  });

// ---------- main-menu entry points ----------
registerMenuHooks(
  (): boolean => {
    if (screen === 'playing') {
      renderPause();
      return true;
    }
    if (screen === 'ended') {
      msgEl.classList.add('hidden');
      return true;
    }
    return screen !== 'none';
  },
  (): string =>
    '<div class="mpMenuRow">' +
    '<button class="mpBtn" data-mp="internet">ONLINE MULTIPLAYER</button>' +
    '<button class="mpBtn" data-mp="lan">LAN MULTIPLAYER</button>' +
    '</div>',
);

msgEl.addEventListener('click', (e: MouseEvent) => {
  const b = (e.target as Element).closest<HTMLElement>('[data-mp]');
  if (!b || busy) return;
  const m = b.dataset['mp'];
  if (m === 'internet' || m === 'lan') openMultiplayerMode(m);
});

function backToMainMenu(): void {
  screen = 'none';
  busy = false;
  showMenu();
}

// ---------- mode screen (create / join) ----------
function renderModeScreen(m: NetMode): void {
  mode = m;
  screen = 'menu';
  busy = false;

  const nameIn = input('text', playerName, 16);
  nameIn.addEventListener('input', () => saveName(nameIn.value));

  // create
  const roomIn = input('text', cleanName() + "'s room", 24);
  const scoreIn = numInput(DEFAULT_MAX_SCORE, 5, 200);
  const playersIn = numInput(MAX_PLAYERS, 2, MAX_PLAYERS);
  const createForm = el('form', 'mpCard');
  createForm.append(
    el('div', 'mpCardTitle', 'CREATE ROOM'),
    field('ROOM NAME', roomIn),
    field('MAX SCORE', scoreIn),
    field('MAX PLAYERS', playersIn),
    buildMapPicker(),
    buildCameraPicker(),
  );
  const createBtn = el('button', 'mpBtn primary', 'CREATE ROOM');
  createBtn.type = 'submit';
  createForm.append(createBtn);
  createForm.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const cfg = {
      name: roomIn.value.trim().slice(0, 24) || cleanName() + "'s room",
      maxScore: clampInt(scoreIn.value, 5, 200, DEFAULT_MAX_SCORE),
      maxPlayers: clampInt(playersIn.value, 2, MAX_PLAYERS, MAX_PLAYERS),
      map: getSelectedMapKey() || DEFAULT_MAP,
      camera: selectedCamera,
    };
    void connect(() => createRoom(m, cleanName(), cfg), 'Creating room…');
  });

  // join
  const joinCard = el('div', 'mpCard');
  joinCard.append(el('div', 'mpCardTitle', 'JOIN'));
  if (m === 'internet') {
    const codeIn = input('text', '', 4);
    codeIn.classList.add('mpCode');
    codeIn.placeholder = 'CODE';
    codeIn.addEventListener('input', () => {
      codeIn.value = codeIn.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
    });
    const joinForm = el('form', 'mpJoinForm');
    const joinBtn = el('button', 'mpBtn primary', 'JOIN');
    joinBtn.type = 'submit';
    joinForm.append(codeIn, joinBtn);
    joinForm.addEventListener('submit', (ev) => {
      ev.preventDefault();
      const code = codeIn.value.trim().toUpperCase();
      if (code.length !== 4) {
        setStatus('Enter the 4-character room code', 'error');
        return;
      }
      void connect(() => joinRoom(m, cleanName(), code), 'Joining ' + code + '…');
    });
    joinCard.append(
      el('div', 'mpHint', 'Open the same game server URL as the host, then enter their room code.'),
      joinForm,
    );
  } else {
    const list = el('div', 'mpRooms');
    list.append(el('div', 'mpEmpty', 'Scanning local network…'));
    joinCard.append(list);
    joinCard.append(
      el(
        'div',
        'mpHint',
        "LAN mode needs everyone to open the host machine's URL printed by the dev server.",
      ),
    );
  }

  const status = el('div', 'mpStatus');
  statusEl = status;
  const cols = el('div', 'mpCols');
  cols.append(createForm, joinCard);
  const nameForm = el('form', 'mpNameRow');
  nameForm.addEventListener('submit', (ev) => ev.preventDefault());
  nameForm.append(field('YOUR NAME', nameIn));

  const root = el('div', 'mpScreen');
  root.append(
    el('h1', 'mpTitle', modeLabel(m)),
    nameForm,
    buildKitPicker(),
    cols,
    status,
    button('BACK', 'mpBtn', backToMainMenu),
  );
  show(root);
  if (m === 'lan') startLanPoll(root.querySelector<HTMLElement>('.mpRooms'));
}

// Entry point used by the lazy loader. The module is only downloaded when the player
// actually opens one of the multiplayer menus, so solo play never pays for PeerJS.
export function openMultiplayerMode(m: NetMode): void {
  // Warm the transport while the player fills in the room form.
  preloadPeer();
  renderModeScreen(m);
}

async function connect(fn: () => Promise<Session>, text: string): Promise<void> {
  if (busy) return;
  setBusy(true);
  setStatus(text);
  try {
    const s = await fn();
    busy = false;
    enterLobby(s);
  } catch (e) {
    setBusy(false);
    setStatus(errText(e), 'error');
  }
}

// ---------- LAN room list ----------
function stopLanPoll(): void {
  clearInterval(lanTimer);
  lanTimer = 0;
}

function startLanPoll(list: HTMLElement | null): void {
  stopLanPoll();
  if (!list) return;
  const poll = async (): Promise<void> => {
    if (screen !== 'menu' || mode !== 'lan' || !list.isConnected) {
      stopLanPoll();
      return;
    }
    if (busy) return;
    try {
      const rooms = await listRooms('lan');
      if (screen === 'menu' && list.isConnected) renderRooms(list, rooms);
    } catch (e) {
      if (list.isConnected) list.replaceChildren(el('div', 'mpEmpty err', errText(e)));
    }
  };
  void poll();
  lanTimer = window.setInterval(() => void poll(), LAN_POLL_MS);
}

function renderRooms(list: HTMLElement, rooms: RoomListing[]): void {
  if (rooms.length === 0) {
    list.replaceChildren(el('div', 'mpEmpty', 'No rooms found. Create one!'));
    return;
  }
  list.replaceChildren(
    ...rooms.map((r) => {
      const row = el('div', 'mpRoom');
      const info = el('div', 'mpRoomInfo');
      info.append(
        el('div', 'mpRoomName', r.name),
        el(
          'div',
          'mpRoomMeta',
          r.phase.toUpperCase() +
            ' · ' +
            (MAPS[r.map]?.name ?? r.map) +
            ' · ' +
            r.players +
            '/' +
            r.maxPlayers +
            ' players · first to ' +
            r.maxScore +
            ' · ' +
            CAMERA_LABELS[r.camera],
        ),
      );
      const full = r.players >= r.maxPlayers;
      const j = button(full ? 'FULL' : 'JOIN', 'mpBtn small', () => {
        void connect(() => joinRoom('lan', cleanName(), r.code), 'Joining…');
      });
      j.disabled = full || busy;
      row.append(info, j);
      return row;
    }),
  );
}

// ---------- lobby ----------
function enterLobby(s: Session): void {
  detachSession();
  session = s;
  mode = s.mode;
  unsubs = [
    s.on('lobby', (l) => onLobby(l)),
    s.on('start', () => onStart()),
    s.on('closed', (reason) => onClosed(reason)),
  ];
  screen = 'lobby';
  renderLobby();
}

function detachSession(): void {
  for (const u of unsubs) u();
  unsubs = [];
}

function onLobby(l: LobbyState): void {
  if (screen === 'lobby') renderLobby();
  else if (screen === 'playing' || screen === 'ended') {
    updateScoreBar(l.scores);
    if (scoreboardEl && !scoreboardEl.hidden) renderScoreboard();
  }
}

function canStart(l: LobbyState): boolean {
  const red = l.players.filter((p) => p.team === 0).length;
  const blue = l.players.filter((p) => p.team === 1).length;
  return l.players.length >= 2 && red > 0 && blue > 0;
}

function renderLobby(): void {
  const s = session;
  if (!s) return;
  const l = s.lobby;
  const root = el('div', 'mpScreen');
  root.append(el('h1', 'mpTitle', l.config.name));

  const codeBtn = button(s.code, 'mpRoomCode', () => {
    void navigator.clipboard?.writeText(s.code).then(
      () => (codeLabel.textContent = 'COPIED'),
      () => (codeLabel.textContent = 'COPY FAILED'),
    );
    window.setTimeout(() => (codeLabel.textContent = 'ROOM CODE · CLICK TO COPY'), 1500);
  });
  const codeLabel = el('div', 'mpLabel', 'ROOM CODE · CLICK TO COPY');
  const codeBox = el('div', 'mpCodeBox');
  codeBox.append(codeLabel, codeBtn);
  root.append(
    codeBox,
    el(
      'div',
      'mpHint',
      (s.mode === 'lan' ? 'LAN' : 'ONLINE') +
        ' · ' +
        (MAPS[l.config.map]?.name ?? l.config.map) +
        ' · first team to ' +
        l.config.maxScore +
        ' kills wins · ' +
        l.players.length +
        '/' +
        l.config.maxPlayers +
        ' players · ' +
        CAMERA_LABELS[l.config.camera],
    ),
  );

  const me = l.players.find((p) => p.id === s.myId);
  const cols = el('div', 'mpTeams');
  ([0, 1] as const).forEach((t) => {
    const col = el('div', 'mpTeam');
    col.style.setProperty('--tc', teamColor(t));
    col.append(el('div', 'mpTeamHead', TEAM_NAMES[t]));
    const members = l.players.filter((p) => p.team === t);
    if (members.length === 0) col.append(el('div', 'mpEmpty', 'empty'));
    for (const p of members) {
      const row = el('div', 'mpPlayer' + (p.id === s.myId ? ' me' : ''));
      row.append(el('span', 'mpPName', p.name));
      if (p.id === ROOM_PREFIX + s.code) row.append(el('span', 'mpTag', 'HOST'));
      if (p.id === s.myId) row.append(el('span', 'mpTag you', 'YOU'));
      col.append(row);
    }
    const jb = button('JOIN ' + TEAM_NAMES[t], 'mpBtn small team', () => s.setTeam(t));
    jb.style.setProperty('--tc', teamColor(t));
    jb.disabled = me?.team === t;
    col.append(jb);
    cols.append(col);
  });
  root.append(cols, buildKitPicker());

  const actions = el('div', 'mpActions');
  if (s.isHost) {
    const start = button('START MATCH', 'mpBtn primary', () => s.startMatch());
    start.disabled = !canStart(l);
    actions.append(start);
    if (start.disabled)
      root.append(el('div', 'mpHint', 'Need at least 2 players, one on each team.'));
  } else {
    root.append(el('div', 'mpHint', 'Waiting for the host to start the match…'));
  }
  actions.append(button('LEAVE', 'mpBtn', leaveToMenu));
  root.append(actions);
  show(root);
  statusEl = null;
}

function leaveToMenu(): void {
  const m = mode;
  teardown();
  renderModeScreen(m);
}

function teardown(): void {
  const was = screen;
  screen = 'menu';
  detachSession();
  removeOverlays();
  const s = session;
  session = null;
  if (was === 'playing' || was === 'ended') leaveMultiplayer();
  s?.leave();
  if (document.pointerLockElement) document.exitPointerLock();
}

function onClosed(reason: string): void {
  if (!session) return;
  const m = mode;
  teardown();
  renderModeScreen(m);
  setStatus(reason || 'Connection closed', 'error');
}

// ---------- match ----------
function onStart(): void {
  const s = session;
  if (!s || screen === 'playing') return;
  screen = 'playing';
  stopLanPoll();
  msgEl.classList.add('hidden');
  buildOverlays();
  updateScoreBar(s.lobby.scores);
  startMultiplayerMatch(s);
  game.gameOver = false;
  try {
    void Promise.resolve(document.body.requestPointerLock()).catch(() => showMenu());
  } catch {
    showMenu();
  }
}

document.addEventListener('pointerlockerror', () => {
  if (screen === 'playing') showMenu();
});

function renderPause(): void {
  const s = session;
  const root = el('div', 'mpScreen');
  root.append(el('h1', 'mpTitle', 'PAUSED'));
  if (s) root.append(el('div', 'mpHint', s.lobby.config.name + ' · match still running'));
  const actions = el('div', 'mpActions');
  root.append(actions);
  actions.append(
    button('RESUME', 'mpBtn primary', () => void document.body.requestPointerLock()),
    button('QUIT GAME', 'mpBtn', leaveMatchToMenu),
  );
  show(root);
}

function leaveMatchToMenu(): void {
  teardown();
  backToMainMenu();
}

// ---------- in-match overlays ----------
let barEl: HTMLElement | null = null;
let feedEl: HTMLElement | null = null;
let scoreboardEl: HTMLElement | null = null;
let endEl: HTMLElement | null = null;

function buildOverlays(): void {
  removeOverlays();
  const host = document.getElementById('hud') ?? document.body;
  barEl = el('div', 'mpScoreBar');
  feedEl = el('div', 'mpFeed');
  scoreboardEl = el('div', 'mpScoreboard');
  scoreboardEl.hidden = true;
  host.append(barEl, feedEl, scoreboardEl);
}

function removeOverlays(): void {
  barEl?.remove();
  feedEl?.remove();
  scoreboardEl?.remove();
  endEl?.remove();
  barEl = feedEl = scoreboardEl = endEl = null;
}

function updateScoreBar(scores: readonly [number, number]): void {
  if (!barEl || !session) return;
  const max = session.lobby.config.maxScore;
  const mk = (t: TeamId): HTMLElement => {
    const s = el('span', 'mpBarTeam', TEAM_NAMES[t] + ' ' + scores[t]);
    s.style.color = teamColor(t);
    return s;
  };
  barEl.replaceChildren(mk(0), el('span', 'mpBarMax', ' / ' + max + ' — '), mk(1));
}

function playerById(id: string): PlayerInfo | undefined {
  return session?.lobby.players.find((p) => p.id === id);
}

function nameSpan(p: PlayerInfo | undefined): HTMLElement {
  const s = el('span', '', p?.name ?? '???');
  if (p) s.style.color = teamColor(p.team);
  return s;
}

window.addEventListener('mp:kill', (e: Event) => {
  if (!session || !feedEl) return;
  const d = (e as CustomEvent<KillMsg>).detail;
  updateScoreBar(d.scores);
  const line = el('div', 'mpFeedLine');
  line.append(nameSpan(playerById(d.killer)), el('span', 'mpArrow', ' ➜ '));
  if (d.weapon) line.append(buildWeaponIcon(d.weapon));
  else if (d.grenade) line.append(el('span', 'mpGrenadeTag', 'HE'));
  line.append(nameSpan(playerById(d.victim)));
  if (d.headshot) line.append(buildHeadshotIcon());
  feedEl.append(line);
  while (feedEl.childElementCount > FEED_MAX) feedEl.firstElementChild?.remove();
  window.setTimeout(() => line.classList.add('fade'), FEED_MS - 600);
  window.setTimeout(() => line.remove(), FEED_MS);
  if (scoreboardEl && !scoreboardEl.hidden) renderScoreboard();
});

window.addEventListener('mp:ping', (e: Event) => {
  if (!session || !feedEl) return;
  const { player, target } = (e as CustomEvent<PingMsg>).detail;
  const line = el('div', 'mpFeedLine');
  line.append(
    nameSpan(playerById(player)),
    el('span', 'mpArrow', target.kind === 'enemy' ? ' marked an enemy' : ' marked a place'),
  );
  feedEl.append(line);
  while (feedEl.childElementCount > FEED_MAX) feedEl.firstElementChild?.remove();
  window.setTimeout(() => line.classList.add('fade'), FEED_MS - 600);
  window.setTimeout(() => line.remove(), FEED_MS);
});

function teamTable(l: LobbyState, t: TeamId, myId: string): HTMLElement {
  const box = el('div', 'mpSbTeam');
  box.style.setProperty('--tc', teamColor(t));
  box.append(el('div', 'mpTeamHead', TEAM_NAMES[t] + '  ' + l.scores[t]));
  const rows = l.players
    .filter((p) => p.team === t)
    .sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);
  const head = el('div', 'mpSbRow head');
  head.append(
    el('span', 'mpSbName', 'PLAYER'),
    el('span', 'mpSbNum', 'K'),
    el('span', 'mpSbNum', 'D'),
  );
  box.append(head);
  for (const p of rows) {
    const r = el('div', 'mpSbRow' + (p.id === myId ? ' me' : '') + (p.alive ? '' : ' dead'));
    r.append(
      el('span', 'mpSbName', p.name),
      el('span', 'mpSbNum', String(p.kills)),
      el('span', 'mpSbNum', String(p.deaths)),
    );
    box.append(r);
  }
  return box;
}

function renderScoreboard(): void {
  if (!scoreboardEl || !session) return;
  const l = session.lobby;
  const wrap = el('div', 'mpSbWrap');
  wrap.append(teamTable(l, 0, session.myId), teamTable(l, 1, session.myId));
  scoreboardEl.replaceChildren(el('div', 'mpSbTitle', l.config.name), wrap);
}

function setScoreboard(visible: boolean): void {
  if (!scoreboardEl) return;
  if (visible) renderScoreboard();
  scoreboardEl.hidden = !visible;
}

document.addEventListener('keydown', (e: KeyboardEvent) => {
  if (e.key !== 'Tab') return;
  if (screen === 'playing') {
    e.preventDefault();
    setScoreboard(true);
  }
});
document.addEventListener('keyup', (e: KeyboardEvent) => {
  if (e.key === 'Tab') setScoreboard(false);
});
window.addEventListener('blur', () => setScoreboard(false));

window.addEventListener('mp:end', (e: Event) => {
  const s = session;
  if (!s || screen === 'ended') return;
  const d = (e as CustomEvent<EndMsg>).detail;
  screen = 'ended';
  setScoreboard(false);
  if (document.pointerLockElement) document.exitPointerLock();
  msgEl.classList.add('hidden');
  updateScoreBar(d.scores);

  const l = s.lobby;
  const me = playerById(s.myId);
  const box = el('div', 'mpEnd');
  const banner = el('div', 'mpBanner', TEAM_NAMES[d.winner] + ' TEAM WINS');
  banner.style.color = teamColor(d.winner);
  const result = el(
    'div',
    'mpResult',
    me ? (me.team === d.winner ? 'VICTORY' : 'DEFEAT') : 'MATCH OVER',
  );
  const final = el('div', 'mpFinal');
  const sc = (t: TeamId): HTMLElement => {
    const x = el('span', '', TEAM_NAMES[t] + ' ' + d.scores[t]);
    x.style.color = teamColor(t);
    return x;
  };
  final.append(sc(0), el('span', '', '  —  '), sc(1));
  const wrap = el('div', 'mpSbWrap');
  wrap.append(teamTable(l, 0, s.myId), teamTable(l, 1, s.myId));
  box.append(banner, result, final, wrap, button('LEAVE', 'mpBtn primary', leaveMatchToMenu));
  endEl?.remove();
  endEl = box;
  document.body.append(box);
});
