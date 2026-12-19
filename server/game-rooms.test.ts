import { afterEach, expect, it } from 'vitest';
import { GameRooms, type GameSocket } from './game-rooms.ts';

class Socket implements GameSocket {
  messages: Array<Record<string, unknown>> = [];
  send(data: string): void {
    this.messages.push(JSON.parse(data) as Record<string, unknown>);
  }
  close(): void {}
  request(rooms: GameRooms, message: object): void {
    rooms.message(this, JSON.stringify(message));
  }
}
const rooms = new GameRooms();
afterEach(() => rooms.stop());
const config = {
  name: 'Test',
  mode: 'tdm',
  maxScore: 10,
  maxPlayers: 4,
  map: 'foundry',
  camera: 'free',
  visibility: 'public',
};

it('transfers ownership before the refreshed lobby and protects commands', () => {
  const a = new Socket();
  const b = new Socket();
  a.request(rooms, { type: 'create', mode: 'lan', name: 'A', voiceId: 'player-a', config });
  const code = a.messages[0]?.code;
  b.request(rooms, { type: 'join', mode: 'lan', name: 'B', voiceId: 'player-b', code });
  expect(b.messages[0]).toMatchObject({ type: 'joined', id: 'player-b', ownerId: 'player-a' });
  expect(rooms.listings('lan')[0]?.players).toBe(2);
  b.request(rooms, { type: 'command', command: 'addBot', team: 0 });
  expect(b.messages.at(-1)).toMatchObject({ type: 'error' });
  b.messages = [];
  rooms.close(a);
  expect(b.messages[0]).toEqual({ type: 'owner', ownerId: 'player-b' });
  expect(b.messages[1]).toMatchObject({ type: 'game', message: { t: 'lobby' } });
  b.request(rooms, { type: 'command', command: 'addBot', team: 0 });
  expect(rooms.listings('lan')[0]?.players).toBe(2);
  rooms.close(b);
  expect(rooms.listings('lan')).toEqual([]);
});

it('rejects duplicate and invalid player identities without relying on voice signalling', () => {
  const a = new Socket();
  const b = new Socket();
  a.request(rooms, { type: 'create', mode: 'internet', name: 'A', voiceId: 'unique', config });
  b.request(rooms, {
    type: 'join',
    mode: 'internet',
    name: 'B',
    voiceId: 'unique',
    code: a.messages[0]?.code,
  });
  expect(b.messages.at(-1)).toMatchObject({ type: 'error' });
  b.request(rooms, {
    type: 'join',
    mode: 'internet',
    name: 'B',
    voiceId: 'bot-1',
    code: a.messages[0]?.code,
  });
  expect(b.messages.at(-1)).toMatchObject({ type: 'error' });
});

it('ignores a non-owner embedded return-to-lobby request', () => {
  const a = new Socket();
  const b = new Socket();
  a.request(rooms, { type: 'create', mode: 'lan', name: 'A', voiceId: 'owner', config });
  b.request(rooms, {
    type: 'join',
    mode: 'lan',
    name: 'B',
    voiceId: 'guest',
    code: a.messages[0]?.code,
  });
  b.request(rooms, { type: 'game', message: { t: 'ready', ready: true } });
  a.request(rooms, { type: 'command', command: 'startMatch' });
  expect(rooms.listings('lan')[0]?.phase).toBe('playing');
  b.request(rooms, { type: 'game', message: { t: 'returnToLobby' } });
  expect(rooms.listings('lan')[0]?.phase).toBe('playing');
  rooms.close(a);
  b.request(rooms, { type: 'game', message: { t: 'returnToLobby' } });
  expect(rooms.listings('lan')[0]?.phase).toBe('lobby');
});
