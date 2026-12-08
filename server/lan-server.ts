// LAN discovery + PeerJS signalling, mounted into the Vite dev/preview HTTP server.
// Same origin/port as the page, so players only need the host machine's Vite URL.
// Contract: see the "LAN server contract" section of js/net/protocol.ts.

import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import { networkInterfaces } from 'node:os';
import { Server as HttpsServer } from 'node:https';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import { ExpressPeerServer } from 'peer';
import { WebSocketServer } from 'ws';
import type { Plugin, PreviewServer, ViteDevServer } from 'vite';
import { MAX_PLAYERS, type RoomListing } from '../js/net/protocol.ts';
import { DEFAULT_MAP, isMapKey } from '../js/maps/definitions.ts';

// Node http/https server, as accepted by ExpressPeerServer (Vite's type is wider).
type HttpServer = Parameters<typeof ExpressPeerServer>[0];

const PEER_WS_PATH = '/lan/peerjs'; // clients connect with {host, port, path: '/lan'} -> /lan/peerjs
const ROOM_TTL_MS = 8000;
const SWEEP_MS = 2000;
const CODE_RE = /^[A-Z0-9]{4}$/;
const PHASES = new Set<RoomListing['phase']>(['lobby', 'playing', 'ended']);

interface Entry {
  listing: RoomListing;
  lastSeen: number;
}

// Validates and normalises an untrusted body. Returns null when the shape is wrong.
function sanitizeListing(code: string, body: unknown): RoomListing | null {
  if (typeof body !== 'object' || body === null) return null;
  const b = body as Record<string, unknown>;
  if (b.code !== code) return null;
  if (typeof b.name !== 'string') return null;
  if (typeof b.phase !== 'string' || !PHASES.has(b.phase as RoomListing['phase'])) return null;
  const nums = [b.players, b.maxPlayers, b.maxScore];
  if (nums.some((n) => typeof n !== 'number' || !Number.isFinite(n))) return null;
  const clamp = (v: unknown, min: number, max: number): number =>
    Math.min(max, Math.max(min, Math.round(v as number)));
  return {
    code,
    name: Array.from(b.name).slice(0, 40).join(''), // code-point safe truncation
    players: clamp(b.players, 0, MAX_PLAYERS),
    maxPlayers: clamp(b.maxPlayers, 1, MAX_PLAYERS),
    maxScore: clamp(b.maxScore, 1, 1000),
    map: isMapKey(b.map) ? b.map : DEFAULT_MAP,
    phase: b.phase as RoomListing['phase'],
  };
}

function lanUrls(port: number, protocol: string): string[] {
  const urls: string[] = [];
  for (const infos of Object.values(networkInterfaces())) {
    for (const info of infos ?? []) {
      if (info.family === 'IPv4' && !info.internal)
        urls.push(`${protocol}://${info.address}:${port}`);
    }
  }
  return urls;
}

function attachLan(server: ViteDevServer | PreviewServer, httpServer: HttpServer | null): void {
  if (!httpServer) {
    console.warn('[lan] no HTTP server available (middleware mode?); LAN multiplayer disabled');
    return;
  }

  // --- PeerJS signalling -------------------------------------------------------------
  // The peer library's default WebSocket server attaches to the shared HTTP server with a path
  // filter and aborts every non-matching upgrade (400). That would kill Vite's HMR socket, so we
  // run it in noServer mode and route only PEER_WS_PATH ourselves. Non-matching upgrades are left
  // untouched for Vite.
  let peerWss: WebSocketServer | undefined;
  const lanApp = express();
  const peerApp = ExpressPeerServer(httpServer, {
    path: '/',
    allow_discovery: true,
    createWebSocketServer: () => {
      peerWss = new WebSocketServer({ noServer: true });
      return peerWss;
    },
  });
  lanApp.use(peerApp); // -> /lan/peerjs/peers (discovery), /lan/peerjs/id

  httpServer.on('upgrade', (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    const pathname = new URL(req.url ?? '/', 'http://localhost').pathname;
    if (pathname !== PEER_WS_PATH || !peerWss) return;
    peerWss.handleUpgrade(req, socket, head, (ws) => {
      peerWss?.emit('connection', ws, req);
    });
  });

  // --- Room directory ----------------------------------------------------------------
  const rooms = new Map<string, Entry>();

  const sweep = (now: number): void => {
    for (const [code, e] of rooms) {
      if (now - e.lastSeen > ROOM_TTL_MS) rooms.delete(code);
    }
  };

  const sweepTimer = setInterval(() => sweep(Date.now()), SWEEP_MS);
  httpServer.once('close', () => clearInterval(sweepTimer));

  lanApp.get('/rooms', (_req: Request, res: Response) => {
    const now = Date.now();
    sweep(now);
    res.json([...rooms.values()].map((e) => e.listing));
  });

  lanApp.put('/rooms/:code', express.json({ limit: '2kb' }), (req: Request, res: Response) => {
    const code = String(req.params.code);
    if (!CODE_RE.test(code)) {
      res.status(400).json({ error: 'invalid room code' });
      return;
    }
    const listing = sanitizeListing(code, req.body);
    if (!listing) {
      res.status(400).json({ error: 'invalid room listing' });
      return;
    }
    rooms.set(code, { listing, lastSeen: Date.now() });
    res.status(204).end();
  });

  lanApp.delete('/rooms/:code', (req: Request, res: Response) => {
    rooms.delete(String(req.params.code));
    res.status(204).end();
  });

  // JSON error responses (e.g. body too large, malformed JSON).
  lanApp.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const status = (err as { status?: number }).status ?? 500;
    res.status(status).json({ error: status === 500 ? 'server error' : 'bad request' });
  });

  server.middlewares.use('/lan', lanApp);

  // --- Startup banner ------------------------------------------------------------------
  const printUrls = (): void => {
    const addr = httpServer.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;
    const protocol = httpServer instanceof HttpsServer ? 'https' : 'http';
    const urls = lanUrls(port, protocol);
    if (urls.length === 0) {
      console.log('  LAN multiplayer: no non-internal IPv4 interface found');
      return;
    }
    for (const url of urls) console.log(`  LAN multiplayer: ${url}`);
  };
  if (httpServer.listening) printUrls();
  else httpServer.once('listening', printUrls);
}

export function lanPlugin(): Plugin {
  return {
    name: 'tfps-lan',
    configureServer(server) {
      attachLan(server, server.httpServer as HttpServer | null);
    },
    configurePreviewServer(server) {
      attachLan(server, server.httpServer as HttpServer | null);
    },
  };
}
