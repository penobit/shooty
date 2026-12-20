import { requestGameControl, exitGameControl, isTouchDevice } from '../systems/touch-session.ts';
import { game } from '../state.ts';
import { msgEl, showMenu, registerMenuHooks } from './hud.ts';
import { speakingIds, updateVoiceIndicators } from './voice-indicators.ts';
import { registerTabHandler, showMenuScreen, type MenuShellElement } from './menu/shell.ts';
import type { MenuAction, MenuScreen } from './menu/types.ts';
import { buildLoadoutSummary, openLoadoutDialog } from './menu/loadout-panel.ts';
import { openSettingsDialog } from './menu/settings-panel.ts';
import { mountMenuStage, type MenuStageMode } from './lobby/menu-stage.ts';
import { buildMapPicker } from './map-picker.ts';
import {
  BOMB_ROUNDS,
  CAMERA_MODES,
  DEFAULT_GAME_MODE,
  DEFAULT_MAX_SCORE,
  GAME_MODES,
  GAME_MODE_NAMES,
  MAX_PLAYERS,
  TEAM_NAMES,
} from '../net/protocol.ts';
import type {
  GameMode,
  HostMsg,
  LobbyState,
  NetMode,
  PlayerInfo,
  RoomConfig,
  RoundState,
  Session,
  TeamId,
} from '../net/protocol.ts';
import { createRoom, joinRoom, listRooms } from '../net/session.ts';
import { findMatch, type MatchSearch, type MatchmakingStatus } from '../net/matchmaking.ts';
import { getLoadout, getPrefs, getProfile, updatePrefs } from '../storage/store.ts';
import {
  leaveMultiplayer,
  startMultiplayerMatch,
  stopMultiplayerMatch,
  getVoiceChat,
  startRoomVoice,
  stopRoomVoice,
} from '../systems/mp-game.ts';
import { MAPS, MAP_KEYS, DEFAULT_MAP } from '../maps/definitions.ts';
import { getSelectedMapKey } from '../maps/selection.ts';
import { buildHeadshotIcon, buildWeaponIcon } from './weapon-icon.ts';
import { buildDialogPicker } from './dialog-picker.ts';
import { ConnectionQualityElement } from './connection-quality.ts';
import {
  ROUND_END_TEXT,
  getRoundHud,
  mountRoundHud,
  ordinal,
  placeOf,
  rankPlayers,
  removeRoundHud,
} from './round-hud.ts';
import { CAMERA_LABELS, el, errText, goalText, modeOf, netLabel } from './mp/format.ts';
import { createMatchSearch, type MatchSearchElement } from './mp/match-search.ts';
import { createRoomBrowser } from './mp/room-browser.ts';
import {
  buildMatchCard,
  buildRoster,
  createLobbyStatus,
  lineupMembers,
  teamCapacity,
  teamColor,
  type LobbyStatusElement,
} from './mp/lobby-view.ts';
import { showToast } from './toast.ts';

// Multiplayer menus (hub, quick match, server browser, create / join, pre-game lobby, pause)
// rendered on the menu shell, plus the in-match overlays. All remote strings (player / room
// names) are written with textContent only, never innerHTML.

type KillMsg = Extract<HostMsg, { t: 'kill' }>;
type PingMsg = Extract<HostMsg, { t: 'ping' }>;
type EndMsg = Extract<HostMsg, { t: 'end' }>;
interface RoundEventDetail {
  round: RoundState;
  prevPhase: RoundState['phase'] | null;
}
type Screen = 'none' | 'menu' | 'search' | 'lobby' | 'playing' | 'ended';

const DEFAULT_FFA_SCORE = 20;
const ROOM_POLL_MS = 2000;
const FEED_MAX = 5;
const FEED_MS = 5000;

const CAMERA_DESCRIPTIONS: Record<(typeof CAMERA_MODES)[number], string> = {
  free: 'Players switch between FPP and TPP with Z',
  tpp: 'Everyone plays over the shoulder',
  fpp: 'Everyone plays in first person',
};

const GAME_MODE_DESCRIPTIONS: Record<GameMode, string> = {
  tdm: 'Two teams, respawns on — first team to the kill limit wins',
  ffa: 'Everyone for themselves, respawns on — first player to the kill limit wins',
  bomb: `Best of ${BOMB_ROUNDS} · no respawns · attackers plant, defenders defuse`,
};

const NET_HINTS: Record<NetMode, string> = {
  internet:
    'Online matches connect peer to peer. Quick match joins an open public lobby or hosts a new one.',
  lan: "LAN mode needs everyone to open the host machine's URL printed by the dev server.",
};

const FFA_NAME_COLOR = '#ff9b8a';
const FFA_ME_COLOR = '#9fd8ff';

function defaultScoreFor(m: GameMode): number {
  return m === 'ffa' ? DEFAULT_FFA_SCORE : DEFAULT_MAX_SCORE;
}

let screen: Screen = 'none';
let session: Session | null = null;
let unsubs: Array<() => void> = [];
let busy = false;
let search: MatchSearch | null = null;
let quickMatchAllModes = true;

// The shell screen currently shown by this module, its action factory and content root.
let shell: MenuShellElement | null = null;
let screenActions: () => MenuAction[] = () => [];
let screenRoot: HTMLElement | null = null;

// lobby widgets, built once per lobby and updated in place on every roster change
let lobbyStatus: LobbyStatusElement | null = null;
let lobbySide: HTMLElement | null = null;
let lobbyCard: HTMLElement | null = null;
let lobbySettings: HTMLElement | null = null;

// ---------- helpers ----------
function button(label: string, cls: string, onClick: () => void): HTMLButtonElement {
  const b = el('button', cls, label);
  b.type = 'button';
  b.addEventListener('click', onClick);
  return b;
}

function netMode(): NetMode {
  return getPrefs().netMode;
}

function playerName(): string {
  return getProfile().name.trim().slice(0, 16) || 'Player';
}

function field(label: string, control: HTMLElement): HTMLLabelElement {
  const l = el('label', 'mm-field');
  l.append(el('span', 'mm-label', label), control);
  return l;
}

function input(type: string, value: string, max?: number): HTMLInputElement {
  const i = el('input', 'mm-input');
  i.type = type;
  i.value = value;
  i.autocomplete = 'off';
  i.spellcheck = false;
  if (max) i.maxLength = max;
  return i;
}

/** Segmented two/three-way toggle (ONLINE | LAN, PUBLIC | PRIVATE). */
function segmented<K extends string>(
  label: string,
  options: readonly { key: K; name: string }[],
  get: () => K,
  set: (k: K) => void,
): HTMLElement {
  const wrap = el('div', 'mm-seg');
  wrap.setAttribute('role', 'group');
  wrap.setAttribute('aria-label', label);
  const sync = (): void => {
    wrap.querySelectorAll<HTMLButtonElement>('button').forEach((b) => {
      const on = b.dataset['key'] === get();
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
    });
  };
  for (const o of options) {
    const b = button(o.name, 'mm-segBtn', () => {
      set(o.key);
      sync();
    });
    b.dataset['key'] = o.key;
    wrap.append(b);
  }
  sync();
  return wrap;
}

function stopSearch(): void {
  const s = search;
  search = null;
  s?.cancel();
}

/** Render a shell screen owned by this module. Polling / timers live in the content's web
 * components and stop on their own once the screen is replaced. */
function present(
  s: Omit<MenuScreen, 'actions' | 'content'> & { content: HTMLElement[] },
  actions: () => MenuAction[],
): void {
  screenActions = actions;
  const root = el('div', 'mm-screen');
  root.append(...s.content);
  screenRoot = root;
  shell = showMenuScreen({ ...s, content: [root], actions: decorate(actions()) });
}

function decorate(actions: MenuAction[]): MenuAction[] {
  return busy ? actions.map((a) => ({ ...a, disabled: true })) : actions;
}

function refreshActions(): void {
  shell?.setActions(decorate(screenActions()));
}

function setStatus(text: string, kind: 'info' | 'error' = 'info'): void {
  shell?.setStatus(text, kind);
}

function setBusy(b: boolean): void {
  busy = b;
  screenRoot
    ?.querySelectorAll<HTMLButtonElement | HTMLInputElement>('button, input')
    .forEach((c) => {
      c.disabled = b;
    });
  refreshActions();
}

function buildGameModePicker(onChange: (m: GameMode) => void): HTMLElement {
  return buildDialogPicker({
    label: 'GAME MODE',
    options: GAME_MODES.map((key) => ({
      key,
      name: GAME_MODE_NAMES[key],
      description: GAME_MODE_DESCRIPTIONS[key],
    })),
    getSelected: () => getPrefs().gameMode,
    onSelect: (m) => {
      const prev = getPrefs().gameMode;
      updatePrefs({ gameMode: m });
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
    getSelected: () => getPrefs().camera,
    onSelect: (camera) => updatePrefs({ camera }),
  });
}

// typing in menu fields must not trigger game hotkeys (Q/R/1/2/4 ...) nor the action bar keys
for (const t of ['keydown', 'keyup'] as const)
  msgEl.addEventListener(t, (e: Event) => {
    if ((e.target as Element).closest('input, textarea, select')) e.stopPropagation();
  });

// ---------- main-menu entry points ----------
export function mainMenuActions(): MenuAction[] {
  return [
    {
      id: 'mp-internet',
      label: 'ONLINE MULTIPLAYER',
      key: 'M',
      onSelect: () => openMultiplayerMode('internet'),
    },
    {
      id: 'mp-lan',
      label: 'LAN MULTIPLAYER',
      key: 'N',
      onSelect: () => openMultiplayerMode('lan'),
    },
  ];
}

registerMenuHooks((): boolean => {
  if (screen === 'playing') {
    renderPause();
    return true;
  }
  if (screen === 'ended') {
    msgEl.classList.add('hidden');
    return true;
  }
  // The hub / browser / create screens sit next to the other nav tabs: navigating away
  // (showMenu) simply leaves them. Matchmaking and the lobby keep the overlay.
  if (screen === 'menu') {
    screen = 'none';
    busy = false;
    return false;
  }
  return screen !== 'none';
}, mainMenuActions);

registerTabHandler('multiplayer', () => openMultiplayerMode());

function backToMainMenu(): void {
  stopSearch();
  screen = 'none';
  busy = false;
  shell = null;
  screenRoot = null;
  showMenu();
}

// Entry point used by the lazy loader / multiplayer tab. The module is only downloaded when
// the player opens the multiplayer menus.
export function openMultiplayerMode(m?: NetMode): void {
  if (session) return; // already in a lobby / match
  if (m && m !== netMode()) updatePrefs({ netMode: m });
  renderHub();
}

// ---------- hub ----------
function renderHub(): void {
  stopSearch();
  screen = 'menu';
  busy = false;
  const net = netMode();

  const toggle = segmented<NetMode>(
    'NETWORK',
    [
      { key: 'internet', name: 'ONLINE' },
      { key: 'lan', name: 'LAN' },
    ],
    netMode,
    (k) => {
      if (k !== netMode()) switchNet(k);
    },
  );
  const pickers = el('div', 'mm-pickers');
  pickers.hidden = quickMatchAllModes;
  pickers.append(
    buildGameModePicker(() => undefined),
    buildMapPicker(),
    buildCameraPicker(),
  );

  const who = el('section', 'mm-card mm-who');
  who.append(el('div', 'mm-cardTitle', 'PLAYING AS'), el('div', 'mm-whoName', playerName()));
  const loadout = el('section', 'mm-card mm-loadoutCard');
  loadout.append(el('div', 'mm-cardTitle', 'LOADOUT'), buildLoadoutSummary());
  const hint = el('section', 'mm-card mm-hintCard');
  hint.append(
    el('div', 'mm-cardTitle', netLabel(net) + ' PLAY'),
    el('p', 'mm-hint', NET_HINTS[net]),
  );

  present(
    {
      tab: 'multiplayer',
      kicker: netLabel(net) + ' MULTIPLAYER',
      title: 'MULTIPLAYER',
      dockPrimary: true,
      subtitle: 'Quick match into an open lobby, or host your own',
      content: [
        field('NETWORK', toggle),
        field(
          'QUICK MATCH MODES',
          segmented(
            'QUICK MATCH MODES',
            [
              { key: 'all', name: 'ALL MODES' },
              { key: 'selected', name: 'SELECTED MODE' },
            ],
            () => (quickMatchAllModes ? 'all' : 'selected'),
            (value) => {
              quickMatchAllModes = value === 'all';
              pickers.hidden = quickMatchAllModes;
            },
          ),
        ),
        pickers,
      ],
      side: [who, loadout, hint],
    },
    () => [
      { id: 'quick', label: 'QUICK MATCH', key: 'ENTER', primary: true, onSelect: startQuickMatch },
      { id: 'create', label: 'CREATE MATCH', key: 'C', onSelect: renderCreate },
      { id: 'browser', label: 'SERVER BROWSER', key: 'B', onSelect: renderBrowser },
      { id: 'join', label: 'JOIN BY CODE', key: 'J', onSelect: renderJoinCode },
      {
        id: 'loadout',
        label: 'LOADOUT',
        key: 'L',
        onSelect: () =>
          openLoadoutDialog(() => {
            if (
              screen === 'menu' &&
              screenRoot?.isConnected &&
              screenRoot.querySelector('.mm-pickers')
            )
              renderHub();
          }),
      },
      {
        id: 'net',
        label: net === 'lan' ? 'SWITCH TO ONLINE' : 'SWITCH TO LAN',
        key: 'TAB',
        onSelect: () => switchNet(netMode() === 'lan' ? 'internet' : 'lan'),
      },
      { id: 'back', label: 'BACK', key: 'ESC', onSelect: backToMainMenu },
    ],
  );
}

function switchNet(m: NetMode): void {
  updatePrefs({ netMode: m });
  renderHub();
}

// ---------- connect ----------
/** Run a create / join; on success enter the lobby unless the player navigated away. */
async function connect(fn: () => Promise<Session>, text: string): Promise<void> {
  if (busy) return;
  const root = screenRoot;
  setBusy(true);
  setStatus(text);
  try {
    const s = await fn();
    busy = false;
    if (screen !== 'menu' || !root?.isConnected) {
      s.leave(); // the player left this screen while connecting
      return;
    }
    enterLobby(s);
  } catch (e) {
    if (screenRoot !== root) {
      busy = false;
      return;
    }
    setBusy(false);
    setStatus(errText(e), 'error');
  }
}

function fallbackConfig(): RoomConfig {
  const p = getPrefs();
  return {
    name: playerName() + "'s match",
    mode: p.gameMode,
    maxScore: defaultScoreFor(p.gameMode),
    maxPlayers: MAX_PLAYERS,
    map: getSelectedMapKey() || DEFAULT_MAP,
    camera: p.camera,
    visibility: 'public',
  };
}

// ---------- quick match ----------
function statusLine(s: MatchmakingStatus): [text: string, key: string] {
  if (s.phase === 'searching')
    return [
      'SEARCHING · ' + s.roomsSeen + (s.roomsSeen === 1 ? ' ROOM' : ' ROOMS') + ' SCANNED',
      'searching',
    ];
  if (s.phase === 'joining')
    return [
      'JOINING ' + s.room.name + ' · ' + s.room.players + '/' + s.room.maxPlayers,
      'joining:' + s.room.code,
    ];
  return ['NO OPEN MATCH FOUND · CREATING LOBBY', 'creating'];
}

function startQuickMatch(): void {
  if (busy || search) return;
  const net = netMode();
  const prefs = getPrefs();
  const fallback = fallbackConfig();
  const searchMode = quickMatchAllModes ? 'any' : prefs.gameMode;
  const modeLabel = searchMode === 'any' ? 'ALL MODES' : GAME_MODE_NAMES[searchMode];
  screen = 'search';
  const panel: MatchSearchElement = createMatchSearch();
  panel.setChips(['LAN FIRST · ONLINE', modeLabel, MAPS[fallback.map]?.name ?? fallback.map]);
  panel.pushStatus('LOOKING FOR AN OPEN LOBBY…', 'start');
  present(
    {
      tab: null,
      layout: 'lobby',
      stage: {
        kind: 'lobby',
        members: [
          {
            id: 'me',
            name: playerName(),
            team: null,
            isHost: false,
            isMe: true,
            ready: false,
            loadout: { ...getLoadout() },
            skin: getProfile().skin,
          },
        ],
        maxSlots: 4,
        searching: true,
      },
      kicker: 'LAN FIRST · QUICK MATCH',
      title: 'SEARCHING FOR MATCH',
      subtitle: modeLabel,
      content: [],
      side: [panel],
    },
    () => [
      { id: 'cancel', label: 'CANCEL', key: 'ESC', primary: true, onSelect: cancelQuickMatch },
    ],
  );
  panel.start();

  let mine: MatchSearch;
  try {
    mine = findMatch(net, playerName(), { mode: searchMode }, fallback, (s) => {
      if (search !== mine) return;
      const [text, key] = statusLine(s);
      panel.pushStatus(text, key);
    });
  } catch (e) {
    renderHub();
    setStatus(errText(e), 'error');
    return;
  }
  search = mine;
  mine.done.then(
    (s) => {
      if (search !== mine || screen !== 'search') {
        s.leave(); // cancelled while the join completed
        return;
      }
      search = null;
      enterLobby(s);
    },
    (e: unknown) => {
      if (search !== mine) return; // cancelled
      search = null;
      renderHub();
      setStatus(errText(e), 'error');
    },
  );
}

function cancelQuickMatch(): void {
  stopSearch();
  renderHub();
}

// ---------- create ----------
function renderCreate(): void {
  screen = 'menu';
  busy = false;
  let net = netMode();
  let visibility: 'public' | 'private' = net === 'lan' ? 'public' : 'private';

  const roomIn = input('text', playerName() + "'s room", 24);

  const form = el('form', 'mm-form mm-createForm');
  const basics = el('div', 'mm-formCol');
  basics.append(
    field('ROOM NAME', roomIn),
    field(
      'NETWORK',
      segmented(
        'NETWORK',
        [
          { key: 'lan', name: 'LAN' },
          { key: 'internet', name: 'ONLINE' },
        ],
        () => net,
        (value) => {
          net = value;
          updatePrefs({ netMode: value });
        },
      ),
    ),
    field(
      'VISIBILITY',
      segmented(
        'VISIBILITY',
        [
          { key: 'private', name: 'PRIVATE' },
          { key: 'public', name: 'PUBLIC' },
        ],
        () => visibility,
        (k) => (visibility = k),
      ),
    ),
  );
  form.append(basics);
  const submit = (): void => {
    const m = getPrefs().gameMode;
    const cfg: RoomConfig = {
      name: roomIn.value.trim().slice(0, 24) || playerName() + "'s room",
      mode: m,
      maxScore: defaultScoreFor(m),
      maxPlayers: MAX_PLAYERS,
      map: getSelectedMapKey() || DEFAULT_MAP,
      camera: getPrefs().camera,
      visibility,
    };
    void connect(() => createRoom(net, playerName(), cfg), 'Creating match…');
  };
  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    submit();
  });

  const hint = el('section', 'mm-card mm-hintCard');
  hint.append(
    el('div', 'mm-cardTitle', 'PRIVATE OR PUBLIC'),
    el(
      'p',
      'mm-hint',
      'Private matches are joined with the room code only. Public matches also appear in quick match and the server browser.',
    ),
  );
  present(
    {
      tab: 'multiplayer',
      kicker: 'MULTIPLAYER',
      title: 'CREATE MATCH',
      content: [form],
      side: [hint],
    },
    () => [
      { id: 'create', label: 'CREATE MATCH', key: 'ENTER', primary: true, onSelect: submit },
      { id: 'back', label: 'BACK', key: 'ESC', onSelect: renderHub },
    ],
  );
}

// ---------- server browser ----------
function renderBrowser(): void {
  screen = 'menu';
  busy = false;
  const net = netMode();
  const browser = createRoomBrowser({
    load: () => listRooms(net),
    intervalMs: ROOM_POLL_MS,
    isBusy: () => busy,
    emptyText:
      net === 'lan'
        ? 'No LAN servers found. Create a match!'
        : 'No public matches right now. Create one!',
    onJoin: (r) =>
      void connect(() => joinRoom(net, playerName(), r.code), 'Joining ' + r.name + '…'),
  });
  const hint = el('section', 'mm-card mm-hintCard');
  hint.append(
    el('div', 'mm-cardTitle', netLabel(net) + ' SERVERS'),
    el('p', 'mm-hint', NET_HINTS[net]),
  );
  present(
    {
      tab: 'multiplayer',
      kicker: netLabel(net) + ' MULTIPLAYER',
      title: 'SERVER BROWSER',
      subtitle: 'Refreshes every ' + ROOM_POLL_MS / 1000 + ' seconds',
      content: [browser],
      side: [hint],
    },
    () => [
      { id: 'refresh', label: 'REFRESH', key: 'R', onSelect: () => void browser.refresh() },
      { id: 'create', label: 'CREATE MATCH', key: 'C', onSelect: renderCreate },
      { id: 'back', label: 'BACK', key: 'ESC', onSelect: renderHub },
    ],
  );
}

// ---------- join by code ----------
function renderJoinCode(): void {
  screen = 'menu';
  busy = false;
  const net = netMode();
  const codeIn = input('text', '', 4);
  codeIn.classList.add('mm-codeInput');
  codeIn.placeholder = 'CODE';
  codeIn.setAttribute('aria-label', 'Room code');
  codeIn.addEventListener('input', () => {
    codeIn.value = codeIn.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
  });
  const submit = (): void => {
    const code = codeIn.value.trim().toUpperCase();
    if (code.length !== 4) {
      setStatus('Enter the 4-character room code', 'error');
      return;
    }
    void connect(() => joinRoom(net, playerName(), code), 'Joining ' + code + '…');
  };
  const form = el('form', 'mm-form mm-joinForm');
  form.append(field('ROOM CODE', codeIn));
  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    submit();
  });
  form.append(
    el(
      'p',
      'mm-hint',
      net === 'lan'
        ? NET_HINTS.lan
        : 'Open the same game server URL as the host, then enter their room code.',
    ),
  );
  present(
    {
      tab: 'multiplayer',
      kicker: netLabel(net) + ' MULTIPLAYER',
      title: 'JOIN BY CODE',
      content: [form],
    },
    () => [
      { id: 'join', label: 'JOIN', key: 'ENTER', primary: true, onSelect: submit },
      { id: 'back', label: 'BACK', key: 'ESC', onSelect: renderHub },
    ],
  );
  codeIn.focus();
}

// ---------- lobby ----------
function enterLobby(s: Session): void {
  detachSession();
  session = s;
  startRoomVoice(s);
  if (s.mode !== netMode()) updatePrefs({ netMode: s.mode });
  unsubs = [
    s.on('lobby', (l) => onLobby(l)),
    s.on('readyNotice', showToast),
    s.on('start', () => onStart()),
    s.on('closed', (reason) => onClosed(reason)),
  ];
  screen = 'lobby';
  s.setLoadout({ ...getLoadout() });
  s.setSkin(getProfile().skin);
  renderLobby();
}

function detachSession(): void {
  for (const u of unsubs) u();
  unsubs = [];
}

function onLobby(l: LobbyState): void {
  if (screen === 'lobby') updateLobby();
  else if ((screen === 'playing' || screen === 'ended') && l.phase === 'lobby') backToLobby();
  else if (screen === 'playing' || screen === 'ended') {
    updateScoreBar(l.scores);
    if (scoreboardEl && !scoreboardEl.hidden) renderScoreboard();
    if (screen === 'ended') updateEndOwnerActions();
  }
}

function myPlayer(): PlayerInfo | undefined {
  const s = session;
  return s?.lobby.players.find((p) => p.id === s.myId);
}

function copyInvite(): void {
  const s = session;
  if (!s) return;
  const code = s.code;
  const clip = navigator.clipboard;
  if (!clip) {
    setStatus('ROOM CODE ' + code);
    return;
  }
  void clip.writeText(code).then(
    () => setStatus('INVITE CODE ' + code + ' COPIED'),
    () => setStatus('COPY FAILED · ROOM CODE ' + code, 'error'),
  );
}

function lobbyActions(): MenuAction[] {
  const s = session;
  if (!s) return [];
  const l = s.lobby;
  const me = myPlayer();
  const ready = me?.ready === true;
  const actions: MenuAction[] = [
    s.isHost
      ? {
          id: 'start',
          label: 'START MATCH',
          key: 'ENTER',
          primary: true,
          onSelect: () => session?.startMatch(),
        }
      : {
          id: 'ready',
          label: ready ? 'UNREADY' : 'READY UP',
          key: 'R',
          primary: true,
          disabled: !me,
          onSelect: () => session?.setReady(!(myPlayer()?.ready === true)),
        },
    {
      id: 'loadout',
      label: 'LOADOUT',
      key: 'L',
      onSelect: () => openLoadoutDialog(() => session?.setLoadout({ ...getLoadout() })),
    },
  ];
  const voice = getVoiceChat();
  if (voice)
    actions.push({
      id: 'voice',
      label: 'VOICE: ' + voice.mode.toUpperCase(),
      key: 'K',
      onSelect: () => {
        void Promise.resolve(voice.cycle()).then(refreshActions);
        refreshActions();
      },
    });
  if (modeOf(l.config) !== 'ffa') {
    const other: TeamId = me?.team === 0 ? 1 : 0;
    const full = l.players.filter((p) => p.team === other).length >= teamCapacity(l);
    actions.push({
      id: 'team',
      label: 'SWITCH TO ' + TEAM_NAMES[other],
      key: 'T',
      disabled: !me || full,
      onSelect: () => session?.setTeam(other),
    });
  }
  if (s.isHost && s.addBot && s.removeBot) {
    const teams: TeamId[] = modeOf(l.config) === 'ffa' ? [0] : [0, 1];
    for (const team of teams) {
      const label = modeOf(l.config) === 'ffa' ? 'BOT' : TEAM_NAMES[team] + ' BOT';
      actions.push({
        id: 'add-bot-' + team,
        label: 'ADD ' + label,
        disabled:
          l.players.length >= l.config.maxPlayers ||
          (modeOf(l.config) !== 'ffa' &&
            l.players.filter((p) => p.team === team).length >= teamCapacity(l)),
        onSelect: () => session?.addBot?.(team),
      });
      actions.push({
        id: 'remove-bot-' + team,
        label: 'REMOVE ' + label,
        disabled: !l.players.some((p) => p.bot && p.team === team),
        onSelect: () => session?.removeBot?.(team),
      });
    }
  }
  actions.push({ id: 'copy', label: 'COPY INVITE CODE', key: 'C', onSelect: copyInvite });
  actions.push({ id: 'leave', label: 'LEAVE', key: 'ESC', onSelect: leaveToMenu });
  return actions;
}

/** The 3D stage for the lobby: every joined player, grouped by team in team modes. */
function lobbyStage(s: Session): MenuStageMode {
  return {
    kind: 'lobby',
    members: lineupMembers(s.lobby, s.myId, s.code, s.ownerId),
    maxSlots: teamCapacity(s.lobby),
  };
}

let playerMenu: HTMLElement | null = null;
function closePlayerMenu(): void {
  playerMenu?.remove();
  playerMenu = null;
}

function openPlayerProfile(player: PlayerInfo): void {
  closePlayerMenu();
  const dialog = el('dialog', 'choiceDialog mm-profileDialog');
  dialog.setAttribute('aria-label', `Profile for ${player.name}`);
  const header = el('header', 'choiceDialogHeader');
  header.append(
    el('span', 'choiceDialogKicker', 'PLAYER PROFILE'),
    el('h2', 'choiceDialogTitle', player.name),
  );
  const content = el('div', 'choiceOptions');
  content.append(el('p', 'choiceDescription', player.bot ? 'BOT' : 'PLAYER'));
  const footer = el('footer', 'choiceDialogFooter');
  footer.append(button('BACK', 'choiceDialogClose', () => dialog.close()));
  dialog.append(header, content, footer);
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
}

document.addEventListener('pointerdown', (event) => {
  if (playerMenu && event.target instanceof Node && !playerMenu.contains(event.target))
    closePlayerMenu();
});
document.addEventListener(
  'keydown',
  (event) => {
    if (event.key === 'Escape' && playerMenu) {
      closePlayerMenu();
      event.stopImmediatePropagation();
      event.preventDefault();
    }
  },
  true,
);

document.addEventListener('lobby-player-select', (event: Event) => {
  const s = session;
  const detail: unknown = (event as CustomEvent<unknown>).detail;
  const id = typeof detail === 'string' ? detail : (detail as { id?: unknown } | null)?.id;
  if (!s || screen !== 'lobby' || typeof id !== 'string' || id === s.myId) return;
  const player = s.lobby.players.find((p) => p.id === id);
  if (!player) return;
  closePlayerMenu();
  const menu = el('div', 'mm-playerMenu');
  playerMenu = menu;
  menu.setAttribute('role', 'menu');
  menu.setAttribute('aria-label', player.name);
  menu.append(el('div', 'mm-playerMenuName', player.name));
  const voice = getVoiceChat();
  const mute = button(voice?.isMuted(id) ? 'UNMUTE' : 'MUTE', 'mm-playerMenuItem', () => {
    if (voice) voice.setMuted(id, !voice.isMuted(id));
    closePlayerMenu();
  });
  mute.disabled = !voice || player.bot === true;
  menu.append(
    mute,
    button('PROFILE', 'mm-playerMenuItem', () => {
      openPlayerProfile(player);
    }),
  );
  if (s.isHost)
    menu.append(
      button('KICK', 'mm-playerMenuItem danger', () => {
        s.kickPlayer?.(id);
        closePlayerMenu();
      }),
    );
  for (const item of menu.querySelectorAll('button')) item.setAttribute('role', 'menuitem');
  document.body.append(menu);
  const point =
    typeof detail === 'object' && detail !== null ? (detail as { x?: unknown; y?: unknown }) : {};
  const x = typeof point.x === 'number' ? point.x : window.innerWidth / 2;
  const y = typeof point.y === 'number' ? point.y : window.innerHeight / 2;
  const bounds = menu.getBoundingClientRect();
  menu.style.left = `${Math.max(8, Math.min(x, window.innerWidth - bounds.width - 8))}px`;
  menu.style.top = `${Math.max(8, Math.min(y, window.innerHeight - bounds.height - 8))}px`;
});

function renderLobby(): void {
  const s = session;
  if (!s) return;
  const l = s.lobby;
  const m = modeOf(l.config);
  lobbyStatus = createLobbyStatus();
  lobbySide = el('div', 'mm-lobbySide');
  lobbyCard = el('div', 'mm-lobbyCard');
  lobbySettings = el('div', 'mm-lobbySettings');
  present(
    {
      tab: null,
      layout: 'lobby',
      stage: lobbyStage(s),
      kicker:
        netLabel(s.mode) +
        ' · ' +
        GAME_MODE_NAMES[m] +
        ' · ' +
        (MAPS[l.config.map]?.name ?? l.config.map),
      title: l.config.name,
      subtitle: goalText(m, l.config.maxScore),
      content: [lobbyStatus],
      side: [lobbySide],
      bottomLeft: [lobbySettings, lobbyCard],
    },
    lobbyActions,
  );
  updateLobby();
}

function updateLobby(): void {
  const s = session;
  if (!s || screen !== 'lobby' || !lobbyStatus || !lobbySide || !lobbyCard) return;
  const l = s.lobby;
  const settings = lobbySettings;
  if (settings) {
    const config = l.config;
    const modePicker = buildDialogPicker({
      label: 'GAME MODE',
      options: GAME_MODES.map((key) => ({
        key,
        name: GAME_MODE_NAMES[key],
        description: GAME_MODE_DESCRIPTIONS[key],
      })),
      getSelected: () => config.mode,
      onSelect: (mode) => s.configureLobby?.(mode, config.map),
      disabled: !s.isHost,
    });
    const mapPicker = buildDialogPicker({
      label: 'MAP',
      options: MAP_KEYS.map((key) => ({ key, name: MAPS[key].name, description: MAPS[key].desc })),
      getSelected: () => config.map,
      onSelect: (map) => s.configureLobby?.(config.mode, map),
      disabled: !s.isHost,
    });
    settings.replaceChildren(modePicker, mapPicker);
  }
  mountMenuStage().setMode(lobbyStage(s));
  lobbyStatus.update(l, Date.now(), s.ownerId);
  lobbySide.replaceChildren(
    buildRoster(l, s.myId, s.code, s.ownerId),
    buildVoicePanel(updateLobby),
  );
  lobbyCard.replaceChildren(
    buildMatchCard({ lobby: l, code: s.code, net: s.mode, onCopy: copyInvite }),
  );
  refreshActions();
}

/** The host sent everyone back to the ready-up lobby after the match ended. */
function backToLobby(): void {
  const s = session;
  if (!s) return;
  stopMultiplayerMatch();
  removeOverlays();
  if (document.pointerLockElement || isTouchDevice()) exitGameControl();
  screen = 'lobby';
  s.setLoadout({ ...getLoadout() });
  s.setSkin(getProfile().skin);
  renderLobby();
}

function clearLobbyWidgets(): void {
  closePlayerMenu();
  lobbyCard = null;
  lobbySettings = null;
  lobbyStatus = null;
  lobbySide = null;
}

function leaveToMenu(): void {
  teardown();
  renderHub();
}

function teardown(): void {
  const was = screen;
  screen = 'menu';
  detachSession();
  stopRoomVoice();
  removeOverlays();
  clearLobbyWidgets();
  const s = session;
  session = null;
  if (was === 'playing' || was === 'ended') leaveMultiplayer();
  s?.leave();
  if (document.pointerLockElement || isTouchDevice()) exitGameControl();
}

function onClosed(reason: string): void {
  if (!session) return;
  teardown();
  renderHub();
  setStatus(reason || 'Connection closed', 'error');
}

// ---------- match ----------
function onStart(): void {
  const s = session;
  if (!s || screen === 'playing') return;
  screen = 'playing';
  clearLobbyWidgets();
  msgEl.classList.add('hidden');
  buildOverlays();
  updateScoreBar(s.lobby.scores);
  startMultiplayerMatch(s);
  game.gameOver = false;
  try {
    void Promise.resolve(requestGameControl()).catch(() => showMenu());
  } catch {
    showMenu();
  }
}

document.addEventListener('pointerlockerror', () => {
  if (screen === 'playing') showMenu();
});

function renderPause(): void {
  const s = session;
  const content: HTMLElement[] = [];
  if (s) content.push(standings(s.lobby, s.myId));
  content.push(buildVoicePanel(renderPause));
  present(
    {
      tab: null,
      kicker: s ? s.lobby.config.name : 'MULTIPLAYER',
      title: 'PAUSED',
      subtitle: 'Match still running',
      content,
      stage: { kind: 'off' },
    },
    () => [
      {
        id: 'resume',
        label: 'RESUME',
        key: 'ESC',
        primary: true,
        onSelect: () => void requestGameControl(),
      },
      { id: 'settings', label: 'SETTINGS', key: 'O', onSelect: () => openSettingsDialog() },
      { id: 'quit', label: 'BACK TO LOBBY', key: 'Q', onSelect: () => session?.returnToLobby?.() },
    ],
  );
}

function buildVoicePanel(refresh: () => void): HTMLElement {
  const voice = getVoiceChat();
  const panel = el('section', 'mm-card mm-voice');
  if (voice) {
    const header = el('div', 'mm-voiceHeader');
    header.append(el('h3', 'mm-cardTitle', 'VOICE CHAT'));
    header.append(el('span', 'mm-voiceShortcut', 'K · CYCLE'));
    panel.append(header);
    const modeRow = el('div', 'mm-voiceMode');
    const modeInfo = el('div', 'mm-voiceModeInfo');
    modeInfo.append(el('span', 'mm-label', 'CHANNEL'));
    modeInfo.append(
      el(
        'span',
        'mm-voiceModeValue',
        voice.mode === 'team' ? 'TEAM ONLY' : voice.mode.toUpperCase(),
      ),
    );
    const mode = button('CHANGE', 'mm-btn mm-voiceButton', () => {
      void Promise.resolve(voice.cycle()).then(refresh);
      refresh();
    });
    mode.setAttribute('aria-label', `Change voice channel, currently ${voice.mode}`);
    modeRow.append(modeInfo, mode);
    panel.append(modeRow);
    const players = voice.players();
    const playersHeader = el('div', 'mm-voicePlayersHeader');
    playersHeader.append(el('span', 'mm-label', `PLAYERS · ${players.length}`));
    panel.append(playersHeader);
    if (!players.length) panel.append(el('p', 'mm-voiceEmpty', 'No other players in voice chat'));
    else {
      const all = button('MUTE ALL', 'mm-btn mm-voiceButton', () => {
        voice.setAllMuted(!players.every((p) => voice.isMuted(p.id)));
        refresh();
      });
      if (players.every((p) => voice.isMuted(p.id))) all.textContent = 'UNMUTE ALL';
      playersHeader.append(all);
      for (const player of players) {
        const row = el('div', 'mm-voicePlayer');
        row.append(el('span', 'mm-voicePlayerName', player.name));
        const muted = voice.isMuted(player.id);
        const toggle = button(muted ? 'UNMUTE' : 'MUTE', 'mm-btn mm-voiceButton', () => {
          voice.setMuted(player.id, !voice.isMuted(player.id));
          refresh();
        });
        toggle.setAttribute('aria-label', `${muted ? 'Unmute' : 'Mute'} ${player.name}`);
        row.append(toggle);
        panel.append(row);
      }
    }
  }
  return panel;
}

function leaveMatchToMenu(): void {
  teardown();
  renderHub();
}

// ---------- in-match overlays ----------
let feedEl: HTMLElement | null = null;
document.addEventListener('voice-activity', (event: Event) => {
  const ids: unknown = (event as CustomEvent<unknown>).detail;
  if (Array.isArray(ids) && ids.every((id: unknown) => typeof id === 'string'))
    updateVoiceIndicators(ids, session?.lobby.players ?? []);
});
let scoreboardEl: HTMLElement | null = null;
let endEl: HTMLElement | null = null;
let connectionTimer: ReturnType<typeof setInterval> | null = null;
let connectionEl: ConnectionQualityElement | null = null;

function buildOverlays(): void {
  removeOverlays();
  const host = document.getElementById('hud') ?? document.body;
  const speakers = el('div', 'mp-speaking');
  speakers.setAttribute('aria-label', 'Players speaking');
  host.append(speakers);
  updateVoiceIndicators(speakingIds(), session?.lobby.players ?? []);
  // top-centre match HUD (scores / leader / bomb round clock), see ui/round-hud.ts
  const hud = mountRoundHud(host);
  const s = session;
  if (s) {
    connectionEl = document.createElement('connection-quality') as ConnectionQualityElement;
    connectionEl.setAttribute('aria-label', 'Connection quality');
    host.append(connectionEl);
    const updateConnection = (): void => {
      if (!connectionEl) return;
      connectionEl.setMetrics(s.latencyMs ?? null);
    };
    updateConnection();
    connectionTimer = setInterval(updateConnection, 1000);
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
  document.querySelector('.mp-speaking')?.remove();
  if (connectionTimer !== null) clearInterval(connectionTimer);
  connectionTimer = null;
  connectionEl?.remove();
  connectionEl = null;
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
  if (screen === 'ended' && !e.repeat && e.code === 'KeyK') {
    const change = getVoiceChat()?.cycle();
    const voiceButton = endEl?.querySelector<HTMLButtonElement>('.mm-aarVoice');
    if (voiceButton)
      voiceButton.textContent = `VOICE: ${getVoiceChat()?.mode.toUpperCase() ?? 'MUTE'} (K)`;
    void Promise.resolve(change).then(() => {
      if (voiceButton)
        voiceButton.textContent = `VOICE: ${getVoiceChat()?.mode.toUpperCase() ?? 'MUTE'} (K)`;
    });
    return;
  }
  if (e.key !== 'Tab') return;
  if (screen === 'playing') {
    e.preventDefault();
    setScoreboard(true);
  }
});
document.addEventListener('keyup', (e: KeyboardEvent) => {
  if (e.key === 'Tab') setScoreboard(false);
  // after-action report keys (keyup, so the same press cannot also open a menu):
  // Esc leaves, Enter (host) brings everyone back to the lobby.
  else if (screen === 'ended' && endEl) {
    if (e.key === 'Escape') leaveMatchToMenu();
    else if (e.key === 'Enter' && session?.isHost) session.returnToLobby?.();
  }
});
window.addEventListener('blur', () => setScoreboard(false));

function updateEndOwnerActions(): void {
  const s = session;
  const actions = endEl?.querySelector<HTMLElement>('.mm-aarActions');
  const leave = actions?.querySelector<HTMLButtonElement>('.mm-aarLeave');
  if (!s || !actions || !leave) return;
  actions.querySelector('.mm-aarLobby')?.remove();
  actions.querySelector('.mm-aarWait')?.remove();
  const canReturn = s.isHost && !!s.returnToLobby;
  if (canReturn) {
    const again = button('BACK TO LOBBY', 'mpBtn primary mm-aarLobby', () =>
      session?.returnToLobby?.(),
    );
    again.title = 'Bring everyone back to the lobby for another match (Enter)';
    actions.insertBefore(again, leave);
  } else if (!s.isHost) {
    actions.insertBefore(
      el('span', 'mm-aarWait', 'Waiting for the host… or leave the match'),
      leave,
    );
  }
  leave.classList.toggle('primary', !canReturn);
}

window.addEventListener('mp:end', (e: Event) => {
  const s = session;
  if (!s || screen === 'ended') return;
  const d = (e as CustomEvent<EndMsg>).detail;
  screen = 'ended';
  setScoreboard(false);
  if (document.pointerLockElement || isTouchDevice()) exitGameControl();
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
  // After-action report: header, result banner, personal stats strip, full standings.
  box.classList.add('mm-aar');
  const head = el('div', 'mm-aarHead');
  head.append(
    el('span', 'mm-aarKicker', 'AFTER ACTION REPORT'),
    el(
      'span',
      'mm-aarMatch',
      GAME_MODE_NAMES[gameMode] + ' · ' + (MAPS[l.config.map]?.name ?? l.config.map),
    ),
  );
  const stats = el('div', 'mm-aarStats');
  if (me) {
    const kd = me.deaths > 0 ? (me.kills / me.deaths).toFixed(2) : me.kills.toFixed(2);
    for (const [k, v] of [
      ['PLACE', ordinal(placeOf(l.players, me.id))],
      ['KILLS', String(me.kills)],
      ['DEATHS', String(me.deaths)],
      ['K/D', kd],
    ] as const) {
      const cell = el('div', 'mm-aarStat');
      cell.append(el('span', 'mm-aarValue', v), el('span', 'mm-aarLabel', k));
      stats.append(cell);
    }
  }
  const wrap = standings(l, s.myId);
  const leave = button('LEAVE', 'mpBtn mm-aarLeave', leaveMatchToMenu);
  leave.title = 'Leave the match (Esc)';
  const actions = el('div', 'mm-aarActions');
  const voice = getVoiceChat();
  if (voice) {
    const voiceButton = button(
      `VOICE: ${voice.mode.toUpperCase()} (K)`,
      'mpBtn mm-aarVoice',
      () => {
        void Promise.resolve(voice.cycle()).then(() => {
          voiceButton.textContent = `VOICE: ${voice.mode.toUpperCase()} (K)`;
        });
        voiceButton.textContent = `VOICE: ${voice.mode.toUpperCase()} (K)`;
      },
    );
    actions.append(voiceButton);
  }
  actions.append(leave);
  box.append(head, banner, result, final, stats, wrap, actions);
  endEl?.remove();
  endEl = box;
  document.body.append(box);
  updateEndOwnerActions();
});
