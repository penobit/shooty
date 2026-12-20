// Bun-native public room directory (LAN + internet) and PeerJS-compatible signalling.
// Vite proxies /net and /lan here in development; production also serves dist from this server.
import { randomUUID } from 'node:crypto';
import { networkInterfaces } from 'node:os';
import { resolve } from 'node:path';
import type { Server, ServerWebSocket } from 'bun';
import {
  DEFAULT_GAME_MODE,
  MAX_PLAYERS,
  isCameraMode,
  isGameMode,
  type NetMode,
  type RoomListing,
} from '../js/net/protocol.ts';
import { DEFAULT_MAP, isMapKey } from '../js/maps/definitions.ts';
import { GameRooms } from './game-rooms.ts';

const ROOM_TTL_MS = 8000;
const PEER_TTL_MS = 90000;
const QUEUE_TTL_MS = 5000;
const MAX_PEERS = 5000;
const MAX_GAME_SOCKETS = 256;
const MAX_WEBSOCKET_PAYLOAD_BYTES = 64 * 1024;
const WEBSOCKET_BACKPRESSURE_BYTES = 1024 * 1024;
const CODE_RE = /^[A-Z0-9]{4}$/;
const PHASES = new Set<RoomListing['phase']>(['lobby', 'playing', 'ended']);

function parseNet(value: unknown): NetMode | null {
  return value === 'lan' || value === 'internet' ? value : null;
}
const SIGNAL_TYPES = new Set(['OFFER', 'ANSWER', 'CANDIDATE', 'LEAVE', 'EXPIRE']);

interface Entry {
  listing: RoomListing;
  lastSeen: number;
}
interface PeerData {
  kind: 'peer';
  id: string;
  token: string;
}
interface GameData {
  kind: 'game';
}
type SocketData = PeerData | GameData;
interface PeerEntry {
  socket: ServerWebSocket<SocketData>;
  token: string;
  lastSeen: number;
}
interface Signal {
  type: string;
  src: string;
  dst: string;
  payload?: unknown;
}
interface QueuedSignal {
  signal: Signal;
  queuedAt: number;
}

function sanitizeListing(code: string, body: unknown): RoomListing | null {
  if (typeof body !== 'object' || body === null) return null;
  const b = body as Record<string, unknown>;
  if (b.code !== code || typeof b.name !== 'string') return null;
  if (typeof b.phase !== 'string' || !PHASES.has(b.phase as RoomListing['phase'])) return null;
  // private rooms are code-only and never listed
  if (b.visibility !== undefined && b.visibility !== 'public') return null;
  const net = b.net === undefined ? 'lan' : parseNet(b.net);
  if (!net) return null;
  const nums = [b.players, b.maxPlayers, b.maxScore];
  if (nums.some((n) => typeof n !== 'number' || !Number.isFinite(n))) return null;
  const clamp = (v: number, min: number, max: number): number =>
    Math.min(max, Math.max(min, Math.round(v)));
  return {
    code,
    name: Array.from(b.name).slice(0, 40).join(''),
    players: clamp(b.players as number, 0, MAX_PLAYERS),
    maxPlayers: clamp(b.maxPlayers as number, 1, MAX_PLAYERS),
    maxScore: clamp(b.maxScore as number, 1, 1000),
    mode: isGameMode(b.mode) ? b.mode : DEFAULT_GAME_MODE,
    map: isMapKey(b.map) ? b.map : DEFAULT_MAP,
    camera: isCameraMode(b.camera) ? b.camera : 'free',
    phase: b.phase as RoomListing['phase'],
    net,
    visibility: 'public',
  };
}

function json(value: unknown, status = 200): Response {
  return Response.json(value, { status });
}

export function lanUrls(port: number): string[] {
  const urls: string[] = [];
  for (const infos of Object.values(networkInterfaces())) {
    for (const info of infos ?? []) {
      if (info.family === 'IPv4' && !info.internal) urls.push(`http://${info.address}:${port}`);
    }
  }
  return urls;
}

export function startLanServer(options: {
  port: number;
  serveFiles?: boolean;
  announce?: boolean;
  embeddedFiles?: ReadonlyMap<string, Blob>;
}): Server<SocketData> {
  const rooms = new Map<string, Entry>();
  const games = new GameRooms();
  const peers = new Map<string, PeerEntry>();
  const pending = new Map<string, QueuedSignal[]>();
  // Count upgrades, not room members: sockets may never authenticate or join.
  let gameSockets = 0;
  const sweep = (): void => {
    const now = Date.now();
    for (const [code, entry] of rooms) if (now - entry.lastSeen > ROOM_TTL_MS) rooms.delete(code);
    for (const [id, peer] of peers) {
      if (now - peer.lastSeen > PEER_TTL_MS) peer.socket.close();
      if (peer.socket.readyState === 3) peers.delete(id);
    }
    for (const [id, messages] of pending) {
      const active = messages.filter(({ signal, queuedAt }) => {
        if (now - queuedAt <= QUEUE_TTL_MS) return true;
        peers.get(signal.src)?.socket.send(JSON.stringify({ type: 'EXPIRE', src: id }));
        return false;
      });
      if (active.length) pending.set(id, active);
      else pending.delete(id);
    }
  };
  const timer = setInterval(sweep, 2000);
  const server = Bun.serve<SocketData>({
    hostname: '0.0.0.0',
    port: options.port,
    async fetch(request, bunServer) {
      const url = new URL(request.url);
      const { pathname } = url;
      if (pathname === '/net/game' && request.headers.get('upgrade') === 'websocket') {
        if (gameSockets >= MAX_GAME_SOCKETS)
          return json({ error: 'game socket limit reached' }, 503);
        gameSockets++;
        if (!bunServer.upgrade(request, { data: { kind: 'game' } })) {
          gameSockets--;
          return json({ error: 'websocket upgrade failed' }, 400);
        }
        return undefined;
      }
      if (pathname === '/net/peerjs' && request.headers.get('upgrade') === 'websocket') {
        const id = url.searchParams.get('id');
        const token = url.searchParams.get('token');
        if (!id || !token || url.searchParams.get('key') !== 'peerjs')
          return json({ error: 'invalid peer credentials' }, 400);
        if (peers.size >= MAX_PEERS && !peers.has(id))
          return json({ error: 'peer limit reached' }, 503);
        if (!bunServer.upgrade(request, { data: { kind: 'peer', id, token } }))
          return json({ error: 'websocket upgrade failed' }, 400);
        return undefined;
      }
      if (pathname === '/net/peerjs/id' && request.method === 'GET') {
        let id = randomUUID();
        while (peers.has(id)) id = randomUUID();
        return new Response(id, { headers: { 'content-type': 'text/plain' } });
      }
      if (pathname === '/net/peerjs/peers' && request.method === 'GET')
        return json([...peers.keys()]);
      if (pathname === '/lan/rooms' && request.method === 'GET') {
        const net = parseNet(url.searchParams.get('net') ?? 'lan');
        if (!net) return json({ error: 'invalid net' }, 400);
        sweep();
        return Response.json(
          [
            ...games.listings(net),
            ...[...rooms.values()]
              .map(({ listing }) => listing)
              .filter((listing) => listing.net === net && !games.has(listing.code)),
          ],
          { headers: { 'Cache-Control': 'no-store' } },
        );
      }
      const room = /^\/lan\/rooms\/([^/]+)$/.exec(pathname);
      if (room) {
        const code = room[1];
        if (!code) return json({ error: 'invalid room code' }, 400);
        if (games.has(code)) return json({ error: 'authoritative room' }, 409);
        if (request.method === 'DELETE') {
          rooms.delete(code);
          return new Response(null, { status: 204 });
        }
        if (request.method === 'PUT') {
          if (!CODE_RE.test(code)) return json({ error: 'invalid room code' }, 400);
          if (Number(request.headers.get('content-length')) > 2048)
            return json({ error: 'bad request' }, 413);
          let body: unknown;
          try {
            const raw = await request.text();
            if (new TextEncoder().encode(raw).byteLength > 2048)
              return json({ error: 'bad request' }, 413);
            body = JSON.parse(raw);
          } catch {
            return json({ error: 'bad request' }, 400);
          }
          const listing = sanitizeListing(code, body);
          if (!listing) return json({ error: 'invalid room listing' }, 400);
          rooms.set(code, { listing, lastSeen: Date.now() });
          return new Response(null, { status: 204 });
        }
      }
      if (!options.serveFiles) return new Response('Not found', { status: 404 });
      const filePath = pathname === '/' ? 'index.html' : decodeURIComponent(pathname).slice(1);
      if (filePath.split('/').includes('..')) return new Response('Not found', { status: 404 });
      if (options.embeddedFiles) {
        const file = options.embeddedFiles.get(filePath) ?? options.embeddedFiles.get('index.html');
        return file ? new Response(file) : new Response('Not found', { status: 404 });
      }
      const file = Bun.file(resolve('dist', filePath));
      if (await file.exists()) return new Response(file);
      return new Response(Bun.file(resolve('dist/index.html')));
    },
    websocket: {
      idleTimeout: 60,
      sendPings: true,
      maxPayloadLength: MAX_WEBSOCKET_PAYLOAD_BYTES,
      backpressureLimit: WEBSOCKET_BACKPRESSURE_BYTES,
      closeOnBackpressureLimit: true,
      open(ws) {
        if (ws.data.kind === 'game') return;
        const { id, token } = ws.data;
        const current = peers.get(id);
        if (current && current.token !== token) {
          ws.send(JSON.stringify({ type: 'ID-TAKEN', payload: { msg: 'ID is taken' } }));
          ws.close();
          return;
        }
        current?.socket.close();
        peers.set(id, { socket: ws, token, lastSeen: Date.now() });
        ws.send(JSON.stringify({ type: 'OPEN' }));
        for (const queued of pending.get(id) ?? []) ws.send(JSON.stringify(queued.signal));
        pending.delete(id);
      },
      message(ws, raw) {
        if (ws.data.kind === 'game') {
          games.message(ws, raw);
          return;
        }
        if (peers.get(ws.data.id)?.socket !== ws) return;
        let value: unknown;
        try {
          value = JSON.parse(String(raw));
        } catch {
          return;
        }
        if (typeof value !== 'object' || value === null) return;
        const message = value as Record<string, unknown>;
        const self = peers.get(ws.data.id);
        if (self) self.lastSeen = Date.now();
        if (message.type === 'HEARTBEAT') return;
        if (
          typeof message.type !== 'string' ||
          !SIGNAL_TYPES.has(message.type) ||
          typeof message.dst !== 'string'
        )
          return;
        const signal: Signal = {
          type: message.type,
          src: ws.data.id,
          dst: message.dst,
          payload: message.payload,
        };
        const recipient = peers.get(signal.dst);
        if (recipient) recipient.socket.send(JSON.stringify(signal));
        else if (signal.type !== 'LEAVE' && signal.type !== 'EXPIRE') {
          const queued = pending.get(signal.dst) ?? [];
          queued.push({ signal, queuedAt: Date.now() });
          pending.set(signal.dst, queued);
        }
      },
      close(ws) {
        if (ws.data.kind === 'game') {
          gameSockets--;
          games.close(ws);
          return;
        }
        if (peers.get(ws.data.id)?.socket === ws) peers.delete(ws.data.id);
      },
    },
  });
  const originalStop = server.stop.bind(server);
  server.stop = ((closeActiveConnections?: boolean) => {
    clearInterval(timer);
    games.stop();
    return originalStop(closeActiveConnections);
  }) as typeof server.stop;
  if (options.announce !== false) {
    for (const url of lanUrls(server.port ?? options.port))
      console.log(`  LAN multiplayer: ${url}`);
  }
  return server;
}

if (import.meta.main) startLanServer({ port: Number(process.env.PORT ?? 5173), serveFiles: true });
