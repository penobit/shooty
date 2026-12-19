import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  findMatch,
  rankRooms,
  SEARCH_CREATE_AFTER_MS,
  SEARCH_POLL_MS,
  type MatchmakingDeps,
  type MatchmakingStatus,
} from './matchmaking.ts';
import type { RoomConfig, RoomListing, Session } from './protocol.ts';

function room(code: string, over: Partial<RoomListing> = {}): RoomListing {
  return {
    code,
    name: code,
    players: 1,
    maxPlayers: 8,
    maxScore: 30,
    mode: 'tdm',
    map: 'foundry',
    camera: 'free',
    phase: 'lobby',
    net: 'internet',
    visibility: 'public',
    ...over,
  };
}

function fakeSession(code: string): Session & { leave: ReturnType<typeof vi.fn> } {
  return { code, leave: vi.fn() } as unknown as Session & { leave: ReturnType<typeof vi.fn> };
}

const fallback: RoomConfig = {
  name: 'Quick match',
  mode: 'tdm',
  maxScore: 30,
  maxPlayers: 8,
  map: 'foundry',
  camera: 'free',
  visibility: 'private',
};

function deps(over: Partial<MatchmakingDeps> = {}): Partial<MatchmakingDeps> {
  return {
    listRooms: vi.fn(async () => []),
    joinRoom: vi.fn(async (_n, _p, code: string) => fakeSession(code)),
    createRoom: vi.fn(async () => fakeSession('HOST')),
    now: () => Date.now(),
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    clearTimeout: (h) => clearTimeout(h),
    ...over,
  };
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('rankRooms', () => {
  it('keeps joinable public rooms of the wanted mode, lobby first then fullest', () => {
    const rooms = [
      room('PLAY', { phase: 'playing', players: 6 }),
      room('FEW', { players: 1 }),
      room('MANY', { players: 5 }),
      room('FULL', { players: 8 }),
      room('PRIV', { visibility: 'private' }),
      room('DONE', { phase: 'ended' }),
      room('FFA', { mode: 'ffa', players: 7 }),
    ];
    expect(rankRooms(rooms, { mode: 'tdm' }).map((r) => r.code)).toEqual(['MANY', 'FEW', 'PLAY']);
    expect(rankRooms(rooms, { mode: 'any' }).map((r) => r.code)).toEqual([
      'FFA',
      'MANY',
      'FEW',
      'PLAY',
    ]);
  });
});

describe('findMatch', () => {
  it.each(['lan', 'internet'] as const)(
    'prioritizes LAN rooms regardless of selected %s mode',
    async (selected) => {
      const listRooms = vi.fn(async (net: 'lan' | 'internet') => [
        room(net === 'lan' ? 'LOCAL' : 'ONLINE', { net }),
      ]);
      const joinRoom = vi.fn(async (_net: 'lan' | 'internet', _name: string, code: string) =>
        fakeSession(code),
      );
      const search = findMatch(
        selected,
        'Me',
        { mode: 'any' },
        fallback,
        () => undefined,
        deps({ listRooms, joinRoom }),
      );
      expect((await search.done).code).toBe('LOCAL');
      expect(joinRoom).toHaveBeenCalledWith('lan', 'Me', 'LOCAL');
      expect(listRooms).not.toHaveBeenCalledWith('internet');
    },
  );

  it('tries online rooms after LAN candidates fail', async () => {
    const listRooms = vi.fn(async (net: 'lan' | 'internet') => [
      room(net === 'lan' ? 'LOCAL' : 'ONLINE', { net }),
    ]);
    const joinRoom = vi.fn(async (net: 'lan' | 'internet', _name: string, code: string) => {
      if (net === 'lan') throw new Error('Room unavailable');
      return fakeSession(code);
    });
    const search = findMatch(
      'lan',
      'Me',
      { mode: 'any' },
      fallback,
      () => undefined,
      deps({ listRooms, joinRoom }),
    );
    expect((await search.done).code).toBe('ONLINE');
    expect(joinRoom.mock.calls.map(([net]) => net)).toEqual(['lan', 'internet']);
  });

  it('joins the best room and reports progress', async () => {
    const d = deps({
      listRooms: vi.fn(async (net) =>
        net === 'lan'
          ? [room('AAAA', { net: 'lan' }), room('BBBB', { net: 'lan', players: 3 })]
          : [],
      ),
    });
    const statuses: MatchmakingStatus[] = [];
    const search = findMatch(
      'internet',
      'Me',
      { mode: 'any' },
      fallback,
      (s) => statuses.push(s),
      d,
    );
    const session = await search.done;
    expect(session.code).toBe('BBBB');
    expect(d.listRooms).toHaveBeenCalledWith('lan');
    expect(d.joinRoom).toHaveBeenCalledWith('lan', 'Me', 'BBBB');
    expect(statuses[0]).toEqual({ phase: 'searching', elapsedMs: 0, roomsSeen: 2 });
    expect(statuses[1]).toMatchObject({ phase: 'joining', room: { code: 'BBBB' } });
  });

  it('falls through to the next candidate when a join fails', async () => {
    const joinRoom = vi.fn(async (_n: unknown, _p: unknown, code: string) => {
      if (code === 'BBBB') throw new Error('Room is full');
      return fakeSession(code);
    });
    const d = deps({
      listRooms: vi.fn(async () => [room('AAAA'), room('BBBB', { players: 3 })]),
      joinRoom,
    });
    const search = findMatch('lan', 'Me', { mode: 'tdm' }, fallback, () => undefined, d);
    expect((await search.done).code).toBe('AAAA');
    expect(joinRoom.mock.calls.map((c) => c[2])).toEqual(['BBBB', 'AAAA']);
  });

  it('retries a room on the next poll after a transient join failure', async () => {
    const joinRoom = vi
      .fn()
      .mockRejectedValueOnce(new Error('temporary connection failure'))
      .mockResolvedValueOnce(fakeSession('AAAA'));
    const createRoom = vi.fn(async () => fakeSession('HOST'));
    const search = findMatch(
      'lan',
      'Me',
      { mode: 'tdm' },
      fallback,
      () => undefined,
      deps({
        listRooms: vi.fn(async (net) => (net === 'lan' ? [room('AAAA', { net: 'lan' })] : [])),
        joinRoom,
        createRoom,
      }),
    );
    await vi.advanceTimersByTimeAsync(SEARCH_POLL_MS);
    expect((await search.done).code).toBe('AAAA');
    expect(joinRoom).toHaveBeenCalledTimes(2);
    expect(createRoom).not.toHaveBeenCalled();
  });

  it('polls, then creates a public room of the preferred mode after the timeout', async () => {
    const listRooms = vi.fn(async (net) =>
      net === 'lan' ? [room('FFA1', { net: 'lan', mode: 'ffa' })] : [],
    );
    const createRoom = vi.fn(async () => fakeSession('HOST'));
    const statuses: MatchmakingStatus[] = [];
    const search = findMatch(
      'internet',
      'Me',
      { mode: 'bomb' },
      fallback,
      (s) => statuses.push(s),
      deps({ listRooms, createRoom }),
    );
    await vi.advanceTimersByTimeAsync(SEARCH_POLL_MS);
    expect(listRooms).toHaveBeenCalledTimes(4);
    expect(statuses[2]).toEqual({
      phase: 'searching',
      elapsedMs: SEARCH_POLL_MS,
      roomsSeen: 1,
    });
    await vi.advanceTimersByTimeAsync(SEARCH_CREATE_AFTER_MS);
    const session = await search.done;
    expect(session.code).toBe('HOST');
    expect(statuses.at(-1)).toEqual({ phase: 'creating' });
    expect(createRoom).toHaveBeenCalledWith('internet', 'Me', {
      ...fallback,
      mode: 'bomb',
      visibility: 'public',
    });
  });

  it('keeps searching when the directory fails and rejects when creating fails', async () => {
    const d = deps({
      listRooms: vi.fn(async () => {
        throw new Error('offline');
      }),
      createRoom: vi.fn(async () => {
        throw new Error('Could not create room');
      }),
    });
    const search = findMatch('lan', 'Me', { mode: 'any' }, fallback, () => undefined, d);
    const result = expect(search.done).rejects.toThrow('Could not create room');
    await vi.advanceTimersByTimeAsync(SEARCH_CREATE_AFTER_MS + SEARCH_POLL_MS);
    await result;
  });

  it('cancel stops polling and rejects', async () => {
    const listRooms = vi.fn(async () => []);
    const search = findMatch(
      'lan',
      'Me',
      { mode: 'any' },
      fallback,
      () => undefined,
      deps({ listRooms }),
    );
    const result = expect(search.done).rejects.toThrow('cancelled');
    await vi.advanceTimersByTimeAsync(0);
    search.cancel();
    await result;
    await vi.advanceTimersByTimeAsync(SEARCH_CREATE_AFTER_MS * 2);
    expect(listRooms).toHaveBeenCalledTimes(2);
    search.cancel(); // idempotent
  });

  it('leaves a session that arrives after cancel', async () => {
    let release: (s: Session) => void = () => undefined;
    const late = fakeSession('LATE');
    const joinRoom = vi.fn(
      () =>
        new Promise<Session>((resolve) => {
          release = resolve;
        }),
    );
    const statuses: MatchmakingStatus[] = [];
    const search = findMatch(
      'internet',
      'Me',
      { mode: 'any' },
      fallback,
      (s) => statuses.push(s),
      deps({ listRooms: vi.fn(async () => [room('LATE')]), joinRoom }),
    );
    const result = expect(search.done).rejects.toThrow('cancelled');
    await vi.advanceTimersByTimeAsync(0);
    expect(joinRoom).toHaveBeenCalled();
    search.cancel();
    const count = statuses.length;
    release(late);
    await vi.advanceTimersByTimeAsync(0);
    await result;
    expect(late.leave).toHaveBeenCalledOnce();
    expect(statuses.length).toBe(count);
  });
});
