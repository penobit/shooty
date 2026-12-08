// Thin wrapper over PeerJS with promise helpers and readable errors.
import type Peer from 'peerjs';
import type { DataConnection, PeerOptions } from 'peerjs';
import type { NetMode } from './protocol.ts';

export const NET_TIMEOUT_MS = 10000;

export function peerOptions(mode: NetMode): PeerOptions {
  if (mode === 'internet') return {};
  const port = Number(location.port) || (location.protocol === 'https:' ? 443 : 80);
  return {
    host: location.hostname,
    port,
    path: '/lan',
    secure: location.protocol === 'https:',
    config: { iceServers: [] },
  };
}

export async function createPeer(mode: NetMode, id?: string): Promise<Peer> {
  // PeerJS is only needed when a player actually joins or hosts a room. Loading it on
  // demand keeps its ~100 KB out of the initial solo-game download.
  const { default: PeerCtor } = await loadPeerModule();
  const opts = peerOptions(mode);
  return id ? new PeerCtor(id, opts) : new PeerCtor(opts);
}

type PeerCtor = {
  new (): Peer;
  new (options: PeerOptions): Peer;
  new (id: string, options?: PeerOptions): Peer;
};
let peerModule: Promise<{ default: PeerCtor }> | null = null;

function loadPeerModule(): Promise<{ default: PeerCtor }> {
  peerModule ??= import('peerjs')
    .then((module) => ({ default: module.default }))
    .catch((error: unknown) => {
      peerModule = null;
      throw error;
    });
  return peerModule;
}

/**
 * Starts downloading the PeerJS chunk in the background (called when the multiplayer
 * menu opens) so the first create/join does not pay the download latency.
 */
export function preloadPeer(): void {
  void loadPeerModule().catch((error: unknown) => {
    console.warn('[net] peer prefetch failed', error);
  });
}

export class NetError extends Error {
  readonly kind: string;
  constructor(message: string, kind: string) {
    super(message);
    this.name = 'NetError';
    this.kind = kind;
  }
}

function errKind(e: unknown): string {
  if (typeof e === 'object' && e !== null && 'type' in e) {
    const t = (e as { type: unknown }).type;
    if (typeof t === 'string') return t;
  }
  return 'unknown';
}

export function describePeerError(e: unknown): NetError {
  const kind = errKind(e);
  switch (kind) {
    case 'peer-unavailable':
      return new NetError('Room not found', kind);
    case 'unavailable-id':
      return new NetError('Room code already in use', kind);
    case 'network':
    case 'server-error':
    case 'socket-error':
    case 'socket-closed':
      return new NetError('Cannot reach the signalling server', kind);
    case 'browser-incompatible':
      return new NetError('Browser does not support WebRTC', kind);
    default:
      return new NetError(e instanceof Error ? e.message : 'Connection error', kind);
  }
}

/** Resolves with the assigned id once the peer is registered with the signalling server. */
export function waitPeerOpen(peer: Peer, timeoutMs = NET_TIMEOUT_MS): Promise<string> {
  return new Promise((resolve, reject) => {
    if (peer.open) {
      resolve(peer.id);
      return;
    }
    const timer = setTimeout(
      () => done(new NetError('Timed out contacting the signalling server', 'timeout')),
      timeoutMs,
    );
    const onOpen = (id: string): void => done(null, id);
    const onErr = (e: unknown): void => done(describePeerError(e));
    function done(err: NetError | null, id?: string): void {
      clearTimeout(timer);
      peer.off('open', onOpen);
      peer.off('error', onErr);
      if (err) reject(err);
      else resolve(id ?? peer.id);
    }
    peer.on('open', onOpen);
    peer.on('error', onErr);
  });
}

/** Resolves when the data connection is open. Peer errors (e.g. peer-unavailable) reject. */
export function waitConnOpen(
  peer: Peer,
  conn: DataConnection,
  timeoutMs = NET_TIMEOUT_MS,
): Promise<void> {
  return new Promise((resolve, reject) => {
    if (conn.open) {
      resolve();
      return;
    }
    const timer = setTimeout(() => done(new NetError('Room not found', 'timeout')), timeoutMs);
    const onOpen = (): void => done(null);
    const onErr = (e: unknown): void => done(describePeerError(e));
    const onClose = (): void => done(new NetError('Connection closed', 'closed'));
    function done(err: NetError | null): void {
      clearTimeout(timer);
      conn.off('open', onOpen);
      conn.off('close', onClose);
      conn.off('error', onErr);
      peer.off('error', onErr);
      if (err) reject(err);
      else resolve();
    }
    conn.on('open', onOpen);
    conn.on('close', onClose);
    conn.on('error', onErr);
    peer.on('error', onErr);
  });
}
