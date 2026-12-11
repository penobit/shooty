import { game } from '../state.ts';
import { msgEl, showMenu, registerMenuHooks, buildKitPicker } from './hud.ts';
import { buildMapPicker } from './map-picker.ts';
import {
  BOMB_ROUNDS,
  CAMERA_MODES,
  DEFAULT_GAME_MODE,
  DEFAULT_MAX_SCORE,
  GAME_MODES,
  GAME_MODE_NAMES,
  MAX_PLAYERS,
  ROOM_PREFIX,
  TEAM_COLORS,
  TEAM_NAMES,
  isGameMode,
} from '../net/protocol.ts';
import type {
  CameraMode,
  GameMode,
  HostMsg,
  LobbyState,
  NetMode,
  PlayerInfo,
  RoomListing,
  RoundState,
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
import {
  ROUND_END_TEXT,
  getRoundHud,
  mountRoundHud,
  ordinal,
  placeOf,
  rankPlayers,
  removeRoundHud,
} from './round-hud.ts';

// Multiplayer menus, lobby and in-match overlays. All remote strings (player/room names) are
// written with textContent only, never innerHTML.

type KillMsg = Extract<HostMsg, { t: 'kill' }>;
type PingMsg = Extract<HostMsg, { t: 'ping' }>;
type EndMsg = Extract<HostMsg, { t: 'end' }>;
interface RoundEventDetail {
  round: RoundState;
  prevPhase: RoundState['phase'] | null;
}
type Screen = 'none' | 'menu' | 'lobby' | 'playing' | 'ended';

const NAME_KEY = 'fps.mpName';
const CAMERA_KEY = 'fps.mpCamera';
const GAME_MODE_KEY = 'fps.mpGameMode';
const DEFAULT_FFA_SCORE = 20;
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

const GAME_MODE_DESCRIPTIONS: Record<GameMode, string> = {
  tdm: 'Two teams, respawns on — first team to the kill limit wins',
  ffa: 'Everyone for themselves, respawns on — first player to the kill limit wins',
  bomb: `Best of ${BOMB_ROUNDS} · no respawns · attackers plant, defenders defuse`,
};

const FFA_NAME_COLOR = '#ff9b8a';
const FFA_ME_COLOR = '#9fd8ff';

function loadGameMode(): GameMode {
  try {
    const v = localStorage.getItem(GAME_MODE_KEY);
    if (isGameMode(v)) return v;
  } catch {
    /* storage unavailable */
  }
  return DEFAULT_GAME_MODE;
}

let selectedGameMode: GameMode = loadGameMode();

function saveGameMode(m: GameMode): void {
  selectedGameMode = m;
  try {
    localStorage.setItem(GAME_MODE_KEY, m);
  } catch {
    /* ignore */
  }
}

function defaultScoreFor(m: GameMode): number {
  return m === 'ffa' ? DEFAULT_FFA_SCORE : DEFAULT_MAX_SCORE;
}

function scoreLabelFor(m: GameMode): string {
  return m === 'ffa' ? 'KILLS TO WIN' : 'TEAM KILLS';
}

/** Mode of a room/lobby config (older hosts may omit it). */
function modeOf(cfg: { mode?: unknown }): GameMode {
  return isGameMode(cfg.mode) ? cfg.mode : DEFAULT_GAME_MODE;
}

/** Short rule summary used in the lobby subtitle and the room list. */
function goalText(m: GameMode, maxScore: number): string {
  if (m === 'ffa') return 'first to ' + maxScore + ' kills wins';
  if (m === 'bomb') return 'Best of ' + BOMB_ROUNDS + ' · attackers plant, defenders defuse';
  return 'first team to ' + maxScore + ' kills wins';
}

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

function buildGameModePicker(onChange: (m: GameMode) => void): HTMLElement {
  return buildDialogPicker({
    label: 'GAME MODE',
    options: GAME_MODES.map((key) => ({
      key,
      name: GAME_MODE_NAMES[key],
      description: GAME_MODE_DESCRIPTIONS[key],
    })),
    getSelected: () => selectedGameMode,
    onSelect: (m) => {
      const prev = selectedGameMode;
      saveGameMode(m);
      if (prev !== m) onChange(m);
    },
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
  const scoreIn = numInput(defaultScoreFor(selectedGameMode), 5, 200);
  const playersIn = numInput(MAX_PLAYERS, 2, MAX_PLAYERS);
  const scoreField = field(scoreLabelFor(selectedGameMode), scoreIn);
  scoreField.classList.add('mpScoreField');
  const roundsHint = el('div', 'mpHint mpRoundsHint', 'Best of ' + BOMB_ROUNDS + ' rounds');
  // The score field follows the mode: team kills (tdm), kills to win (ffa), hidden for bomb.
  const applyMode = (m: GameMode, prev: GameMode): void => {
    const label = scoreField.querySelector('.mpLabel');
    if (label) label.textContent = scoreLabelFor(m);
    if (scoreIn.value === String(defaultScoreFor(prev))) scoreIn.value = String(defaultScoreFor(m));
    scoreField.hidden = m === 'bomb';
    roundsHint.hidden = m !== 'bomb';
  };
  let shownMode = selectedGameMode;
  applyMode(shownMode, shownMode);
  const createForm = el('form', 'mpCard');
  createForm.append(
    el('div', 'mpCardTitle', 'CREATE ROOM'),
    field('ROOM NAME', roomIn),
    buildGameModePicker((m) => {
      applyMode(m, shownMode);
      shownMode = m;
    }),
    scoreField,
    roundsHint,
    field('MAX PLAYERS', playersIn),
    buildMapPicker(),
    buildCameraPicker(),
  );
  const createBtn = el('button', 'mpBtn primary', 'CREATE ROOM');
  createBtn.type = 'submit';
  createForm.append(createBtn);
  createForm.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const gameMode = selectedGameMode;
    const cfg = {
      name: roomIn.value.trim().slice(0, 24) || cleanName() + "'s room",
      mode: gameMode,
      maxScore: clampInt(scoreIn.value, 5, 200, defaultScoreFor(gameMode)),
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
            GAME_MODE_NAMES[modeOf(r)] +
            ' · ' +
            (MAPS[r.map]?.name ?? r.map) +
            ' · ' +
            r.players +
            '/' +
            r.maxPlayers +
            ' players · ' +
            (modeOf(r) === 'bomb' ? 'best of ' + BOMB_ROUNDS : 'first to ' + r.maxScore) +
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

export function canStart(l: LobbyState): boolean {
  if (modeOf(l.config) === 'ffa') return l.players.length >= 2;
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
        GAME_MODE_NAMES[modeOf(l.config)] +
        ' · ' +
        (MAPS[l.config.map]?.name ?? l.config.map) +
        ' · ' +
        goalText(modeOf(l.config), l.config.maxScore) +
        ' · ' +
        l.players.length +
        '/' +
        l.config.maxPlayers +
        ' players · ' +
        CAMERA_LABELS[l.config.camera],
    ),
  );

  const me = l.players.find((p) => p.id === s.myId);
  const ffa = modeOf(l.config) === 'ffa';
  const cols = el('div', 'mpTeams');
  const playerRow = (p: PlayerInfo): HTMLElement => {
    const row = el('div', 'mpPlayer' + (p.id === s.myId ? ' me' : ''));
    row.append(el('span', 'mpPName', p.name));
    if (p.id === ROOM_PREFIX + s.code) row.append(el('span', 'mpTag', 'HOST'));
    if (p.id === s.myId) row.append(el('span', 'mpTag you', 'YOU'));
    return row;
  };
  if (ffa) {
    // free for all: one list, no team buttons
    const col = el('div', 'mpTeam mpFfaList');
    col.style.setProperty('--tc', FFA_NAME_COLOR);
    col.append(el('div', 'mpTeamHead', 'PLAYERS'));
    if (l.players.length === 0) col.append(el('div', 'mpEmpty', 'empty'));
    for (const p of l.players) col.append(playerRow(p));
    cols.append(col);
  }
  const teams: readonly TeamId[] = ffa ? [] : [0, 1];
  teams.forEach((t) => {
    const col = el('div', 'mpTeam');
    col.style.setProperty('--tc', teamColor(t));
    col.append(el('div', 'mpTeamHead', TEAM_NAMES[t]));
    const members = l.players.filter((p) => p.team === t);
    if (members.length === 0) col.append(el('div', 'mpEmpty', 'empty'));
    for (const p of members) col.append(playerRow(p));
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
      root.append(
        el(
          'div',
          'mpHint',
          ffa ? 'Need at least 2 players.' : 'Need at least 2 players, one on each team.',
        ),
      );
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
let feedEl: HTMLElement | null = null;
let scoreboardEl: HTMLElement | null = null;
let endEl: HTMLElement | null = null;

function buildOverlays(): void {
  removeOverlays();
  const host = document.getElementById('hud') ?? document.body;
  // top-centre match HUD (scores / leader / bomb round clock), see ui/round-hud.ts
  const hud = mountRoundHud(host);
  const s = session;
  if (s) {
    const me = s.lobby.players.find((p) => p.id === s.myId);
    hud.setMatch({
      mode: modeOf(s.lobby.config),
      myId: s.myId,
      myTeam: me?.team ?? 0,
      maxScore: s.lobby.config.maxScore,
    });
    hud.setRound(s.lobby.round ?? null);
  }
  feedEl = el('div', 'mpFeed');
  scoreboardEl = el('div', 'mpScoreboard');
  scoreboardEl.hidden = true;
  host.append(feedEl, scoreboardEl);
}

function removeOverlays(): void {
  removeRoundHud();
  feedEl?.remove();
  scoreboardEl?.remove();
  endEl?.remove();
  feedEl = scoreboardEl = endEl = null;
}

function updateScoreBar(scores: readonly [number, number]): void {
  const s = session;
  if (!s) return;
  const hud = getRoundHud();
  if (!hud) return;
  const me = s.lobby.players.find((p) => p.id === s.myId);
  if (me) hud.setMyTeam(me.team);
  hud.setLobby(s.lobby.players, scores);
}

function currentMode(): GameMode {
  return session ? modeOf(session.lobby.config) : DEFAULT_GAME_MODE;
}

function playerById(id: string): PlayerInfo | undefined {
  return session?.lobby.players.find((p) => p.id === id);
}

/** Name colour: team colour, or (free for all) me vs everyone else. */
function nameColor(p: PlayerInfo): string {
  if (currentMode() === 'ffa') return p.id === session?.myId ? FFA_ME_COLOR : FFA_NAME_COLOR;
  return teamColor(p.team);
}

function nameSpan(p: PlayerInfo | undefined): HTMLElement {
  const s = el('span', '', p?.name ?? '???');
  if (p) s.style.color = nameColor(p);
  return s;
}

function pushFeedLine(line: HTMLElement): void {
  if (!feedEl) return;
  feedEl.append(line);
  while (feedEl.childElementCount > FEED_MAX) feedEl.firstElementChild?.remove();
  window.setTimeout(() => line.classList.add('fade'), FEED_MS - 600);
  window.setTimeout(() => line.remove(), FEED_MS);
}

window.addEventListener('mp:kill', (e: Event) => {
  if (!session || !feedEl) return;
  const d = (e as CustomEvent<KillMsg>).detail;
  updateScoreBar(d.scores);
  const line = el('div', 'mpFeedLine');
  line.append(nameSpan(playerById(d.killer)), el('span', 'mpArrow', ' ➜ '));
  if (d.weapon) line.append(buildWeaponIcon(d.weapon));
  line.append(nameSpan(playerById(d.victim)));
  if (d.headshot) line.append(buildHeadshotIcon());
  pushFeedLine(line);
  if (scoreboardEl && !scoreboardEl.hidden) renderScoreboard();
});

// Bomb mode round events in the feed (plant, round result, next round side).
window.addEventListener('mp:round', (e: Event) => {
  const s = session;
  if (!s || !feedEl) return;
  const { round, prevPhase } = (e as CustomEvent<RoundEventDetail>).detail;
  const me = playerById(s.myId);
  const teamText = (t: TeamId): HTMLElement => {
    const x = el('span', '', TEAM_NAMES[t]);
    x.style.color = teamColor(t);
    return x;
  };
  const line = el('div', 'mpFeedLine');
  if (round.phase === 'planted' && prevPhase !== 'planted') {
    line.append(el('span', 'mpArrow', 'BOMB PLANTED AT ' + (round.bomb?.site ?? '?')));
  } else if (round.phase === 'post' && round.winner !== null) {
    const reason = round.reason ? ' · ' + ROUND_END_TEXT[round.reason] : '';
    line.append(
      teamText(round.winner),
      el('span', 'mpArrow', ' wins round ' + round.round + reason),
    );
  } else if (round.phase === 'pre' && me) {
    const side = round.attackers === me.team ? 'ATTACK' : 'DEFEND';
    line.append(el('span', 'mpArrow', 'ROUND ' + round.round + ' · YOU ' + side));
  } else return;
  pushFeedLine(line);
});

window.addEventListener('mp:ping', (e: Event) => {
  if (!session || !feedEl) return;
  const { player, target } = (e as CustomEvent<PingMsg>).detail;
  const line = el('div', 'mpFeedLine');
  line.append(
    nameSpan(playerById(player)),
    el('span', 'mpArrow', target.kind === 'enemy' ? ' marked an enemy' : ' marked a place'),
  );
  pushFeedLine(line);
});

function playerTable(
  title: string,
  color: string,
  rows: readonly PlayerInfo[],
  myId: string,
  ranked = false,
): HTMLElement {
  const box = el('div', 'mpSbTeam');
  box.style.setProperty('--tc', color);
  box.append(el('div', 'mpTeamHead', title));
  const head = el('div', 'mpSbRow head');
  if (ranked) head.append(el('span', 'mpSbNum', '#'));
  head.append(
    el('span', 'mpSbName', 'PLAYER'),
    el('span', 'mpSbNum', 'K'),
    el('span', 'mpSbNum', 'D'),
  );
  box.append(head);
  for (const p of rows) {
    const r = el('div', 'mpSbRow' + (p.id === myId ? ' me' : '') + (p.alive ? '' : ' dead'));
    if (ranked) r.append(el('span', 'mpSbNum', String(placeOf(rows, p.id))));
    r.append(
      el('span', 'mpSbName', p.name),
      el('span', 'mpSbNum', String(p.kills)),
      el('span', 'mpSbNum', String(p.deaths)),
    );
    box.append(r);
  }
  return box;
}

function teamTable(l: LobbyState, t: TeamId, myId: string): HTMLElement {
  const rows = l.players
    .filter((p) => p.team === t)
    .sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);
  return playerTable(TEAM_NAMES[t] + '  ' + l.scores[t], teamColor(t), rows, myId);
}

/** Free for all: a single list ranked by kills. */
function rankedTable(l: LobbyState, myId: string): HTMLElement {
  return playerTable('PLAYERS', FFA_NAME_COLOR, rankPlayers(l.players), myId, true);
}

function standings(l: LobbyState, myId: string): HTMLElement {
  const wrap = el('div', 'mpSbWrap');
  if (modeOf(l.config) === 'ffa') wrap.append(rankedTable(l, myId));
  else wrap.append(teamTable(l, 0, myId), teamTable(l, 1, myId));
  return wrap;
}

function renderScoreboard(): void {
  if (!scoreboardEl || !session) return;
  const l = session.lobby;
  scoreboardEl.replaceChildren(el('div', 'mpSbTitle', l.config.name), standings(l, session.myId));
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
  const gameMode = modeOf(l.config);
  const box = el('div', 'mpEnd');
  let banner: HTMLElement;
  let result: HTMLElement;
  const final = el('div', 'mpFinal');
  if (gameMode === 'ffa') {
    const winner = d.winnerId ? playerById(d.winnerId) : rankPlayers(l.players)[0];
    const won = winner !== undefined && winner.id === s.myId;
    banner = el(
      'div',
      'mpBanner',
      won ? 'VICTORY' : (winner?.name.toUpperCase() ?? 'NOBODY') + ' WINS',
    );
    banner.style.color = won ? FFA_ME_COLOR : FFA_NAME_COLOR;
    result = el(
      'div',
      'mpResult',
      me ? 'YOU PLACED ' + ordinal(placeOf(l.players, me.id)) : 'MATCH OVER',
    );
    final.append(el('span', '', (winner?.name ?? '???') + ' · ' + (winner?.kills ?? 0) + ' kills'));
  } else {
    banner = el('div', 'mpBanner', TEAM_NAMES[d.winner] + ' TEAM WINS');
    banner.style.color = teamColor(d.winner);
    result = el(
      'div',
      'mpResult',
      me ? (me.team === d.winner ? 'VICTORY' : 'DEFEAT') : 'MATCH OVER',
    );
    const sc = (t: TeamId): HTMLElement => {
      const x = el('span', '', TEAM_NAMES[t] + ' ' + d.scores[t]);
      x.style.color = teamColor(t);
      return x;
    };
    if (gameMode === 'bomb') final.append(el('span', '', 'ROUNDS  '));
    final.append(sc(0), el('span', '', '  —  '), sc(1));
  }
  const wrap = standings(l, s.myId);
  box.append(banner, result, final, wrap, button('LEAVE', 'mpBtn primary', leaveMatchToMenu));
  endEl?.remove();
  endEl = box;
  document.body.append(box);
});
