// @vitest-environment jsdom
/* eslint-disable @typescript-eslint/unbound-method -- sessions are mock objects; asserting on their methods is intended */
import { afterEach, expect, it, vi } from 'vitest';
import { createRoom, joinRoom, listRooms } from '../net/session.ts';
import { findMatch, type MatchSearch, type MatchmakingStatus } from '../net/matchmaking.ts';
import { Emitter } from '../net/emitter.ts';
import type { LobbyState, RoomConfig, Session, SessionEvents } from '../net/protocol.ts';
import type { MenuAction, MenuScreen, MenuTab } from './menu/types.ts';
import type { LineupMember } from './lobby/lineup.ts';
import type { MenuStageMode } from './lobby/menu-stage.ts';
import type { RoundHudElement } from './round-hud.ts';
import { startMultiplayerMatch, stopMultiplayerMatch } from '../systems/mp-game.ts';
import { openLoadoutDialog } from './menu/loadout-panel.ts';
import { openSettingsDialog } from './menu/settings-panel.ts';
import type { VoiceChat } from '../net/voice.ts';

const hud = vi.hoisted(() => ({ showMenu: vi.fn() }));
const voiceState = vi.hoisted(() => ({ current: null as VoiceChat | null }));
const hooks = vi.hoisted(() => ({
  override: null as null | (() => boolean),
  extra: null as null | (() => MenuAction[]),
  tabs: new Map<string, () => void>(),
}));
// Minimal stand-in for the menu shell: renders title / content / side / action bar into #msg.
const shellState = vi.hoisted(() => ({
  screen: null as null | MenuScreen,
  actions: [] as MenuAction[],
  status: { text: '', kind: 'info' as 'info' | 'error' },
}));
const lineupState = vi.hoisted(() => ({
  members: [] as readonly LineupMember[],
  maxSlots: 0,
}));
const store = vi.hoisted(() => ({
  profile: { name: '  Ace  ', emblem: 'skull' },
  prefs: { netMode: 'internet', gameMode: 'tdm', camera: 'free', map: 'foundry' } as {
    netMode: 'internet' | 'lan';
    gameMode: 'tdm' | 'ffa' | 'bomb';
    camera: 'free' | 'tpp' | 'fpp';
    map: string;
  },
  loadout: { kit: 'assault', primary: 'ar', secondary: 'pistol' },
}));

vi.mock('./hud.ts', () => ({
  msgEl: document.getElementById('msg'),
  showMenu: hud.showMenu,
  registerMenuHooks: (override: () => boolean, extra: () => MenuAction[]) => {
    hooks.override = override;
    hooks.extra = extra;
  },
}));
vi.mock('./menu/shell.ts', () => {
  const renderBar = (msg: HTMLElement): void => {
    const bar = msg.querySelector('.bar')!;
    bar.replaceChildren(
      ...shellState.actions.map((a) => {
        const b = document.createElement('button');
        b.dataset['action'] = a.id;
        b.textContent = a.label;
        b.disabled = a.disabled === true;
        b.addEventListener('click', () => a.onSelect());
        return b;
      }),
    );
  };
  return {
    registerTabHandler: (tab: MenuTab, fn: () => void) => hooks.tabs.set(tab, fn),
    showMenuScreen: (screen: MenuScreen) => {
      const msg = document.getElementById('msg')!;
      shellState.screen = screen;
      shellState.actions = screen.actions;
      shellState.status = { text: '', kind: 'info' };
      const title = document.createElement('h1');
      title.textContent = screen.title;
      const sub = document.createElement('h2');
      sub.textContent = [screen.kicker, screen.subtitle].filter(Boolean).join(' | ');
      const content = document.createElement('div');
      content.className = 'content';
      content.append(...screen.content);
      const side = document.createElement('div');
      side.className = 'side';
      side.append(...(screen.side ?? []));
      const bar = document.createElement('div');
      bar.className = 'bar';
      const corner = document.createElement('div');
      corner.className = 'corner';
      corner.append(...(screen.bottomLeft ?? []));
      msg.replaceChildren(title, sub, content, side, corner, bar);
      msg.classList.remove('hidden');
      renderBar(msg);
      return Object.assign(document.createElement('div'), {
        setActions: (a: MenuAction[]) => {
          shellState.actions = a;
          renderBar(msg);
        },
        setStatus: (text: string, kind: 'info' | 'error' = 'info') => {
          shellState.status = { text, kind };
        },
      });
    },
  };
});
vi.mock('./menu/loadout-panel.ts', () => ({
  openLoadoutDialog: vi.fn((onClose?: () => void) => onClose?.()),
  buildLoadoutSummary: () => {
    const e = document.createElement('div');
    e.className = 'loadoutSummary';
    e.textContent = 'ASSAULT · AR';
    return e;
  },
}));
vi.mock('./menu/settings-panel.ts', () => ({ openSettingsDialog: vi.fn() }));
vi.mock('./lobby/menu-stage.ts', () => ({
  mountMenuStage: () => ({
    setMode: (mode: MenuStageMode) => {
      if (mode.kind !== 'lobby') return;
      lineupState.members = mode.members;
      lineupState.maxSlots = mode.maxSlots;
    },
  }),
}));
vi.mock('../storage/store.ts', () => ({
  getProfile: () => store.profile,
  getPrefs: () => store.prefs,
  updatePrefs: (p: Partial<typeof store.prefs>) => Object.assign(store.prefs, p),
  getLoadout: () => store.loadout,
  onStoreChange: () => () => {},
}));
vi.mock('./map-picker.ts', () => ({ buildMapPicker: () => document.createElement('span') }));
vi.mock('../maps/selection.ts', () => ({ getSelectedMapKey: () => store.prefs.map }));
vi.mock('../state.ts', () => ({ game: { mode: 'solo', started: false } }));
vi.mock('../audio/audio.ts', () => ({
  playTone: vi.fn(),
  playNoise: vi.fn(),
  playGunshot: vi.fn(),
}));
vi.mock('../audio/sounds.ts', () => ({ sounds: new Proxy({}, { get: () => vi.fn() }) }));
vi.mock('../net/session.ts', () => ({
  createRoom: vi.fn(),
  joinRoom: vi.fn(),
  listRooms: vi.fn(async () => []),
}));
vi.mock('../net/matchmaking.ts', () => ({ findMatch: vi.fn() }));
vi.mock('../systems/mp-game.ts', () => ({
  getVoiceChat: () => voiceState.current,
  startRoomVoice: vi.fn(),
  stopRoomVoice: vi.fn(),
  startMultiplayerMatch: vi.fn(),
  stopMultiplayerMatch: vi.fn(),
  leaveMultiplayer: vi.fn(),
}));

document.body.innerHTML = '<div id="msg"></div><div id="hud"></div>';
const { openMultiplayerMode, mainMenuActions } = await import('./multiplayer.ts');
const menu = document.getElementById('msg')!;

function act(id: string): MenuAction | undefined {
  return shellState.actions.find((a) => a.id === id);
}
function press(id: string): void {
  const a = act(id);
  if (!a) throw new Error('no action ' + id + ' in ' + shellState.actions.map((x) => x.id).join());
  if (!a.disabled) a.onSelect();
}
function title(): string {
  return shellState.screen?.title ?? '';
}
function clickButton(root: ParentNode, label: string): void {
  Array.from(root.querySelectorAll<HTMLButtonElement>('button'))
    .find((b) => b.textContent?.trim() === label)
    ?.click();
}
function submit(form: HTMLFormElement | null): void {
  form?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
}

function makeSession(overrides: Partial<Session> & { lobby?: LobbyState } = {}): {
  session: Session;
  events: Emitter<SessionEvents>;
} {
  const events = new Emitter<SessionEvents>();
  const session: Session = {
    mode: 'internet',
    isHost: true,
    code: 'WXYZ',
    myId: 'tfps-WXYZ',
    lobby: {
      config: {
        name: 'Host Room',
        mode: 'tdm',
        maxScore: 6,
        maxPlayers: 4,
        map: 'foundry',
        camera: 'free',
      },
      players: [
        { id: 'tfps-WXYZ', name: 'Host', team: 0, kills: 0, deaths: 0, alive: true },
        { id: 'blue-1', name: 'Blue', team: 1, kills: 0, deaths: 0, alive: true },
      ],
      scores: [0, 0],
      phase: 'lobby',
    },
    on: events.on.bind(events),
    setTeam: vi.fn(),
    setReady: vi.fn(),
    setLoadout: vi.fn(),
    setSkin: vi.fn(),
    startMatch: vi.fn(() => {
      session.lobby.phase = 'playing';
      events.emit('start');
    }),
    sendPose: vi.fn(),
    sendWeaponAction: vi.fn(),
    sendShot: vi.fn(),
    sendHit: vi.fn(),
    sendGrenade: vi.fn(),
    sendGrenadeHit: vi.fn(),
    sendPing: vi.fn(),
    sendActionStart: vi.fn(),
    sendActionCancel: vi.fn(),
    sendPlate: vi.fn(),
    leave: vi.fn(),
    ...overrides,
  };
  return { session, events };
}

async function enterLobby(session: Session): Promise<void> {
  openMultiplayerMode('internet');
  press('create');
  vi.mocked(createRoom).mockResolvedValueOnce(session);
  press('create');
  await vi.waitFor(() => expect(title()).toBe(session.lobby.config.name));
}

it('places the mode and map pickers above the match details on the left', async () => {
  const { session, events } = makeSession();
  await enterLobby(session);
  const corner = menu.querySelector('.corner')!;
  expect(corner.children[0]?.className).toBe('mm-lobbySettings');
  expect(corner.children[1]?.className).toBe('mm-lobbyCard');
  expect(corner.querySelectorAll('.mm-lobbySettings choice-picker')).toHaveLength(2);
  expect(corner.querySelector('.mm-mapPreview')).toBeNull();
  expect(shellState.screen?.ctaInfo).toBeUndefined();
  events.emit('lobby', session.lobby);
  expect(corner.querySelectorAll('.mm-lobbySettings choice-picker')).toHaveLength(2);
});

it('opens an anchored player menu and dismisses it on outside click', async () => {
  const kickPlayer = vi.fn();
  const { session } = makeSession({ kickPlayer });
  await enterLobby(session);
  document.dispatchEvent(
    new CustomEvent('lobby-player-select', { detail: { id: 'blue-1', x: 120, y: 80 } }),
  );
  const popup = document.querySelector<HTMLElement>('.mm-playerMenu')!;
  expect(popup.getAttribute('role')).toBe('menu');
  expect(popup.style.left).toBe('120px');
  expect(popup.textContent).toContain('KICK');
  document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
  expect(document.querySelector('.mm-playerMenu')).toBeNull();
  document.dispatchEvent(
    new CustomEvent('lobby-player-select', { detail: { id: 'blue-1', x: 120, y: 80 } }),
  );
  clickButton(document.querySelector<HTMLElement>('.mm-playerMenu')!, 'KICK');
  expect(kickPlayer).toHaveBeenCalledWith('blue-1');
  expect(document.querySelector('.mm-playerMenu')).toBeNull();
});

it('opens a profile dialog from the player menu', async () => {
  const showModal = vi.fn();
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
    configurable: true,
    value: showModal,
  });
  const { session } = makeSession();
  await enterLobby(session);
  document.dispatchEvent(
    new CustomEvent('lobby-player-select', { detail: { id: 'blue-1', x: 120, y: 80 } }),
  );
  clickButton(document.querySelector<HTMLElement>('.mm-playerMenu')!, 'PROFILE');
  expect(document.querySelector('.mm-playerMenu')).toBeNull();
  const dialog = document.querySelector<HTMLDialogElement>('.mm-profileDialog')!;
  expect(dialog.textContent).toContain('Blue');
  expect(showModal).toHaveBeenCalled();
  dialog.remove();
  Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal');
});

function stubPointerLock(value: () => unknown = vi.fn(async () => undefined)): void {
  Object.defineProperty(document.body, 'requestPointerLock', { configurable: true, value });
}

afterEach(() => {
  vi.useRealTimers();
  // leave whatever lobby / match a test ended in
  const end = document.querySelector<HTMLElement>('.mpEnd');
  if (end) clickButton(end, 'LEAVE');
  for (const id of ['leave', 'quit', 'cancel']) if (act(id)) press(id);
  store.prefs.netMode = 'internet';
  store.prefs.gameMode = 'tdm';
  voiceState.current = null;
});

it('renders voice channel and player mute controls in the lobby', async () => {
  const { session } = makeSession();
  const muted = new Set<string>();
  const voice = {
    mode: 'mute',
    players: () => session.lobby.players.slice(1),
    isMuted: (id: string) => muted.has(id),
    setMuted: (id: string, value: boolean) => (value ? muted.add(id) : muted.delete(id)),
    setAllMuted: (value: boolean) => (value ? muted.add('blue-1') : muted.delete('blue-1')),
    cycle: () => {
      voice.mode = 'team';
    },
  };
  voiceState.current = voice as unknown as VoiceChat;
  await enterLobby(session);
  expect(menu.querySelector('.mm-voiceModeValue')?.textContent).toBe('MUTE');
  clickButton(menu, 'CHANGE');
  expect(menu.querySelector('.mm-voiceModeValue')?.textContent).toBe('TEAM ONLY');
  expect(menu.querySelector('.mm-voicePlayerName')?.textContent).toBe('Blue');
  clickButton(menu, 'MUTE');
  expect(menu.querySelector('[aria-label="Unmute Blue"]')).not.toBeNull();
  clickButton(menu, 'UNMUTE ALL');
  expect(menu.querySelector('[aria-label="Mute Blue"]')).not.toBeNull();
});

it('adds multiplayer entries to the main menu and opens the hub', () => {
  expect(hooks.override?.()).toBe(false);
  const entries = hooks.extra?.() ?? [];
  expect(entries.map((a) => a.id)).toEqual(['mp-internet', 'mp-lan']);
  expect(mainMenuActions()[0]?.label).toBe('ONLINE MULTIPLAYER');
  entries[1]?.onSelect();
  expect(store.prefs.netMode).toBe('lan');
  expect(title()).toBe('MULTIPLAYER');
  expect(shellState.screen?.tab).toBe('multiplayer');
  expect(shellState.screen?.dockPrimary).toBe(true);
  expect(shellState.screen?.kicker).toBe('LAN MULTIPLAYER');
  expect(menu.querySelector('.mm-whoName')?.textContent).toBe('Ace');
  expect(menu.querySelector('.loadoutSummary')).not.toBeNull();
  expect(shellState.actions.map((a) => [a.id, a.key])).toEqual([
    ['quick', 'ENTER'],
    ['create', 'C'],
    ['browser', 'B'],
    ['join', 'J'],
    ['loadout', 'L'],
    ['net', 'TAB'],
    ['back', 'ESC'],
  ]);
  expect(act('quick')?.primary).toBe(true);

  // the multiplayer tab reopens the hub with the stored net mode
  hooks.tabs.get('multiplayer')?.();
  expect(shellState.screen?.kicker).toBe('LAN MULTIPLAYER');

  // navigating away (another tab -> showMenu) leaves the hub
  expect(hooks.override?.()).toBe(false);
  expect(hooks.override?.()).toBe(false);
});

it('switches between ONLINE and LAN with the toggle and TAB and goes back', () => {
  openMultiplayerMode('internet');
  expect(act('net')?.label).toBe('SWITCH TO LAN');
  press('net');
  expect(store.prefs.netMode).toBe('lan');
  expect(act('net')?.label).toBe('SWITCH TO ONLINE');
  const seg = menu.querySelectorAll<HTMLButtonElement>('.mm-segBtn');
  expect(seg[1]?.getAttribute('aria-pressed')).toBe('true');
  seg[1]?.click(); // already LAN: no re-render
  menu.querySelectorAll<HTMLButtonElement>('.mm-segBtn')[0]?.click();
  expect(store.prefs.netMode).toBe('internet');
  expect(shellState.screen?.kicker).toBe('ONLINE MULTIPLAYER');

  // loadout dialog from the hub re-renders the summary after closing
  press('loadout');
  expect(openLoadoutDialog).toHaveBeenCalled();
  expect(title()).toBe('MULTIPLAYER');

  hud.showMenu.mockClear();
  press('back');
  expect(hud.showMenu).toHaveBeenCalled();
  expect(hooks.override?.()).toBe(false);
});

it('keeps typing in menu inputs away from the game and action-bar hotkeys', () => {
  openMultiplayerMode('internet');
  press('join');
  const input = menu.querySelector<HTMLInputElement>('.mm-codeInput')!;
  const onDoc = vi.fn();
  document.addEventListener('keydown', onDoc);
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'r', bubbles: true }));
  expect(onDoc).not.toHaveBeenCalled();
  menu.dispatchEvent(new KeyboardEvent('keydown', { key: 'r', bubbles: true }));
  expect(onDoc).toHaveBeenCalledTimes(1);
  document.removeEventListener('keydown', onDoc);
  press('back');
});

it('validates room codes and reports join failures without leaving the screen', async () => {
  openMultiplayerMode('internet');
  press('join');
  expect(title()).toBe('JOIN BY CODE');
  expect(menu.textContent).toContain('Open the same game server URL as the host');
  press('join');
  expect(shellState.status).toEqual({ text: 'Enter the 4-character room code', kind: 'error' });
  expect(joinRoom).not.toHaveBeenCalled();
  const code = menu.querySelector<HTMLInputElement>('.mm-codeInput')!;
  code.value = 'ab-c';
  code.dispatchEvent(new Event('input'));
  expect(code.value).toBe('ABC');
  code.value = 'abcd';
  vi.mocked(joinRoom).mockRejectedValueOnce(new Error('Room closed'));
  submit(menu.querySelector('form'));
  expect(act('join')?.disabled).toBe(true);
  expect(code.disabled).toBe(true);
  await vi.waitFor(() => expect(shellState.status.text).toBe('Room closed'));
  expect(shellState.status.kind).toBe('error');
  expect(act('join')?.disabled).toBeFalsy();
  expect(joinRoom).toHaveBeenCalledWith('internet', 'Ace', 'ABCD');
  press('back');

  store.prefs.netMode = 'lan';
  openMultiplayerMode();
  press('join');
  expect(menu.textContent).toContain("LAN mode needs everyone to open the host machine's URL");
  press('back');
});

it('creates a match with only room name, network and visibility controls', async () => {
  openMultiplayerMode('internet');
  press('create');
  expect(title()).toBe('CREATE MATCH');
  const inputs = menu.querySelectorAll<HTMLInputElement>('form input');
  expect(inputs).toHaveLength(1);
  const nameIn = inputs[0]!;
  expect(nameIn.value).toBe("Ace's room");
  expect(menu.querySelector('choice-picker')).toBeNull();
  expect(menu.textContent).toContain('NETWORK');
  clickButton(menu, 'LAN');
  nameIn.value = '   ';
  // PRIVATE is the default; pick PUBLIC
  clickButton(menu, 'PUBLIC');
  vi.mocked(createRoom).mockRejectedValueOnce(new Error('Unavailable'));
  submit(menu.querySelector('form'));
  await vi.waitFor(() => expect(shellState.status.text).toBe('Unavailable'));
  expect(createRoom).toHaveBeenLastCalledWith(
    'lan',
    'Ace',
    expect.objectContaining<Partial<RoomConfig>>({
      name: "Ace's room",
      mode: 'tdm',
      maxScore: 30,
      maxPlayers: 8,
      map: 'foundry',
      camera: 'free',
      visibility: 'public',
    }),
  );

  clickButton(menu, 'ONLINE');
  vi.mocked(createRoom).mockRejectedValueOnce(new Error('x'));
  press('create');
  await vi.waitFor(() => expect(shellState.status.text).toBe('x'));
  expect(createRoom).toHaveBeenLastCalledWith(
    'internet',
    'Ace',
    expect.objectContaining({ mode: 'tdm', visibility: 'public' }),
  );
  press('back');
  expect(title()).toBe('MULTIPLAYER');
});

it('leaves a session that resolves after the player left the screen', async () => {
  const { session } = makeSession();
  let resolve!: (s: Session) => void;
  vi.mocked(createRoom).mockReturnValueOnce(new Promise((r) => (resolve = r)));
  openMultiplayerMode('internet');
  press('create');
  press('create');
  press('create'); // ignored while busy
  expect(createRoom).toHaveBeenCalledTimes(1);
  hud.showMenu.mockClear();
  // navigating away through the nav (shell calls showMenu)
  expect(hooks.override?.()).toBe(false);
  menu.replaceChildren();
  resolve(session);
  await vi.waitFor(() => expect(session.leave).toHaveBeenCalled());
  expect(title()).toBe('CREATE MATCH');
});

it('lists servers, joins one and stops polling when leaving the browser', async () => {
  vi.mocked(listRooms).mockResolvedValue([
    {
      code: 'OPEN',
      name: 'Available',
      players: 1,
      maxPlayers: 4,
      maxScore: 5,
      mode: 'tdm',
      map: 'foundry',
      camera: 'free',
      phase: 'lobby',
    },
    {
      code: 'FULL',
      name: 'Occupied',
      players: 4,
      maxPlayers: 4,
      maxScore: 5,
      mode: 'ffa',
      map: 'foundry',
      camera: 'tpp',
      phase: 'playing',
    },
  ]);
  openMultiplayerMode('lan');
  press('browser');
  expect(title()).toBe('SERVER BROWSER');
  await vi.waitFor(() => expect(menu.querySelectorAll('.mm-room')).toHaveLength(2));
  expect(listRooms).toHaveBeenCalledWith('lan');
  expect(menu.querySelectorAll<HTMLButtonElement>('.mm-room button')[1]?.disabled).toBe(true);
  expect(menu.textContent).toContain('FREE FOR ALL'.slice(0, 4));
  press('refresh');

  const { session } = makeSession({ mode: 'lan', isHost: false, myId: 'me' });
  session.lobby.players.push({ id: 'me', name: 'Ace', team: 0, kills: 0, deaths: 0, alive: true });
  vi.mocked(joinRoom).mockResolvedValueOnce(session);
  menu.querySelector<HTMLButtonElement>('.mm-room button')?.click();
  await vi.waitFor(() => expect(title()).toBe('Host Room'));
  expect(joinRoom).toHaveBeenCalledWith('lan', 'Ace', 'OPEN');
  const polls = vi.mocked(listRooms).mock.calls.length;
  await new Promise((r) => setTimeout(r, 2200));
  expect(vi.mocked(listRooms).mock.calls.length).toBe(polls);
  press('leave');
  expect(session.leave).toHaveBeenCalled();
  expect(title()).toBe('MULTIPLAYER');

  press('browser');
  press('create');
  expect(title()).toBe('CREATE MATCH');
  vi.mocked(listRooms).mockReset();
  vi.mocked(listRooms).mockResolvedValue([]);
});

it('runs quick match: searching screen, status lines, timer and cancel', () => {
  vi.useFakeTimers();
  const cancel = vi.fn();
  let onStatus!: (s: MatchmakingStatus) => void;
  let reject!: (e: unknown) => void;
  vi.mocked(findMatch).mockImplementationOnce((_net, _name, _prefs, _fb, cb) => {
    onStatus = cb;
    return { cancel, done: new Promise<Session>((_r, rj) => (reject = rj)) } satisfies MatchSearch;
  });
  store.prefs.gameMode = 'ffa';
  openMultiplayerMode('internet');
  clickButton(menu, 'SELECTED MODE');
  press('quick');
  expect(findMatch).toHaveBeenCalledWith(
    'internet',
    'Ace',
    { mode: 'ffa' },
    expect.objectContaining({
      mode: 'ffa',
      maxScore: 20,
      visibility: 'public',
      name: "Ace's match",
    }),
    expect.any(Function),
  );
  expect(title()).toBe('SEARCHING FOR MATCH');
  expect(shellState.screen?.tab).toBeNull();
  expect(shellState.actions.map((a) => [a.id, a.key])).toEqual([['cancel', 'ESC']]);
  expect(hooks.override?.()).toBe(true); // stays on screen
  vi.advanceTimersByTime(7000);
  expect(menu.querySelector('.mm-searchClock')?.textContent).toBe('00:07');
  expect(menu.querySelector('.mm-chips')?.textContent).toContain('ONLINE');
  onStatus({ phase: 'searching', elapsedMs: 1000, roomsSeen: 1 });
  onStatus({ phase: 'searching', elapsedMs: 2000, roomsSeen: 3 });
  onStatus({
    phase: 'joining',
    room: {
      code: 'ROOM',
      name: '<i>Lobby</i>',
      players: 2,
      maxPlayers: 8,
      maxScore: 20,
      mode: 'ffa',
      map: 'foundry',
      camera: 'free',
      phase: 'lobby',
    },
  });
  onStatus({ phase: 'creating' });
  const lines = Array.from(menu.querySelectorAll('.mm-searchLog li')).map((l) => l.textContent);
  expect(lines).toEqual([
    'LOOKING FOR AN OPEN LOBBY…',
    'SEARCHING · 3 ROOMS SCANNED',
    'JOINING <i>Lobby</i> · 2/8',
    'NO OPEN MATCH FOUND · CREATING LOBBY',
  ]);
  expect(menu.querySelector('i')).toBeNull();
  press('cancel');
  expect(cancel).toHaveBeenCalled();
  expect(title()).toBe('MULTIPLAYER');
  onStatus({ phase: 'creating' }); // stale: ignored
  reject(new Error('cancelled')); // stale: ignored
  expect(shellState.status.text).toBe('');
});

it('searches all modes without changing the fallback room mode', () => {
  const cancel = vi.fn();
  vi.mocked(findMatch).mockImplementationOnce(() => ({
    cancel,
    done: new Promise(() => undefined),
  }));
  store.prefs.gameMode = 'ffa';
  openMultiplayerMode('lan');
  const picker = menu.querySelector<HTMLElement>('.mm-pickers')!;
  clickButton(menu, 'ALL MODES');
  expect(picker.hidden).toBe(true);
  clickButton(menu, 'SELECTED MODE');
  expect(picker.hidden).toBe(false);
  clickButton(menu, 'ALL MODES');
  press('quick');
  expect(findMatch).toHaveBeenLastCalledWith(
    'lan',
    'Ace',
    { mode: 'any' },
    expect.objectContaining({ mode: 'ffa', maxScore: 20 }),
    expect.any(Function),
  );
  expect(menu.textContent).toContain('ALL MODES');
  press('cancel');
});

it('reports quick match failures and enters the lobby on success', async () => {
  vi.mocked(findMatch).mockImplementationOnce(() => {
    throw new Error('Matchmaking unavailable');
  });
  openMultiplayerMode('internet');
  press('quick');
  expect(title()).toBe('MULTIPLAYER');
  expect(shellState.status).toEqual({ text: 'Matchmaking unavailable', kind: 'error' });

  vi.mocked(findMatch).mockReturnValueOnce({
    cancel: vi.fn(),
    done: Promise.reject(new Error('No connection')),
  });
  press('quick');
  await vi.waitFor(() => expect(shellState.status.text).toBe('No connection'));
  expect(title()).toBe('MULTIPLAYER');

  // a match found after cancelling is left again
  const late = makeSession();
  let resolveLate!: (s: Session) => void;
  vi.mocked(findMatch).mockReturnValueOnce({
    cancel: vi.fn(),
    done: new Promise<Session>((r) => (resolveLate = r)),
  });
  press('quick');
  press('cancel');
  resolveLate(late.session);
  await vi.waitFor(() => expect(late.session.leave).toHaveBeenCalled());

  const { session } = makeSession();
  vi.mocked(findMatch).mockReturnValueOnce({ cancel: vi.fn(), done: Promise.resolve(session) });
  press('quick');
  await vi.waitFor(() => expect(title()).toBe('Host Room'));
  expect(session.setLoadout).toHaveBeenCalledWith(store.loadout);
});

it('runs a host team lobby: stage, roster, ready, team switch, copy and start gating', async () => {
  vi.useFakeTimers();
  const { session, events } = makeSession({
    lobby: {
      config: {
        name: 'Match Room',
        mode: 'tdm',
        maxScore: 6,
        maxPlayers: 4,
        map: 'foundry',
        camera: 'free',
      },
      players: [
        {
          id: 'tfps-WXYZ',
          name: 'Host',
          team: 0,
          kills: 0,
          deaths: 0,
          alive: true,
          loadout: { kit: 'assault', primary: 'ar', secondary: 'pistol' },
        },
      ],
      scores: [0, 0],
      phase: 'lobby',
    },
  });
  await enterLobby(session);
  expect(session.setLoadout).toHaveBeenCalledWith(store.loadout);
  expect(shellState.screen?.tab).toBeNull();
  expect(hooks.override?.()).toBe(true);
  expect(lineupState.maxSlots).toBe(2);
  expect(lineupState.members).toEqual([
    expect.objectContaining({
      id: 'tfps-WXYZ',
      isHost: true,
      isMe: true,
      team: 0,
      loadout: expect.anything(),
    }),
  ]);
  expect(menu.querySelector('.mm-lobbyHeadline')?.textContent).toBe('WAITING FOR PLAYERS 1/4');
  expect(menu.querySelector('.mm-matchCard')?.textContent).toContain('ONLINE · PRIVATE');
  expect(menu.querySelector('.mm-code')?.textContent).toBe('WXYZ');
  expect(shellState.actions.map((a) => a.id)).toEqual([
    'start',
    'loadout',
    'team',
    'copy',
    'leave',
  ]);
  expect(act('start')).toMatchObject({ label: 'START MATCH', key: 'ENTER', primary: true });
  expect(act('team')?.label).toBe('SWITCH TO BLUE');

  press('team');
  expect(session.setTeam).toHaveBeenCalledWith(1);
  vi.mocked(session.setLoadout).mockClear();
  press('loadout');
  expect(session.setLoadout).toHaveBeenCalledWith(store.loadout);

  const writeText = vi.fn(async () => undefined);
  vi.stubGlobal('navigator', { clipboard: { writeText } });
  press('copy');
  await vi.waitFor(() => expect(shellState.status.text).toBe('INVITE CODE WXYZ COPIED'));
  writeText.mockRejectedValueOnce(new Error('denied'));
  menu.querySelector<HTMLButtonElement>('.mm-code')?.click();
  await vi.waitFor(() => expect(shellState.status.kind).toBe('error'));
  vi.stubGlobal('navigator', {});
  press('copy');
  expect(shellState.status.text).toBe('ROOM CODE WXYZ');
  vi.unstubAllGlobals();

  // players join; the stage and the roster show everyone (the stage groups them by team)
  session.lobby.players = [
    { ...session.lobby.players[0]!, ready: true },
    { id: 'red-2', name: '<b>Mate</b>', team: 0, kills: 0, deaths: 0, alive: true },
    { id: 'blue-1', name: 'Blue', team: 1, kills: 0, deaths: 0, alive: true, ready: true },
  ];
  events.emit('lobby', session.lobby);
  expect(lineupState.members.map((m) => [m.id, m.team])).toEqual([
    ['tfps-WXYZ', 0],
    ['red-2', 0],
    ['blue-1', 1],
  ]);
  expect(menu.querySelectorAll('.mm-rosterTeam')).toHaveLength(2);
  expect(menu.querySelector('.mm-roster b')).toBeNull();
  expect(menu.querySelectorAll('.mm-rosterRow.ready')).toHaveLength(2);
  expect(act('team')?.disabled).toBe(false);
  expect(menu.querySelector('.mm-lobbyHeadline')?.textContent).toBe(
    'WAITING FOR PLAYERS TO READY UP · 2/3 READY',
  );

  // full other team: no switching
  session.lobby.players.push({
    id: 'blue-2',
    name: 'B2',
    team: 1,
    kills: 0,
    deaths: 0,
    alive: true,
  });
  session.lobby.countdownMs = 5000;
  events.emit('lobby', session.lobby);
  expect(act('team')?.disabled).toBe(true);
  expect(menu.querySelector('.mm-lobbyHeadline')?.textContent).toBe('MATCH STARTING IN 0:05');
  vi.advanceTimersByTime(2200); // ticks every 200 ms, at an offset from this update
  expect(menu.querySelector('.mm-lobbyHeadline')?.textContent).toBe('MATCH STARTING IN 0:03');
  vi.useRealTimers();

  // leave -> back to the hub, session closed
  press('leave');
  expect(session.leave).toHaveBeenCalled();
  expect(title()).toBe('MULTIPLAYER');
  events.emit('lobby', session.lobby); // detached: ignored
  expect(title()).toBe('MULTIPLAYER');
});

it('runs a non-host free for all lobby and returns to the hub when the host closes it', async () => {
  const { session, events } = makeSession({
    isHost: false,
    myId: 'me',
    code: 'FFA1',
    lobby: {
      config: {
        name: 'FFA Room',
        mode: 'ffa',
        maxScore: 6,
        maxPlayers: 6,
        map: 'foundry',
        camera: 'tpp',
        visibility: 'public',
      },
      players: [
        { id: 'tfps-FFA1', name: 'Host', team: 0, kills: 0, deaths: 0, alive: true },
        { id: 'me', name: 'Ace', team: 0, kills: 0, deaths: 0, alive: true },
      ],
      scores: [0, 0],
      phase: 'lobby',
    },
  });
  await enterLobby(session);
  expect(lineupState.maxSlots).toBe(6);
  expect(lineupState.members.map((m) => [m.id, m.team])).toEqual([
    ['me', null],
    ['tfps-FFA1', null],
  ]);
  expect(shellState.actions.map((a) => a.id)).toEqual(['ready', 'loadout', 'copy', 'leave']);
  expect(shellState.screen?.subtitle).toBe('FIRST TO 6 KILLS');
  expect(menu.querySelector('.mm-matchCard')?.textContent).toContain('ONLINE · PUBLIC');
  expect(menu.querySelector('.mm-matchCard')?.textContent).toContain('THIRD PERSON');
  events.emit('closed', 'Host left');
  expect(session.leave).toHaveBeenCalled();
  expect(title()).toBe('MULTIPLAYER');
  expect(shellState.status).toEqual({ text: 'Host left', kind: 'error' });
  events.emit('closed', 'again'); // no session any more
});

it('starts the match, drives overlays and the pause screen, and handles pointer lock failures', async () => {
  const { session, events } = makeSession({ code: 'PLAY' });
  session.returnToLobby = vi.fn(() => {
    session.lobby.phase = 'lobby';
    events.emit('lobby', session.lobby);
  });
  session.lobby.players[0]!.id = 'tfps-PLAY';
  (session as { myId: string }).myId = 'tfps-PLAY';
  await enterLobby(session);
  stubPointerLock();
  press('start');
  expect(session.startMatch).toHaveBeenCalled();
  expect(startMultiplayerMatch).toHaveBeenCalledWith(session);
  expect(menu.classList.contains('hidden')).toBe(true);
  expect(document.querySelector<RoundHudElement>('round-hud')?.text).toContain('RED 0');
  events.emit('start'); // duplicate start ignored
  expect(startMultiplayerMatch).toHaveBeenCalledTimes(1);

  // pause
  expect(hooks.override?.()).toBe(true);
  expect(title()).toBe('PAUSED');
  expect(shellState.screen?.subtitle).toBe('Match still running');
  expect(menu.querySelector('.mpSbWrap')).not.toBeNull();
  expect(shellState.actions.map((a) => [a.id, a.key])).toEqual([
    ['resume', 'ESC'],
    ['settings', 'O'],
    ['quit', 'Q'],
  ]);
  press('settings');
  expect(openSettingsDialog).toHaveBeenCalled();
  press('resume');
  expect(document.body.requestPointerLock).toHaveBeenCalled();

  // pointer lock refused / throwing / erroring falls back to the menu
  hud.showMenu.mockClear();
  document.dispatchEvent(new Event('pointerlockerror'));
  expect(hud.showMenu).toHaveBeenCalledTimes(1);
  press('quit');
  expect(session.returnToLobby).toHaveBeenCalled();
  expect(stopMultiplayerMatch).toHaveBeenCalled();
  expect(session.leave).not.toHaveBeenCalled();
  expect(title()).toBe(session.lobby.config.name);
  press('leave');

  const rejected = makeSession({ code: 'REJ1' });
  rejected.session.returnToLobby = vi.fn(() => {
    rejected.session.lobby.phase = 'lobby';
    rejected.events.emit('lobby', rejected.session.lobby);
  });
  await enterLobby(rejected.session);
  stubPointerLock(vi.fn(() => Promise.reject(new Error('Denied'))));
  hud.showMenu.mockClear();
  press('start');
  await vi.waitFor(() => expect(hud.showMenu).toHaveBeenCalledTimes(1));
  expect(hooks.override?.()).toBe(true); // what the real showMenu does: pause screen
  press('quit');
  press('leave');

  const throwing = makeSession({ code: 'THR1' });
  throwing.session.returnToLobby = vi.fn(() => {
    throwing.session.lobby.phase = 'lobby';
    throwing.events.emit('lobby', throwing.session.lobby);
  });
  await enterLobby(throwing.session);
  stubPointerLock(() => {
    throw new Error('Unavailable');
  });
  hud.showMenu.mockClear();
  press('start');
  expect(hud.showMenu).toHaveBeenCalledTimes(1);
  expect(hooks.override?.()).toBe(true);
  press('quit');
  press('leave');
});

it('drives the kill feed, scoreboard and the after-action report with back to lobby', async () => {
  const returnToLobby = vi.fn();
  const { session, events } = makeSession({ returnToLobby });
  await enterLobby(session);
  stubPointerLock();
  session.lobby.players = [
    { id: 'tfps-WXYZ', name: 'Host', team: 0, kills: 2, deaths: 2, alive: true },
    { id: 'red-2', name: 'Mate', team: 0, kills: 2, deaths: 1, alive: false },
    { id: 'blue-1', name: 'Blue', team: 1, kills: 0, deaths: 0, alive: true },
  ];
  press('start');

  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab' }));
  const scoreboard = document.querySelector<HTMLElement>('.mpScoreboard')!;
  expect(scoreboard.hidden).toBe(false);
  expect(scoreboard.textContent).toContain('Mate');
  events.emit('lobby', session.lobby);
  document.dispatchEvent(new KeyboardEvent('keyup', { key: 'Tab' }));
  expect(scoreboard.hidden).toBe(true);
  window.dispatchEvent(new Event('blur'));

  vi.useFakeTimers();
  for (let i = 0; i < 6; i++)
    window.dispatchEvent(
      new CustomEvent('mp:kill', {
        detail: {
          victim: 'ghost',
          killer: 'tfps-WXYZ',
          scores: [i, 0],
          weapon: 'ar',
          headshot: i === 5,
        },
      }),
    );
  expect(document.querySelectorAll('.mpFeedLine')).toHaveLength(5);
  expect(document.querySelector('.mpFeed')?.textContent).toContain('???');
  expect(document.querySelectorAll('.mpFeedHeadshot')).toHaveLength(1);
  window.dispatchEvent(
    new CustomEvent('mp:ping', {
      detail: { player: 'tfps-WXYZ', target: { kind: 'enemy', id: 'blue-1' } },
    }),
  );
  window.dispatchEvent(
    new CustomEvent('mp:ping', {
      detail: { player: 'tfps-WXYZ', target: { kind: 'place', x: 1, y: 1, z: 1 } },
    }),
  );
  expect(document.querySelector('.mpFeed')?.textContent).toContain('marked an enemy');
  expect(document.querySelector('.mpFeed')?.textContent).toContain('marked a place');
  vi.advanceTimersByTime(6000);
  vi.useRealTimers();

  const exit = vi.fn();
  document.exitPointerLock = exit;
  Object.defineProperty(document, 'pointerLockElement', {
    configurable: true,
    value: document.body,
  });
  window.dispatchEvent(new CustomEvent('mp:end', { detail: { winner: 0, scores: [6, 2] } }));
  Object.defineProperty(document, 'pointerLockElement', { configurable: true, value: null });
  expect(exit).toHaveBeenCalled();
  const end = document.querySelector<HTMLElement>('.mpEnd')!;
  expect(end.classList.contains('mm-aar')).toBe(true);
  expect(end.textContent).toContain('AFTER ACTION REPORT');
  expect(end.textContent).toContain('VICTORY');
  expect(end.textContent).toContain('RED TEAM WINS');
  expect(end.querySelector('.mm-aarStats')?.textContent).toContain('K/D');
  window.dispatchEvent(new CustomEvent('mp:end', { detail: { winner: 0, scores: [6, 2] } }));
  expect(document.querySelectorAll('.mpEnd')).toHaveLength(1);
  expect(hooks.override?.()).toBe(true);
  expect(menu.classList.contains('hidden')).toBe(true);

  // host: BACK TO LOBBY -> the host broadcasts phase 'lobby' -> everyone back in the lobby
  clickButton(end, 'BACK TO LOBBY');
  expect(returnToLobby).toHaveBeenCalledTimes(1);
  document.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter' }));
  expect(returnToLobby).toHaveBeenCalledTimes(2);
  document.dispatchEvent(new KeyboardEvent('keyup', { key: 'x' }));
  events.emit('lobby', { ...session.lobby, phase: 'ended' }); // still ended: stays
  expect(document.querySelector('.mpEnd')).not.toBeNull();
  session.lobby.phase = 'lobby';
  vi.mocked(session.setLoadout).mockClear();
  events.emit('lobby', session.lobby);
  expect(stopMultiplayerMatch).toHaveBeenCalled();
  expect(document.querySelector('.mpEnd')).toBeNull();
  expect(document.querySelector('.mpFeed')).toBeNull();
  expect(title()).toBe('Host Room');
  expect(session.setLoadout).toHaveBeenCalledWith(store.loadout);
  expect(session.leave).not.toHaveBeenCalled();
});

it('refreshes owner controls after ownership changes in the lobby and after a match', async () => {
  let isHost = false;
  let ownerId = 'blue-1';
  const { session, events } = makeSession({
    get isHost() {
      return isHost;
    },
    returnToLobby: vi.fn(),
    addBot: vi.fn(),
    removeBot: vi.fn(),
  });
  Object.defineProperty(session, 'isHost', { get: () => isHost });
  Object.defineProperty(session, 'ownerId', { get: () => ownerId });
  await enterLobby(session);
  expect(act('ready')).toBeDefined();
  expect(act('start')).toBeUndefined();
  expect(lineupState.members.find((m) => m.id === 'blue-1')?.isHost).toBe(true);
  expect(menu.querySelector('.mm-rosterRow.me')?.textContent).not.toContain('HOST');
  isHost = true;
  ownerId = session.myId;
  events.emit('lobby', session.lobby);
  expect(lineupState.members.find((m) => m.id === session.myId)?.isHost).toBe(true);
  expect(lineupState.members.find((m) => m.id === 'blue-1')?.isHost).toBe(false);
  expect(menu.querySelector('.mm-rosterRow.me')?.textContent).toContain('HOST');
  expect(menu.querySelectorAll('.mm-rosterRow .mm-tag:not(.you)')).toHaveLength(1);
  expect(act('start')).toBeDefined();
  expect(act('add-bot-0')).toBeDefined();
  expect(act('ready')).toBeUndefined();
  press('start');
  window.dispatchEvent(new CustomEvent('mp:end', { detail: { winner: 0, scores: [6, 2] } }));
  const end = document.querySelector<HTMLElement>('.mpEnd')!;
  expect(end.querySelector('.mm-aarLobby')).not.toBeNull();
  isHost = false;
  events.emit('lobby', { ...session.lobby, phase: 'ended' });
  expect(end.querySelector('.mm-aarLobby')).toBeNull();
  expect(end.querySelector('.mm-aarWait')).not.toBeNull();
  isHost = true;
  events.emit('lobby', { ...session.lobby, phase: 'ended' });
  expect(end.querySelector('.mm-aarWait')).toBeNull();
  clickButton(end, 'BACK TO LOBBY');
  expect(session.returnToLobby).toHaveBeenCalledOnce();
});

it('shows free for all and bomb results; non-hosts wait or leave with Esc', async () => {
  const ffa = makeSession({
    isHost: false,
    myId: 'me',
    code: 'FFA2',
    lobby: {
      config: {
        name: 'FFA',
        mode: 'ffa',
        maxScore: 6,
        maxPlayers: 4,
        map: 'foundry',
        camera: 'free',
      },
      players: [
        { id: 'tfps-FFA2', name: 'Rival', team: 0, kills: 5, deaths: 0, alive: true },
        { id: 'me', name: 'Ace', team: 0, kills: 2, deaths: 0, alive: true },
      ],
      scores: [0, 0],
      phase: 'lobby',
    },
  });
  await enterLobby(ffa.session);
  stubPointerLock();
  ffa.events.emit('start');
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab' }));
  const rows = Array.from(
    document.querySelectorAll('.mpScoreboard .mpSbRow:not(.head) .mpSbName'),
  ).map((n) => n.textContent);
  expect(rows).toEqual(['Rival', 'Ace']);
  document.dispatchEvent(new KeyboardEvent('keyup', { key: 'Tab' }));
  window.dispatchEvent(
    new CustomEvent('mp:end', { detail: { winner: 0, scores: [0, 0], winnerId: 'tfps-FFA2' } }),
  );
  let end = document.querySelector<HTMLElement>('.mpEnd')!;
  expect(end.textContent).toContain('RIVAL WINS');
  expect(end.textContent).toContain('YOU PLACED 2ND');
  expect(end.textContent).toContain('Waiting for the host');
  expect(end.textContent).not.toContain('BACK TO LOBBY');
  expect(end.querySelector('.mm-aarValue')?.textContent).toBe('2ND');
  document.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter' })); // not host: nothing
  document.dispatchEvent(new KeyboardEvent('keyup', { key: 'Escape' }));
  expect(document.querySelector('.mpEnd')).toBeNull();
  expect(ffa.session.leave).toHaveBeenCalled();
  expect(title()).toBe('MULTIPLAYER');

  const bomb = makeSession({
    code: 'BMB1',
    lobby: {
      config: {
        name: 'Bomb Room',
        mode: 'bomb',
        maxScore: 30,
        maxPlayers: 4,
        map: 'foundry',
        camera: 'free',
      },
      players: [
        { id: 'tfps-BMB1', name: 'Host', team: 0, kills: 0, deaths: 0, alive: true },
        { id: 'blue-1', name: 'Blue', team: 1, kills: 0, deaths: 0, alive: true },
      ],
      scores: [0, 0],
      phase: 'lobby',
    },
  });
  (bomb.session as { myId: string }).myId = 'tfps-BMB1';
  await enterLobby(bomb.session);
  expect(shellState.screen?.subtitle).toBe('BEST OF 5 ROUNDS');
  press('start');
  const round = {
    round: 1,
    attackers: 0 as const,
    phase: 'planted' as const,
    remainingMs: 90_000,
    wins: [0, 0] as [number, number],
    sites: [],
    bomb: { site: 'A' as const, x: 0, y: 0, z: 0 },
    action: null,
    winner: null,
    reason: null,
  };
  const fire = (detail: unknown): boolean =>
    window.dispatchEvent(new CustomEvent('mp:round', { detail }));
  fire({ round, prevPhase: 'live' });
  fire({
    round: { ...round, phase: 'post', winner: 0, reason: 'detonated' },
    prevPhase: 'planted',
  });
  fire({ round: { ...round, round: 2, attackers: 1, phase: 'pre' }, prevPhase: 'post' });
  fire({ round: { ...round, round: 2, phase: 'live' }, prevPhase: 'pre' });
  const feed = document.querySelector('.mpFeed')?.textContent ?? '';
  expect(feed).toContain('BOMB PLANTED AT A');
  expect(feed).toContain('RED wins round 1 · Bomb detonated');
  expect(feed).toContain('ROUND 2 · YOU DEFEND');
  window.dispatchEvent(new CustomEvent('mp:end', { detail: { winner: 0, scores: [3, 1] } }));
  end = document.querySelector<HTMLElement>('.mpEnd')!;
  expect(end.textContent).toContain('ROUNDS');
  expect(end.textContent).toContain('RED 3');
  // host without returnToLobby support: LEAVE is the only (primary) button
  expect(end.querySelector('.mm-aarLeave')?.classList.contains('primary')).toBe(true);
  clickButton(end, 'LEAVE');
  expect(title()).toBe('MULTIPLAYER');
});
