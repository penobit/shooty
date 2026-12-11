// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { createRoom, joinRoom, listRooms } from '../net/session.ts';
import { Emitter } from '../net/emitter.ts';
import type { Session, SessionEvents } from '../net/protocol.ts';
import type { RoundHudElement } from './round-hud.ts';
import { leaveMultiplayer, startMultiplayerMatch } from '../systems/mp-game.ts';

const hud = vi.hoisted(() => ({
  showMenu: vi.fn(),
}));

const hooks = vi.hoisted(() => ({
  override: null as null | (() => boolean),
  extra: null as null | (() => string),
}));
vi.mock('./hud.ts', () => ({
  msgEl: document.getElementById('msg'),
  showMenu: hud.showMenu,
  buildKitPicker: () => document.createElement('span'),
  registerMenuHooks: (override: () => boolean, extra: () => string) => {
    hooks.override = override;
    hooks.extra = extra;
  },
}));
vi.mock('./map-picker.ts', () => ({ buildMapPicker: () => document.createElement('span') }));
vi.mock('../state.ts', () => ({ game: { mode: 'solo', started: false } }));
vi.mock('../audio/audio.ts', () => ({
  playTone: vi.fn(),
  playNoise: vi.fn(),
  playGunshot: vi.fn(),
}));
vi.mock('../audio/sounds.ts', () => ({
  sounds: new Proxy({}, { get: () => vi.fn() }),
}));
vi.mock('../net/session.ts', () => ({
  createRoom: vi.fn(),
  joinRoom: vi.fn(),
  listRooms: vi.fn(async () => []),
}));
vi.mock('../systems/mp-game.ts', () => ({
  startMultiplayerMatch: vi.fn(),
  leaveMultiplayer: vi.fn(),
}));

document.body.innerHTML = '<div id="msg"></div><div id="hud"></div>';
localStorage.setItem('fps.mpName', 'Stored Player');
const { canStart } = await import('./multiplayer.ts');

it('adds multiplayer choices to the main menu and opens the online room screen', () => {
  expect(hooks.override?.()).toBe(false);
  const menu = document.getElementById('msg')!;
  menu.innerHTML = hooks.extra?.() ?? '';
  expect(menu.textContent).toContain('ONLINE MULTIPLAYER');
  menu.querySelector<HTMLButtonElement>('[data-mp="internet"]')?.click();
  expect(menu.textContent).toContain('CREATE ROOM');
  expect(menu.textContent).toContain('Open the same game server URL as the host');
  expect(hooks.override?.()).toBe(true);
});

it('validates room codes and reports connection failures without leaving the menu', async () => {
  const menu = document.getElementById('msg')!;
  const form = menu.querySelector<HTMLFormElement>('.mpJoinForm')!;
  form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  expect(menu.querySelector('.mpStatus')?.textContent).toBe('Enter the 4-character room code');
  expect(joinRoom).not.toHaveBeenCalled();
  const code = form.querySelector<HTMLInputElement>('.mpCode')!;
  code.value = 'ab-c';
  code.dispatchEvent(new Event('input'));
  expect(code.value).toBe('ABC');
  code.value = 'abcd';
  vi.mocked(joinRoom).mockRejectedValueOnce(new Error('Room closed'));
  form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  await vi.waitFor(() => expect(menu.querySelector('.mpStatus')?.textContent).toBe('Room closed'));
  expect(joinRoom).toHaveBeenCalledWith('internet', expect.any(String), 'ABCD');
});

it('clamps room settings before creation', async () => {
  const menu = document.getElementById('msg')!;
  const form = menu.querySelector<HTMLFormElement>('form.mpCard')!;
  const fields = form.querySelectorAll<HTMLInputElement>('input');
  fields[1]!.value = '999';
  fields[2]!.value = '1';
  vi.mocked(createRoom).mockRejectedValueOnce(new Error('Unavailable'));
  form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  await vi.waitFor(() => expect(menu.querySelector('.mpStatus')?.textContent).toBe('Unavailable'));
  expect(createRoom).toHaveBeenCalledWith(
    'internet',
    expect.any(String),
    expect.objectContaining({
      maxScore: 200,
      maxPlayers: 2,
    }),
  );
});

it('renders a host lobby, starts the match, and shows its scoreboard', async () => {
  const events = new Emitter<SessionEvents>();
  const setTeam = vi.fn();
  const leave = vi.fn();
  const session: Session = {
    mode: 'internet',
    isHost: true,
    code: 'ABCD',
    myId: 'tfps-ABCD',
    lobby: {
      config: {
        name: 'Test Room',
        mode: 'tdm',
        maxScore: 5,
        maxPlayers: 4,
        map: 'foundry',
        camera: 'free',
      },
      players: [
        { id: 'tfps-ABCD', name: 'Host', team: 0, kills: 1, deaths: 0, alive: true },
        { id: 'guest', name: 'Guest', team: 1, kills: 0, deaths: 1, alive: true },
      ],
      scores: [1, 0],
      phase: 'lobby',
    },
    on: events.on.bind(events),
    setTeam,
    startMatch: vi.fn(() => events.emit('start')),
    sendPose: vi.fn(),
    sendWeaponAction: vi.fn(),
    sendShot: vi.fn(),
    sendHit: vi.fn(),
    sendPing: vi.fn(),
    sendActionStart: vi.fn(),
    sendActionCancel: vi.fn(),
    sendPlate: vi.fn(),
    leave,
  };
  vi.mocked(createRoom).mockResolvedValueOnce(session);
  vi.stubGlobal('navigator', { clipboard: { writeText: vi.fn(async () => undefined) } });
  Object.defineProperty(document.body, 'requestPointerLock', {
    configurable: true,
    value: vi.fn(async () => undefined),
  });
  const menu = document.getElementById('msg')!;
  menu
    .querySelector<HTMLFormElement>('form.mpCard')
    ?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  await vi.waitFor(() => expect(menu.textContent).toContain('Test Room'));
  expect(menu.textContent).toContain('START MATCH');
  menu.querySelector<HTMLButtonElement>('.mpBtn.team:not(:disabled)')?.click();
  expect(setTeam).toHaveBeenCalled();
  menu.querySelector<HTMLButtonElement>('.mpActions .primary')?.click();
  expect(startMultiplayerMatch).toHaveBeenCalledWith(session);
  expect(document.querySelector<RoundHudElement>('round-hud')?.text).toContain('RED 1');
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab' }));
  expect(document.querySelector<HTMLElement>('.mpScoreboard')?.hidden).toBe(false);
  document.dispatchEvent(new KeyboardEvent('keyup', { key: 'Tab' }));
  expect(document.querySelector<HTMLElement>('.mpScoreboard')?.hidden).toBe(true);
  events.emit('closed', 'Disconnected');
  expect(leave).toHaveBeenCalled();
  expect(menu.querySelector('.mpStatus')?.textContent).toBe('Disconnected');
});

it('lists LAN rooms and disables joining a full room', async () => {
  const menu = document.getElementById('msg')!;
  menu.querySelectorAll<HTMLButtonElement>('.mpBtn').forEach((button) => {
    if (button.textContent === 'BACK') button.click();
  });
  menu.innerHTML = hooks.extra?.() ?? '';
  vi.mocked(listRooms).mockResolvedValueOnce([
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
      mode: 'tdm',
      map: 'foundry',
      camera: 'free',
      phase: 'playing',
    },
  ]);
  menu.querySelector<HTMLButtonElement>('[data-mp="lan"]')?.click();
  await vi.waitFor(() => expect(menu.querySelectorAll('.mpRoom')).toHaveLength(2));
  expect(menu.querySelectorAll<HTMLButtonElement>('.mpRoom button')[1]?.disabled).toBe(true);
  menu.querySelectorAll<HTMLButtonElement>('.mpBtn').forEach((button) => {
    if (button.textContent === 'BACK') button.click();
  });
});

function makeSession(overrides: Partial<Session> = {}): {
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
    startMatch: vi.fn(() => events.emit('start')),
    sendPose: vi.fn(),
    sendWeaponAction: vi.fn(),
    sendShot: vi.fn(),
    sendHit: vi.fn(),
    sendPing: vi.fn(),
    sendActionStart: vi.fn(),
    sendActionCancel: vi.fn(),
    sendPlate: vi.fn(),
    leave: vi.fn(),
    ...overrides,
  };
  return { session, events };
}

function resetMenu(): HTMLElement {
  const menu = document.getElementById('msg')!;
  const back = Array.from(menu.querySelectorAll<HTMLButtonElement>('button')).find(
    (button) => button.textContent === 'BACK',
  );
  back?.click();
  menu.innerHTML = hooks.extra?.() ?? '';
  return menu;
}

function clickButton(menu: HTMLElement, label: string): void {
  Array.from(menu.querySelectorAll<HTMLButtonElement>('button'))
    .find((button) => button.textContent?.trim() === label)
    ?.click();
}

async function enterOnlineLobby(session: Session): Promise<HTMLElement> {
  const menu = resetMenu();
  menu.querySelector<HTMLButtonElement>('[data-mp="internet"]')?.click();
  vi.mocked(createRoom).mockResolvedValueOnce(session);
  menu
    .querySelector<HTMLFormElement>('form.mpCard')
    ?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  await vi.waitFor(() => expect(menu.textContent).toContain(session.lobby.config.name));
  return menu;
}

it('persists the player name, stops menu hotkeys and falls back to a clean name', async () => {
  const menu = resetMenu();
  menu.querySelector<HTMLButtonElement>('[data-mp="internet"]')?.click();
  const setItem = vi.spyOn(Storage.prototype, 'setItem');
  const nameIn = menu.querySelector<HTMLInputElement>('.mpNameRow input')!;
  nameIn.value = 'Alice';
  nameIn.dispatchEvent(new Event('input'));
  expect(setItem).toHaveBeenCalledWith('fps.mpName', 'Alice');

  setItem.mockImplementationOnce(() => {
    throw new Error('storage blocked');
  });
  nameIn.value = 'Bob';
  expect(() => nameIn.dispatchEvent(new Event('input'))).not.toThrow();

  for (const type of ['keydown', 'keyup']) {
    const event = new KeyboardEvent(type, { bubbles: true, cancelable: true });
    const stop = vi.spyOn(event, 'stopPropagation');
    nameIn.dispatchEvent(event);
    expect(stop).toHaveBeenCalled();
  }

  const submit = new Event('submit', { bubbles: true, cancelable: true });
  menu.querySelector('.mpNameRow')?.dispatchEvent(submit);
  expect(submit.defaultPrevented).toBe(true);

  nameIn.value = '   ';
  nameIn.dispatchEvent(new Event('input'));
  const joinForm = menu.querySelector<HTMLFormElement>('.mpJoinForm')!;
  joinForm.querySelector<HTMLInputElement>('.mpCode')!.value = 'ABCD';
  vi.mocked(joinRoom).mockRejectedValueOnce(new Error('Nope'));
  joinForm.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  await vi.waitFor(() => expect(menu.querySelector('.mpStatus')?.textContent).toBe('Nope'));
  expect(joinRoom).toHaveBeenLastCalledWith('internet', 'Player', 'ABCD');
  setItem.mockRestore();
});

it('ignores a second connect while busy and copies the room code', async () => {
  const menu = document.getElementById('msg')!;
  const before = vi.mocked(createRoom).mock.calls.length;
  let resolveRoom!: (session: Session) => void;
  vi.mocked(createRoom).mockReturnValueOnce(
    new Promise<Session>((resolve) => {
      resolveRoom = resolve;
    }),
  );
  const form = menu.querySelector<HTMLFormElement>('form.mpCard')!;
  form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  expect(vi.mocked(createRoom).mock.calls.length).toBe(before + 1);
  expect(menu.querySelector('.mpStatus')?.textContent).toBe('Creating room…');

  const { session } = makeSession();
  resolveRoom(session);
  await vi.waitFor(() => expect(menu.textContent).toContain('Host Room'));

  const writeText = vi.fn(() => Promise.resolve());
  vi.stubGlobal('navigator', { clipboard: { writeText } });
  const label = () => menu.querySelector('.mpCodeBox .mpLabel')?.textContent;
  vi.useFakeTimers();
  menu.querySelector<HTMLButtonElement>('.mpRoomCode')?.click();
  await Promise.resolve();
  await Promise.resolve();
  expect(label()).toBe('COPIED');
  vi.advanceTimersByTime(1500);
  expect(label()).toBe('ROOM CODE · CLICK TO COPY');

  writeText.mockReturnValueOnce(Promise.reject(new Error('denied')) as Promise<void>);
  menu.querySelector<HTMLButtonElement>('.mpRoomCode')?.click();
  await Promise.resolve();
  await Promise.resolve();
  expect(label()).toBe('COPY FAILED');
  vi.advanceTimersByTime(1500);
  vi.useRealTimers();

  const exit = vi.fn();
  document.exitPointerLock = exit;
  Object.defineProperty(document, 'pointerLockElement', {
    configurable: true,
    value: document.body,
  });
  clickButton(menu, 'LEAVE');
  expect(exit).toHaveBeenCalled();
  expect(menu.textContent).toContain('CREATE ROOM');
});

it('renders a non-host lobby with an empty team and the waiting hint', async () => {
  const menu = resetMenu();
  menu.querySelector<HTMLButtonElement>('[data-mp="internet"]')?.click();
  const { session, events } = makeSession({
    isHost: false,
    code: 'JOIN',
    myId: 'guest',
    lobby: {
      config: {
        name: 'Join Room',
        mode: 'tdm',
        maxScore: 5,
        maxPlayers: 4,
        map: 'foundry',
        camera: 'free',
      },
      players: [{ id: 'host', name: 'Host', team: 0, kills: 0, deaths: 0, alive: true }],
      scores: [0, 0],
      phase: 'lobby',
    },
  });
  vi.mocked(joinRoom).mockResolvedValueOnce(session);
  const form = menu.querySelector<HTMLFormElement>('.mpJoinForm')!;
  form.querySelector<HTMLInputElement>('.mpCode')!.value = 'JOIN';
  form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  await vi.waitFor(() => expect(menu.textContent).toContain('Join Room'));
  expect(menu.textContent).toContain('Waiting for the host');
  expect(menu.textContent).toContain('empty');

  events.emit('lobby', session.lobby);
  expect(menu.textContent).toContain('Join Room');
  clickButton(menu, 'LEAVE');
  expect(menu.textContent).toContain('CREATE ROOM');
});

it('shows the host start hint and drives in-match overlays, feeds and match end', async () => {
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
      players: [{ id: 'tfps-WXYZ', name: 'Host', team: 0, kills: 0, deaths: 0, alive: true }],
      scores: [0, 0],
      phase: 'lobby',
    },
  });
  const menu = await enterOnlineLobby(session);
  expect(menu.textContent).toContain('Need at least 2 players, one on each team.');
  expect(
    Array.from(menu.querySelectorAll<HTMLButtonElement>('button')).find(
      (button) => button.textContent === 'START MATCH',
    )?.disabled,
  ).toBe(true);

  session.lobby.players = [
    { id: 'tfps-WXYZ', name: 'Host', team: 0, kills: 2, deaths: 2, alive: true },
    { id: 'red-2', name: 'Mate', team: 0, kills: 2, deaths: 1, alive: false },
    { id: 'blue-1', name: 'Blue', team: 1, kills: 0, deaths: 0, alive: true },
  ];
  events.emit('lobby', session.lobby);
  const start = Array.from(menu.querySelectorAll<HTMLButtonElement>('button')).find(
    (button) => button.textContent === 'START MATCH',
  );
  expect(start?.disabled).toBe(false);

  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'x' }));
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab' }));
  document.dispatchEvent(new KeyboardEvent('keyup', { key: 'Tab' }));
  window.dispatchEvent(
    new CustomEvent('mp:kill', {
      detail: { victim: 'ghost', killer: 'tfps-WXYZ', scores: [0, 0] },
    }),
  );
  window.dispatchEvent(
    new CustomEvent('mp:ping', {
      detail: { player: 'tfps-WXYZ', target: { kind: 'place', x: 0, y: 0, z: 0 } },
    }),
  );

  Object.defineProperty(document.body, 'requestPointerLock', {
    configurable: true,
    value: vi.fn(async () => undefined),
  });
  start?.click();
  events.emit('start');
  expect(menu.classList.contains('hidden')).toBe(true);
  expect(document.querySelector<RoundHudElement>('round-hud')?.text).toContain('RED 0');

  expect(hooks.override?.()).toBe(true);
  expect(menu.textContent).toContain('PAUSED');
  expect(menu.textContent).toContain('match still running');
  clickButton(menu, 'RESUME');

  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab' }));
  const scoreboard = document.querySelector<HTMLElement>('.mpScoreboard')!;
  expect(scoreboard.hidden).toBe(false);
  expect(scoreboard.textContent).toContain('Mate');

  vi.useFakeTimers();
  for (let i = 0; i < 6; i++) {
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
  }
  expect(document.querySelectorAll('.mpFeedLine')).toHaveLength(5);
  expect(document.querySelector('.mpFeed')?.textContent).toContain('???');
  expect(document.querySelector('.mpFeed')?.textContent).toContain('➜');
  expect(document.querySelectorAll('.mpFeedWeapon')).toHaveLength(5);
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

  events.emit('lobby', session.lobby);
  document.dispatchEvent(new KeyboardEvent('keyup', { key: 'Tab' }));
  expect(scoreboard.hidden).toBe(true);
  window.dispatchEvent(new Event('blur'));

  const exit = vi.fn();
  document.exitPointerLock = exit;
  Object.defineProperty(document, 'pointerLockElement', {
    configurable: true,
    value: document.body,
  });
  window.dispatchEvent(new CustomEvent('mp:end', { detail: { winner: 0, scores: [6, 2] } }));
  expect(exit).toHaveBeenCalled();
  expect(document.querySelector('.mpEnd')?.textContent).toContain('VICTORY');
  expect(document.querySelector('.mpEnd')?.textContent).toContain('RED TEAM WINS');
  window.dispatchEvent(new CustomEvent('mp:end', { detail: { winner: 0, scores: [6, 2] } }));

  expect(hooks.override?.()).toBe(true);
  expect(menu.classList.contains('hidden')).toBe(true);
  clickButton(document.querySelector<HTMLElement>('.mpEnd')!, 'LEAVE');
  expect(vi.mocked(leaveMultiplayer)).toHaveBeenCalled();
  expect(hooks.override?.()).toBe(false);
});

it('falls back to the menu when pointer lock is refused, throws, or errors', async () => {
  const rejected = makeSession({ code: 'REJ1' });
  const menu = await enterOnlineLobby(rejected.session);
  Object.defineProperty(document.body, 'requestPointerLock', {
    configurable: true,
    value: vi.fn(() => Promise.reject(new Error('Denied'))),
  });
  hud.showMenu.mockClear();
  clickButton(menu, 'START MATCH');
  await Promise.resolve();
  await Promise.resolve();
  expect(hud.showMenu).toHaveBeenCalledTimes(1);
  expect(hooks.override?.()).toBe(true);
  clickButton(menu, 'QUIT GAME');

  const throwing = makeSession({ code: 'THR1' });
  const menu2 = await enterOnlineLobby(throwing.session);
  Object.defineProperty(document.body, 'requestPointerLock', {
    configurable: true,
    value: () => {
      throw new Error('Unavailable');
    },
  });
  hud.showMenu.mockClear();
  clickButton(menu2, 'START MATCH');
  expect(hud.showMenu).toHaveBeenCalledTimes(1);
  expect(hooks.override?.()).toBe(true);
  clickButton(menu2, 'QUIT GAME');

  const errored = makeSession({ code: 'ERR1' });
  const menu3 = await enterOnlineLobby(errored.session);
  Object.defineProperty(document.body, 'requestPointerLock', {
    configurable: true,
    value: vi.fn(async () => undefined),
  });
  clickButton(menu3, 'START MATCH');
  hud.showMenu.mockClear();
  document.dispatchEvent(new Event('pointerlockerror'));
  expect(hud.showMenu).toHaveBeenCalledTimes(1);
  expect(hooks.override?.()).toBe(true);
  clickButton(menu3, 'QUIT GAME');
});

it('polls LAN rooms, reports errors and stops polling after leaving', async () => {
  vi.useFakeTimers();
  const menu = resetMenu();
  vi.mocked(listRooms).mockRejectedValueOnce(new Error('LAN down'));
  menu.querySelector<HTMLButtonElement>('[data-mp="lan"]')?.click();
  await vi.advanceTimersByTimeAsync(0);
  expect(menu.textContent).toContain('LAN down');

  let resolveRoom!: (session: Session) => void;
  vi.mocked(createRoom).mockReturnValueOnce(
    new Promise<Session>((resolve) => {
      resolveRoom = resolve;
    }),
  );
  menu
    .querySelector<HTMLFormElement>('form.mpCard')
    ?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  const before = vi.mocked(listRooms).mock.calls.length;
  await vi.advanceTimersByTimeAsync(2000);
  expect(vi.mocked(listRooms).mock.calls.length).toBe(before);

  const { session } = makeSession({ mode: 'lan' });
  resolveRoom(session);
  await vi.advanceTimersByTimeAsync(0);
  clickButton(menu, 'LEAVE');
  clickButton(menu, 'BACK');
  await vi.advanceTimersByTimeAsync(2000);
  const stopped = vi.mocked(listRooms).mock.calls.length;
  await vi.advanceTimersByTimeAsync(4000);
  expect(vi.mocked(listRooms).mock.calls.length).toBe(stopped);
  vi.useRealTimers();
});

it('joins an open LAN room from the list', async () => {
  const menu = resetMenu();
  vi.mocked(listRooms).mockResolvedValueOnce([
    {
      code: 'LANR',
      name: 'LAN Room',
      players: 1,
      maxPlayers: 4,
      maxScore: 5,
      mode: 'tdm',
      map: 'foundry',
      camera: 'free',
      phase: 'lobby',
    },
  ]);
  const { session } = makeSession({
    mode: 'lan',
    code: 'LANR',
    isHost: false,
    lobby: {
      config: {
        name: 'LAN Room',
        mode: 'tdm',
        maxScore: 5,
        maxPlayers: 4,
        map: 'foundry',
        camera: 'free',
      },
      players: [
        { id: 'host', name: 'Host', team: 0, kills: 0, deaths: 0, alive: true },
        { id: 'blue-1', name: 'Blue', team: 1, kills: 0, deaths: 0, alive: true },
      ],
      scores: [0, 0],
      phase: 'lobby',
    },
  });
  vi.mocked(joinRoom).mockResolvedValueOnce(session);
  menu.querySelector<HTMLButtonElement>('[data-mp="lan"]')?.click();
  await vi.waitFor(() => expect(menu.querySelectorAll('.mpRoom')).toHaveLength(1));
  expect(menu.textContent).toContain('LAN');
  menu.querySelector<HTMLButtonElement>('.mpRoom button')?.click();
  await vi.waitFor(() => expect(menu.textContent).toContain('LAN Room'));
  clickButton(menu, 'LEAVE');
  expect(menu.textContent).toContain('CREATE ROOM');
});

it('handles a LAN screen whose room list is missing', () => {
  const menu = resetMenu();
  const original = Object.getOwnPropertyDescriptor(Element.prototype, 'querySelector')?.value as (
    this: Element,
    selectors: string,
  ) => Element | null;
  const spy = vi.spyOn(Element.prototype, 'querySelector').mockImplementation(function (
    this: Element,
    selectors: string,
  ) {
    if (selectors === '.mpRooms') return null;
    return original.call(this, selectors);
  });
  menu.querySelector<HTMLButtonElement>('[data-mp="lan"]')?.click();
  expect(menu.textContent).toContain('LAN MULTIPLAYER');
  spy.mockRestore();
});

it('ignores a close event that arrives after the session is gone', async () => {
  const { session, events } = makeSession();
  session.on = ((ev: keyof SessionEvents, fn: never) => {
    events.on(ev, fn);
    return () => undefined;
  }) as Session['on'];
  const menu = await enterOnlineLobby(session);
  clickButton(menu, 'LEAVE');
  events.emit('closed', 'late');
  expect(hooks.override?.()).toBe(true);
});

it('handles a lobby render after the session has been torn down', async () => {
  const menu = resetMenu();
  menu.querySelector<HTMLButtonElement>('[data-mp="internet"]')?.click();
  const { session } = makeSession({ code: 'NOOP' });
  const baseOn = session.on.bind(session) as (
    ev: keyof SessionEvents,
    fn: (...args: never[]) => void,
  ) => () => void;
  session.on = ((ev: keyof SessionEvents, fn: (...args: never[]) => void) => {
    const unsubscribe = baseOn(ev, fn);
    if (ev === 'closed') (fn as (reason: string) => void)('now');
    return unsubscribe;
  }) as Session['on'];
  vi.mocked(createRoom).mockResolvedValueOnce(session);
  menu
    .querySelector<HTMLFormElement>('form.mpCard')
    ?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  await vi.waitFor(() => expect(menu.textContent).toContain('CREATE ROOM'));
  clickButton(menu, 'BACK');
  expect(hooks.override?.()).toBe(false);
});

it('ignores lobby updates when the match overlays were never built', async () => {
  const { session, events } = makeSession({ code: 'ABRT' });
  const menu = await enterOnlineLobby(session);
  const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  const clear = vi.spyOn(window, 'clearInterval').mockImplementationOnce(() => {
    throw new Error('stop');
  });
  clickButton(menu, 'START MATCH');
  clear.mockRestore();
  quiet.mockRestore();
  expect(hooks.override?.()).toBe(true);
  events.emit('lobby', session.lobby);
  clickButton(menu, 'QUIT GAME');
  expect(hooks.override?.()).toBe(false);
});

it('ignores scoreboard rendering when the session ends mid-update', async () => {
  const { session, events } = makeSession({ code: 'SB01' });
  const menu = await enterOnlineLobby(session);
  Object.defineProperty(document.body, 'requestPointerLock', {
    configurable: true,
    value: vi.fn(async () => undefined),
  });
  clickButton(menu, 'START MATCH');
  const scoreboard = document.querySelector<HTMLElement>('.mpScoreboard')!;
  Object.defineProperty(scoreboard, 'hidden', {
    configurable: true,
    get() {
      events.emit('closed', 'bye');
      return false;
    },
    set() {
      /* ignore writes */
    },
  });
  events.emit('lobby', session.lobby);
  expect(hooks.override?.()).toBe(true);
  clickButton(menu, 'BACK');
  expect(hooks.override?.()).toBe(false);
});

it('ignores status updates from a stale form once inside the lobby', async () => {
  const menu = resetMenu();
  menu.querySelector<HTMLButtonElement>('[data-mp="internet"]')?.click();
  const form = menu.querySelector<HTMLFormElement>('form.mpCard')!;
  const { session } = makeSession({ code: 'STAT' });
  vi.mocked(createRoom).mockResolvedValueOnce(session);
  form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  await vi.waitFor(() => expect(menu.textContent).toContain('Host Room'));

  vi.mocked(createRoom).mockRejectedValueOnce(new Error('Nope'));
  expect(() =>
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })),
  ).not.toThrow();
  await Promise.resolve();
  await Promise.resolve();
  clickButton(menu, 'LEAVE');
  expect(menu.textContent).toContain('CREATE ROOM');
});

function pickGameMode(menu: HTMLElement, name: string): void {
  const dialogProto = HTMLDialogElement.prototype as unknown as Record<string, unknown>;
  dialogProto['showModal'] ??= () => undefined;
  dialogProto['close'] ??= () => undefined;
  const picker = Array.from(menu.querySelectorAll('choice-picker')).find(
    (p) => p.querySelector('dialog')?.getAttribute('aria-label') === 'GAME MODE',
  )!;
  Array.from(picker.querySelectorAll<HTMLButtonElement>('.choiceOption'))
    .find((b) => b.querySelector('.choiceName')?.textContent === name)
    ?.click();
}

it('picks a game mode, adapts the score field and sends the mode in the room config', async () => {
  const menu = resetMenu();
  menu.querySelector<HTMLButtonElement>('[data-mp="internet"]')?.click();
  expect(menu.textContent).toContain('Team Deathmatch');
  const scoreField = menu.querySelector<HTMLElement>('.mpScoreField')!;
  const scoreIn = scoreField.querySelector<HTMLInputElement>('input')!;
  const roundsHint = menu.querySelector<HTMLElement>('.mpRoundsHint')!;
  expect(scoreField.querySelector('.mpLabel')?.textContent).toBe('TEAM KILLS');
  expect(scoreIn.value).toBe('30');
  expect(roundsHint.hidden).toBe(true);

  pickGameMode(menu, 'Free For All');
  expect(scoreField.querySelector('.mpLabel')?.textContent).toBe('KILLS TO WIN');
  expect(scoreIn.value).toBe('20');
  const form = menu.querySelector<HTMLFormElement>('form.mpCard')!;
  vi.mocked(createRoom).mockRejectedValueOnce(new Error('Unavailable'));
  form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  await vi.waitFor(() => expect(menu.querySelector('.mpStatus')?.textContent).toBe('Unavailable'));
  expect(createRoom).toHaveBeenLastCalledWith(
    'internet',
    expect.any(String),
    expect.objectContaining({ mode: 'ffa', maxScore: 20 }),
  );

  pickGameMode(menu, 'Search & Destroy');
  expect(scoreField.hidden).toBe(true);
  expect(roundsHint.hidden).toBe(false);
  expect(roundsHint.textContent).toBe('Best of 5 rounds');
  vi.mocked(createRoom).mockRejectedValueOnce(new Error('Unavailable again'));
  form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  await vi.waitFor(() =>
    expect(menu.querySelector('.mpStatus')?.textContent).toBe('Unavailable again'),
  );
  expect(createRoom).toHaveBeenLastCalledWith(
    'internet',
    expect.any(String),
    expect.objectContaining({ mode: 'bomb' }),
  );
  expect(localStorage.getItem('fps.mpGameMode')).toBe('bomb');

  // a custom score survives a mode switch
  pickGameMode(menu, 'Team Deathmatch');
  scoreIn.value = '44';
  pickGameMode(menu, 'Free For All');
  expect(scoreIn.value).toBe('44');
  pickGameMode(menu, 'Team Deathmatch');
  expect(scoreField.hidden).toBe(false);
});

it('shows the mode in LAN room rows', async () => {
  const menu = resetMenu();
  vi.mocked(listRooms).mockResolvedValueOnce([
    {
      code: 'BOMB',
      name: 'Bomb Room',
      players: 2,
      maxPlayers: 8,
      maxScore: 30,
      mode: 'bomb',
      map: 'foundry',
      camera: 'free',
      phase: 'lobby',
    },
  ]);
  menu.querySelector<HTMLButtonElement>('[data-mp="lan"]')?.click();
  await vi.waitFor(() => expect(menu.querySelectorAll('.mpRoom')).toHaveLength(1));
  const meta = menu.querySelector('.mpRoomMeta')?.textContent ?? '';
  expect(meta).toContain('Search & Destroy');
  expect(meta).toContain('best of 5');
  clickButton(menu, 'BACK');
});

it('lets a free for all start with two players on the same team', () => {
  const players = [
    { id: 'a', name: 'A', team: 0 as const, kills: 0, deaths: 0, alive: true },
    { id: 'b', name: 'B', team: 0 as const, kills: 0, deaths: 0, alive: true },
  ];
  const config = {
    name: 'R',
    mode: 'ffa' as const,
    maxScore: 20,
    maxPlayers: 8,
    map: 'foundry' as const,
    camera: 'free' as const,
  };
  const lobby = { config, players, scores: [0, 0] as [number, number], phase: 'lobby' as const };
  expect(canStart(lobby)).toBe(true);
  expect(canStart({ ...lobby, players: [players[0]!] })).toBe(false);
  expect(canStart({ ...lobby, config: { ...config, mode: 'tdm' } })).toBe(false);
  expect(canStart({ ...lobby, config: { ...config, mode: 'bomb' } })).toBe(false);
});

it('runs a free for all lobby, ranked scoreboard and winner screen', async () => {
  const { session, events } = makeSession({
    code: 'FFA1',
    lobby: {
      config: {
        name: 'FFA Room',
        mode: 'ffa',
        maxScore: 6,
        maxPlayers: 4,
        map: 'foundry',
        camera: 'free',
      },
      players: [
        { id: 'tfps-WXYZ', name: 'Host', team: 0, kills: 0, deaths: 0, alive: true },
        { id: 'p2', name: 'Rival', team: 0, kills: 0, deaths: 0, alive: true },
      ],
      scores: [0, 0],
      phase: 'lobby',
    },
  });
  const menu = await enterOnlineLobby(session);
  expect(menu.textContent).toContain('first to 6 kills wins');
  expect(menu.textContent).toContain('PLAYERS');
  expect(menu.querySelectorAll('.mpBtn.team')).toHaveLength(0);
  const start = Array.from(menu.querySelectorAll<HTMLButtonElement>('button')).find(
    (button) => button.textContent === 'START MATCH',
  )!;
  expect(start.disabled).toBe(false);

  Object.defineProperty(document.body, 'requestPointerLock', {
    configurable: true,
    value: vi.fn(async () => undefined),
  });
  start.click();
  session.lobby.players = [
    { id: 'tfps-WXYZ', name: 'Host', team: 0, kills: 2, deaths: 1, alive: true },
    { id: 'p2', name: 'Rival', team: 0, kills: 5, deaths: 0, alive: true },
  ];
  events.emit('lobby', session.lobby);
  const hudText = document.querySelector<RoundHudElement>('round-hud')?.text ?? '';
  expect(hudText).toContain('YOU 2');
  expect(hudText).toContain('LEADER Rival 5');
  expect(hudText).toContain('2ND OF 2');

  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab' }));
  const board = document.querySelector<HTMLElement>('.mpScoreboard')!;
  expect(board.querySelectorAll('.mpSbTeam')).toHaveLength(1);
  const rows = Array.from(board.querySelectorAll('.mpSbRow:not(.head) .mpSbName')).map(
    (n) => n.textContent,
  );
  expect(rows).toEqual(['Rival', 'Host']);
  document.dispatchEvent(new KeyboardEvent('keyup', { key: 'Tab' }));

  window.dispatchEvent(
    new CustomEvent('mp:end', { detail: { winner: 0, scores: [0, 0], winnerId: 'p2' } }),
  );
  const end = document.querySelector<HTMLElement>('.mpEnd')!;
  expect(end.textContent).toContain('RIVAL WINS');
  expect(end.textContent).toContain('YOU PLACED 2ND');
  clickButton(end, 'LEAVE');
});

it('shows VICTORY to the free for all winner', async () => {
  const { session } = makeSession({
    code: 'FFA2',
    lobby: {
      config: {
        name: 'FFA Win',
        mode: 'ffa',
        maxScore: 6,
        maxPlayers: 4,
        map: 'foundry',
        camera: 'free',
      },
      players: [
        { id: 'tfps-WXYZ', name: 'Host', team: 0, kills: 6, deaths: 0, alive: true },
        { id: 'p2', name: 'Rival', team: 0, kills: 1, deaths: 3, alive: true },
      ],
      scores: [0, 0],
      phase: 'lobby',
    },
  });
  const menu = await enterOnlineLobby(session);
  clickButton(menu, 'START MATCH');
  window.dispatchEvent(
    new CustomEvent('mp:end', { detail: { winner: 0, scores: [0, 0], winnerId: 'tfps-WXYZ' } }),
  );
  const end = document.querySelector<HTMLElement>('.mpEnd')!;
  expect(end.querySelector('.mpBanner')?.textContent).toBe('VICTORY');
  expect(end.textContent).toContain('YOU PLACED 1ST');
  clickButton(end, 'LEAVE');
});

it('runs a bomb lobby with round feed lines and a round-win end screen', async () => {
  const { session } = makeSession({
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
        { id: 'tfps-WXYZ', name: 'Host', team: 0, kills: 0, deaths: 0, alive: true },
        { id: 'blue-1', name: 'Blue', team: 1, kills: 0, deaths: 0, alive: true },
      ],
      scores: [0, 0],
      phase: 'lobby',
    },
  });
  const menu = await enterOnlineLobby(session);
  expect(menu.textContent).toContain('Best of 5 · attackers plant, defenders defuse');
  expect(menu.querySelectorAll('.mpBtn.team')).toHaveLength(2);
  clickButton(menu, 'START MATCH');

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
  window.dispatchEvent(new CustomEvent('mp:round', { detail: { round, prevPhase: 'live' } }));
  window.dispatchEvent(
    new CustomEvent('mp:round', {
      detail: {
        round: { ...round, phase: 'post', winner: 0, reason: 'detonated' },
        prevPhase: 'planted',
      },
    }),
  );
  window.dispatchEvent(
    new CustomEvent('mp:round', {
      detail: { round: { ...round, round: 2, attackers: 1, phase: 'pre' }, prevPhase: 'post' },
    }),
  );
  window.dispatchEvent(
    new CustomEvent('mp:round', {
      detail: { round: { ...round, round: 2, phase: 'live' }, prevPhase: 'pre' },
    }),
  );
  const feed = document.querySelector('.mpFeed')?.textContent ?? '';
  expect(feed).toContain('BOMB PLANTED AT A');
  expect(feed).toContain('RED wins round 1 · Bomb detonated');
  expect(feed).toContain('ROUND 2 · YOU DEFEND');

  window.dispatchEvent(new CustomEvent('mp:end', { detail: { winner: 0, scores: [3, 1] } }));
  const end = document.querySelector<HTMLElement>('.mpEnd')!;
  expect(end.textContent).toContain('RED TEAM WINS');
  expect(end.textContent).toContain('ROUNDS');
  expect(end.textContent).toContain('RED 3');
  clickButton(end, 'LEAVE');
});

it('generates a fallback player name when storage is empty', async () => {
  localStorage.clear();
  document.body.innerHTML = '<div id="msg"></div><div id="hud"></div>';
  vi.resetModules();
  await import('./multiplayer.ts');
  expect(hooks.override?.()).toBe(false);
});
