// @vitest-environment jsdom
import { EventEmitter } from 'node:events';
import type Peer from 'peerjs';
import type { DataConnection } from 'peerjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  NET_TIMEOUT_MS,
  NetError,
  createPeer,
  describePeerError,
  peerOptions,
  waitConnOpen,
  waitPeerOpen,
} from './transport.ts';

const peerCtor = vi.hoisted(() => vi.fn());
vi.mock('peerjs', () => ({ default: peerCtor }));

class FakePeer extends EventEmitter {
  open = false;
  id = 'room-1';
}

class FakeConnection extends EventEmitter {
  open = false;
}

const asPeer = (peer: FakePeer): Peer => peer as unknown as Peer;
const asConnection = (connection: FakeConnection): DataConnection =>
  connection as unknown as DataConnection;

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe('peer transport', () => {
  it('uses the page server for signalling and no external ICE servers in both modes', () => {
    expect(peerOptions('internet')).toEqual(peerOptions('lan'));
    expect(peerOptions('internet')).toMatchObject({
      host: 'localhost',
      path: '/net',
      secure: false,
      config: { iceServers: [] },
    });
    expect(NET_TIMEOUT_MS).toBe(10000);
  });

  it.each([
    ['peer-unavailable', 'Room not found'],
    ['unavailable-id', 'Room code already in use'],
    ['network', 'Cannot reach the signalling server'],
    ['server-error', 'Cannot reach the signalling server'],
    ['socket-error', 'Cannot reach the signalling server'],
    ['socket-closed', 'Cannot reach the signalling server'],
    ['browser-incompatible', 'Browser does not support WebRTC'],
  ])('describes %s errors', (kind, message) => {
    expect(describePeerError({ type: kind })).toMatchObject({ kind, message, name: 'NetError' });
  });

  it('derives the signalling port from an explicit port or protocol', () => {
    vi.stubGlobal('location', { port: '8443', protocol: 'http:', hostname: 'example' });
    expect(peerOptions('internet')).toMatchObject({ port: 8443, secure: false });
    vi.stubGlobal('location', { port: '', protocol: 'https:', hostname: 'example' });
    expect(peerOptions('internet')).toMatchObject({ port: 443, secure: true });
    vi.stubGlobal('location', { port: '', protocol: 'http:', hostname: 'example' });
    expect(peerOptions('lan')).toMatchObject({ port: 80, secure: false });
  });

  it('preserves unknown error messages', () => {
    expect(describePeerError(new Error('Oops'))).toMatchObject({
      kind: 'unknown',
      message: 'Oops',
    });
    expect(describePeerError({ type: 42 })).toMatchObject({
      kind: 'unknown',
      message: 'Connection error',
    });
    expect(describePeerError(null)).toMatchObject({
      kind: 'unknown',
      message: 'Connection error',
    });
    expect(new NetError('Bad', 'closed')).toBeInstanceOf(Error);
  });

  it('creates peers with mode options and an optional room id', async () => {
    await createPeer('internet');
    expect(peerCtor).toHaveBeenCalledWith(
      expect.objectContaining({ path: '/net', config: { iceServers: [] } }),
    );
    await createPeer('lan', 'tfps-ABCD');
    expect(peerCtor).toHaveBeenCalledWith(
      'tfps-ABCD',
      expect.objectContaining({ path: '/net', config: { iceServers: [] } }),
    );
  });

  it('waits for peer registration and removes listeners', async () => {
    const peer = new FakePeer();
    const pending = waitPeerOpen(asPeer(peer));
    peer.emit('open', 'assigned');
    await expect(pending).resolves.toBe('assigned');
    expect(peer.listenerCount('open')).toBe(0);
    expect(peer.listenerCount('error')).toBe(0);
    peer.open = true;
    await expect(waitPeerOpen(asPeer(peer))).resolves.toBe('room-1');

    peer.open = false;
    const withoutId = waitPeerOpen(asPeer(peer));
    peer.emit('open', undefined);
    await expect(withoutId).resolves.toBe('room-1');
  });

  it('rejects peer errors and timeouts', async () => {
    const peer = new FakePeer();
    const pending = waitPeerOpen(asPeer(peer));
    peer.emit('error', { type: 'peer-unavailable' });
    await expect(pending).rejects.toMatchObject({ kind: 'peer-unavailable' });
    vi.useFakeTimers();
    const timed = waitPeerOpen(asPeer(peer), 5);
    const assertion = expect(timed).rejects.toMatchObject({ kind: 'timeout' });
    await vi.advanceTimersByTimeAsync(5);
    await assertion;
  });

  it('waits for a connection and reports closes and peer errors', async () => {
    const peer = new FakePeer();
    const connection = new FakeConnection();
    const pending = waitConnOpen(asPeer(peer), asConnection(connection));
    connection.emit('open');
    await expect(pending).resolves.toBeUndefined();
    expect(connection.listenerCount('open')).toBe(0);
    connection.open = true;
    await expect(waitConnOpen(asPeer(peer), asConnection(connection))).resolves.toBeUndefined();
    connection.open = false;
    const closed = waitConnOpen(asPeer(peer), asConnection(connection));
    connection.emit('close');
    await expect(closed).rejects.toMatchObject({ kind: 'closed' });
    const errored = waitConnOpen(asPeer(peer), asConnection(connection));
    peer.emit('error', { type: 'network' });
    await expect(errored).rejects.toMatchObject({ kind: 'network' });
  });

  it('times out a connection that never opens', async () => {
    vi.useFakeTimers();
    const pending = waitConnOpen(asPeer(new FakePeer()), asConnection(new FakeConnection()), 5);
    const assertion = expect(pending).rejects.toMatchObject({ kind: 'timeout' });
    await vi.advanceTimersByTimeAsync(5);
    await assertion;
  });
});
