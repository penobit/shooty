// Quick match: find a public room to join on this server, or create one others can find.
// Polls the room directory (listRooms), tries the best candidates in order, and after
// SEARCH_CREATE_AFTER_MS without a joinable room hosts a public room from `fallback`.
import type { GameMode, NetMode, RoomConfig, RoomListing, Session } from './protocol.ts';

export interface QuickMatchPrefs {
  mode: GameMode | 'any';
}

export type MatchmakingStatus =
  | { phase: 'searching'; elapsedMs: number; roomsSeen: number }
  | { phase: 'joining'; room: RoomListing }
  | { phase: 'creating' };

export interface MatchSearch {
  cancel(): void;
  /** Resolves with the joined/created session; rejects on error or cancel. */
  done: Promise<Session>;
}

/** Room directory poll interval while searching. */
export const SEARCH_POLL_MS = 1500;
/** Searching this long without a joinable room creates a public room instead. */
export const SEARCH_CREATE_AFTER_MS = 8000;

type TimerHandle = ReturnType<typeof setTimeout>;

/** Injectable dependencies (tests); defaults use js/net/session.ts and the global timers. */
export interface MatchmakingDeps {
  listRooms(net: NetMode): Promise<RoomListing[]>;
  joinRoom(net: NetMode, playerName: string, code: string): Promise<Session>;
  createRoom(net: NetMode, playerName: string, config: RoomConfig): Promise<Session>;
  now(): number;
  setTimeout(fn: () => void, ms: number): TimerHandle;
  clearTimeout(handle: TimerHandle): void;
}

const defaultDeps: MatchmakingDeps = {
  listRooms: async (net) => (await import('./matchmaking-session.ts')).listRooms(net),
  joinRoom: async (net, name, code) =>
    (await import('./matchmaking-session.ts')).joinRoom(net, name, code),
  createRoom: async (net, name, config) =>
    (await import('./matchmaking-session.ts')).createRoom(net, name, config),
  now: () => Date.now(),
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (handle) => clearTimeout(handle),
};

/**
 * Joinable rooms in preference order: public, not full, lobby/playing, matching the mode
 * preference. Rooms still in the lobby come first, then the fullest rooms.
 */
export function rankRooms(rooms: readonly RoomListing[], prefs: QuickMatchPrefs): RoomListing[] {
  return rooms
    .filter(
      (r) =>
        (r.visibility === undefined || r.visibility === 'public') &&
        r.players < r.maxPlayers &&
        (r.phase === 'lobby' || r.phase === 'playing') &&
        (prefs.mode === 'any' || r.mode === prefs.mode),
    )
    .sort((a, b) => {
      const phase = (a.phase === 'lobby' ? 0 : 1) - (b.phase === 'lobby' ? 0 : 1);
      return phase !== 0 ? phase : b.players - a.players;
    });
}

export function findMatch(
  net: NetMode,
  playerName: string,
  prefs: QuickMatchPrefs,
  fallback: RoomConfig,
  onStatus: (s: MatchmakingStatus) => void,
  deps: Partial<MatchmakingDeps> = {},
): MatchSearch {
  const d: MatchmakingDeps = { ...defaultDeps, ...deps };
  const startedAt = d.now();
  let timer: TimerHandle | null = null;
  let finished = false;
  let resolveDone: (s: Session) => void = () => undefined;
  let rejectDone: (e: Error) => void = () => undefined;
  const done = new Promise<Session>((resolve, reject) => {
    resolveDone = resolve;
    rejectDone = reject;
  });

  const status = (s: MatchmakingStatus): void => {
    if (finished) return;
    try {
      onStatus(s);
    } catch (e) {
      console.error('[matchmaking] status listener failed', e);
    }
  };

  /** Hands the session to the caller, or leaves it when the search was cancelled meanwhile. */
  const settle = (session: Session): void => {
    if (finished) {
      session.leave();
      return;
    }
    finished = true;
    resolveDone(session);
  };

  const fail = (e: unknown): void => {
    if (finished) return;
    finished = true;
    rejectDone(e instanceof Error ? e : new Error('Matchmaking failed'));
  };

  const poll = async (): Promise<void> => {
    timer = null;
    if (finished) return;
    let roomsSeen = 0;
    for (const roomNet of ['lan', 'internet'] as const) {
      if (finished) return;
      let rooms: RoomListing[] = [];
      try {
        rooms = await d.listRooms(roomNet);
      } catch {
        // Continue with the other category if this directory request fails.
      }
      if (finished) return;
      roomsSeen += rooms.length;
      status({ phase: 'searching', elapsedMs: d.now() - startedAt, roomsSeen });
      for (const room of rankRooms(rooms, prefs)) {
        if (finished) return;
        status({ phase: 'joining', room });
        try {
          settle(await d.joinRoom(roomNet, playerName, room.code));
          return;
        } catch {
          // Full, started, or unreachable: try the next candidate.
        }
      }
    }
    if (finished) return;

    if (d.now() - startedAt >= SEARCH_CREATE_AFTER_MS) {
      status({ phase: 'creating' });
      const config: RoomConfig = {
        ...fallback,
        mode: prefs.mode === 'any' ? fallback.mode : prefs.mode,
        visibility: 'public',
      };
      try {
        settle(await d.createRoom(net, playerName, config));
      } catch (e) {
        fail(e);
      }
      return;
    }
    timer = d.setTimeout(() => void poll(), SEARCH_POLL_MS);
  };

  void poll();

  return {
    done,
    cancel(): void {
      if (timer !== null) d.clearTimeout(timer);
      timer = null;
      fail(new Error('cancelled'));
    },
  };
}
