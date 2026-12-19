// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { LobbyState, PlayerInfo, RoomListing } from '../../net/protocol.ts';
import { formatClock, formatElapsed, goalText, modeOf, netLabel, errText } from './format.ts';
import { createMatchSearch } from './match-search.ts';
import { createRoomBrowser } from './room-browser.ts';
import {
  buildMatchCard,
  buildRoster,
  createLobbyStatus,
  hasPlayersToStart,
  lineupMembers,
  lobbyHeadline,
  teamCapacity,
} from './lobby-view.ts';

const loadout = { kit: 'assault', primary: 'ar', secondary: 'pistol' } as const;

function player(id: string, team: 0 | 1, extra: Partial<PlayerInfo> = {}): PlayerInfo {
  return { id, name: id.toUpperCase(), team, kills: 0, deaths: 0, alive: true, ...extra };
}

function lobby(players: PlayerInfo[], extra: Partial<LobbyState> = {}): LobbyState {
  return {
    config: {
      name: 'Room',
      mode: 'tdm',
      maxScore: 30,
      maxPlayers: 8,
      map: 'foundry',
      camera: 'free',
    },
    players,
    scores: [0, 0],
    phase: 'lobby',
    ...extra,
  };
}

const room = (code: string, players: number, extra: Partial<RoomListing> = {}): RoomListing => ({
  code,
  name: '<b>' + code + '</b>',
  players,
  maxPlayers: 4,
  maxScore: 10,
  mode: 'tdm',
  map: 'foundry',
  camera: 'free',
  phase: 'lobby',
  ...extra,
});

afterEach(() => {
  vi.useRealTimers();
  document.body.replaceChildren();
});

describe('format helpers', () => {
  it('formats clocks, labels and goals', () => {
    expect(formatClock(7000)).toBe('0:07');
    expect(formatClock(6100)).toBe('0:07');
    expect(formatClock(65_000, true)).toBe('01:05');
    expect(formatClock(-5)).toBe('0:00');
    expect(formatElapsed(1900)).toBe('00:01');
    expect(netLabel('lan')).toBe('LAN');
    expect(netLabel('internet')).toBe('ONLINE');
    expect(modeOf({ mode: 'nope' })).toBe('tdm');
    expect(modeOf({ mode: 'ffa' })).toBe('ffa');
    expect(goalText('ffa', 20)).toBe('FIRST TO 20 KILLS');
    expect(goalText('bomb', 20)).toBe('BEST OF 5 ROUNDS');
    expect(goalText('tdm', 30)).toBe('FIRST TEAM TO 30 KILLS');
    expect(errText(new Error('x'))).toBe('x');
    expect(errText('nope')).toBe('Something went wrong');
  });
});

describe('lobby view', () => {
  it('puts everyone on the stage, me first, with capacity per team', () => {
    const l = lobby([
      player('a', 1),
      player('tfps-CODE', 0, { ready: true }),
      player('me', 0, { loadout }),
    ]);
    const members = lineupMembers(l, 'me', 'CODE');
    expect(members.map((m) => [m.id, m.team])).toEqual([
      ['me', 0],
      ['a', 1],
      ['tfps-CODE', 0],
    ]);
    expect(members[0]).toMatchObject({ isMe: true, team: 0, loadout, ready: false });
    expect(members[2]).toMatchObject({ isHost: true, ready: true });
    expect(members[2]).not.toHaveProperty('loadout');
    expect(teamCapacity(l)).toBe(4);
    expect(teamCapacity({ ...l, config: { ...l.config, maxPlayers: 5 } })).toBe(3);

    const ffa = { ...l, config: { ...l.config, mode: 'ffa' as const } };
    expect(lineupMembers(ffa, 'me', 'CODE')).toHaveLength(3);
    expect(lineupMembers(ffa, 'me', 'CODE')[0]?.team).toBeNull();
    expect(teamCapacity(ffa)).toBe(8);
    // spectator / unknown me: everyone
    expect(lineupMembers(l, 'ghost', 'CODE')).toHaveLength(3);
  });

  it('picks the lobby headline', () => {
    expect(lobbyHeadline(lobby([player('a', 0)]), null)).toBe('WAITING FOR PLAYERS 1/8');
    expect(lobbyHeadline(lobby([player('a', 0), player('b', 0)]), null)).toBe(
      'WAITING FOR PLAYERS 2/8 · BOTH TEAMS NEED A PLAYER',
    );
    const two = lobby([player('a', 0, { ready: true }), player('b', 1)]);
    expect(hasPlayersToStart(two)).toBe(true);
    expect(lobbyHeadline(two, null)).toBe('WAITING FOR PLAYERS TO READY UP · 1/2 READY');
    two.players[1]!.ready = true;
    expect(lobbyHeadline(two, null)).toBe('ALL PLAYERS READY');
    expect(lobbyHeadline(two, 7000)).toBe('MATCH STARTING IN 0:07');
    expect(lobbyHeadline({ ...two, phase: 'playing' }, null)).toBe('MATCH IN PROGRESS');
    const ffa = lobby([player('a', 0), player('b', 0)]);
    ffa.config.mode = 'ffa';
    expect(hasPlayersToStart(ffa)).toBe(true);
  });

  it('counts the current owner as ready rather than the first player', () => {
    const l = lobby([player('former', 0), player('owner', 1)]);
    expect(lobbyHeadline(l, null, 'former', 'owner')).toBe('READY UP · 1/2 READY');
    expect(lobbyHeadline(l, null, 'owner', 'owner')).toBe(
      'WAITING FOR PLAYERS TO READY UP · 1/2 READY',
    );
    l.players[0]!.ready = true;
    expect(lobbyHeadline(l, null, 'owner', 'owner')).toBe('ALL PLAYERS READY');
  });

  it('ticks the countdown down locally between host updates', () => {
    vi.useFakeTimers();
    const status = createLobbyStatus();
    document.body.append(status);
    const l = lobby([player('a', 0, { ready: true }), player('b', 1, { ready: true })], {
      countdownMs: 7000,
    });
    status.update(l);
    expect(status.headline).toBe('MATCH STARTING IN 0:07');
    expect(status.classList.contains('counting')).toBe(true);
    vi.advanceTimersByTime(2000);
    expect(status.headline).toBe('MATCH STARTING IN 0:05');
    expect(status.querySelector<HTMLElement>('.mm-countdownBar > span')?.style.width).toBe('50%');
    status.update({ ...l, countdownMs: null });
    expect(status.headline).toBe('ALL PLAYERS READY');
    expect(status.countdownLeft()).toBeNull();
    status.remove();
    vi.advanceTimersByTime(1000); // timer stopped, nothing throws
  });

  it('builds the match card and both team rosters with textContent', () => {
    const onCopy = vi.fn();
    const l = lobby([
      player('tfps-CODE', 0, { ready: true, name: '<img src=x>' }),
      player('me', 1),
    ]);
    l.config.visibility = 'public';
    const card = buildMatchCard({ lobby: l, code: 'CODE', net: 'lan', onCopy });
    expect(card.textContent).toContain('TEAM DEATHMATCH'.slice(0, 4));
    expect(card.textContent).toContain('LAN · PUBLIC');
    expect(card.textContent).toContain('FIRST TEAM TO 30 KILLS');
    card.querySelector<HTMLButtonElement>('.mm-code')?.click();
    expect(onCopy).toHaveBeenCalled();
    expect(
      buildMatchCard({ lobby: lobby([]), code: 'X', net: 'internet', onCopy }).textContent,
    ).toContain('ONLINE · PRIVATE');

    const roster = buildRoster(l, 'me', 'CODE');
    expect(roster.querySelectorAll('.mm-rosterTeam')).toHaveLength(2);
    expect(roster.querySelector('img')).toBeNull();
    expect(roster.textContent).toContain('<img src=x>');
    expect(roster.querySelector('.mm-rosterRow.ready')?.textContent).toContain('HOST');
    expect(roster.querySelector('.mm-rosterRow.me')?.textContent).toContain('YOU');
    expect(roster.textContent).toContain('RED 1/4');

    const ffa = lobby([]);
    ffa.config.mode = 'ffa';
    const ffaRoster = buildRoster(ffa, 'me', 'CODE');
    expect(ffaRoster.querySelectorAll('.mm-rosterTeam')).toHaveLength(1);
    expect(ffaRoster.textContent).toContain('Waiting for players');
  });
});

describe('<mp-match-search>', () => {
  it('runs an elapsed timer while connected and keeps a short status log', () => {
    vi.useFakeTimers();
    const search = createMatchSearch();
    search.setChips(['ONLINE', 'TDM']);
    document.body.append(search);
    search.start();
    vi.advanceTimersByTime(65_000);
    expect(search.elapsedText).toBe('01:05');
    search.pushStatus('SEARCHING · 1 ROOM', 'searching');
    search.pushStatus('SEARCHING · 2 ROOMS', 'searching');
    expect(search.querySelectorAll('li')).toHaveLength(1);
    for (let i = 0; i < 7; i++) search.pushStatus('line ' + i);
    expect(search.querySelectorAll('li')).toHaveLength(5);
    expect(search.querySelectorAll('li.current')).toHaveLength(1);
    expect(search.querySelectorAll('.mm-chip')).toHaveLength(2);
    search.remove();
    vi.advanceTimersByTime(5000);
    expect(search.elapsedText).toBe('01:05');
  });
});

describe('<mp-room-browser>', () => {
  it('paginates rooms and keeps the selected page across refreshes', () => {
    const browser = createRoomBrowser({ load: async () => [], onJoin: vi.fn(), intervalMs: 1000 });
    document.body.append(browser);
    const rooms = Array.from({ length: 8 }, (_, i) => room(`ROOM${i}`, 1));
    browser.render(rooms);
    expect(browser.querySelectorAll('.mm-room')).toHaveLength(6);
    const buttons = browser.querySelectorAll<HTMLButtonElement>('.mm-roomPages button');
    expect(buttons[0]?.disabled).toBe(true);
    buttons[1]?.click();
    expect(browser.querySelectorAll('.mm-room')).toHaveLength(2);
    expect(browser.textContent).toContain('ROOM6');
    browser.render(rooms);
    expect(browser.textContent).toContain('2 / 2');
    browser.render(rooms.slice(0, 1));
    expect(browser.textContent).toContain('ROOM0');
    expect(browser.querySelector('.mm-roomPages')?.textContent).toBe('');
    browser.remove();
  });
  it('polls while connected, renders rooms safely and stops when removed', async () => {
    vi.useFakeTimers();
    const load = vi.fn(async () => [
      room('OPEN', 1),
      room('FULL', 4, { phase: 'playing', mode: 'bomb' }),
    ]);
    const onJoin = vi.fn();
    let busy = false;
    const browser = createRoomBrowser({ load, onJoin, intervalMs: 1000, isBusy: () => busy });
    document.body.append(browser);
    await vi.waitFor(() => expect(browser.querySelectorAll('.mm-room')).toHaveLength(2));
    expect(browser.polling).toBe(true);
    expect(browser.querySelector('b')).toBeNull();
    expect(browser.textContent).toContain('<b>OPEN</b>');
    expect(browser.textContent).toContain('IN LOBBY');
    expect(browser.textContent).toContain('BEST OF 5 ROUNDS');
    const buttons = browser.querySelectorAll<HTMLButtonElement>('.mm-room button');
    expect(buttons[1]?.disabled).toBe(true);
    expect(buttons[1]?.textContent).toBe('FULL');
    buttons[0]?.click();
    expect(onJoin).toHaveBeenCalledWith(expect.objectContaining({ code: 'OPEN' }));

    busy = true;
    await vi.advanceTimersByTimeAsync(1000);
    expect(load).toHaveBeenCalledTimes(1); // busy: poll skipped
    buttons[0]?.click();
    expect(onJoin).toHaveBeenCalledTimes(1);
    busy = false;

    load.mockRejectedValueOnce(new Error('offline'));
    await vi.advanceTimersByTimeAsync(1000);
    expect(browser.querySelector('.mm-empty.err')?.textContent).toBe('offline');
    load.mockResolvedValueOnce([]);
    await vi.advanceTimersByTimeAsync(1000);
    expect(browser.textContent).toContain('No servers found');

    browser.remove();
    expect(browser.polling).toBe(false);
    const calls = load.mock.calls.length;
    await vi.advanceTimersByTimeAsync(5000);
    expect(load).toHaveBeenCalledTimes(calls);
    await browser.refresh(); // detached refresh is a no-op
    expect(load).toHaveBeenCalledTimes(calls);
  });

  it('does nothing without a config', async () => {
    const browser = document.createElement('mp-room-browser') as ReturnType<
      typeof createRoomBrowser
    >;
    document.body.append(browser);
    expect(browser.polling).toBe(false);
    await browser.refresh();
  });
});
