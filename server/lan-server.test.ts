import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createServer, type Server } from 'node:http';
import { createServer as createHttpsServer } from 'node:https';
import express from 'express';
import { networkInterfaces } from 'node:os';
import WebSocket, { WebSocketServer } from 'ws';

vi.mock('node:os', () => ({
  networkInterfaces: vi.fn(() => ({
    local: [{ family: 'IPv4', internal: true, address: '127.0.0.1' }],
    lan: [{ family: 'IPv4', internal: false, address: '192.0.2.10' }],
    empty: undefined,
  })),
}));

vi.mock('peer', async () => {
  const expressModule = await import('express');
  return {
    ExpressPeerServer: (
      _server: unknown,
      options: { createWebSocketServer: () => WebSocketServer },
    ) => {
      options.createWebSocketServer();
      return expressModule.default.Router();
    },
  };
});

import { lanPlugin } from './lan-server.ts';

let server: Server | undefined;
beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
});
afterEach(async () => {
  if (server) await new Promise<void>((resolve) => server?.close(() => resolve()));
  server = undefined;
  vi.restoreAllMocks();
});

async function start() {
  const app = express();
  server = createServer(app);
  const plugin = lanPlugin();
  expect(plugin.name).toBe('tfps-lan');
  // The plugin only needs Vite's middleware mount and HTTP server here.
  const vite = { middlewares: app, httpServer: server };
  (plugin.configureServer as (server: unknown) => void)(vite);
  await new Promise<void>((resolve) => server?.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('missing test address');
  return `http://127.0.0.1:${address.port}/lan/rooms`;
}

it('registers, lists, and removes sanitized rooms', async () => {
  const url = await start();
  const listing = {
    code: 'AB12',
    name: 'L'.repeat(50),
    players: 100,
    maxPlayers: 100,
    maxScore: 2000,
    map: 'unknown',
    phase: 'lobby',
  };
  const put = await fetch(`${url}/AB12`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(listing),
  });
  expect(put.status).toBe(204);
  const rooms = (await (await fetch(url)).json()) as Array<Record<string, unknown>>;
  expect(rooms).toHaveLength(1);
  expect(rooms[0]).toMatchObject({ code: 'AB12', name: 'L'.repeat(40), phase: 'lobby' });
  expect(Number(rooms[0]?.players)).toBeLessThan(100);
  expect((await fetch(`${url}/AB12`, { method: 'DELETE' })).status).toBe(204);
  expect(await (await fetch(url)).json()).toEqual([]);
});

it('rejects invalid codes, listings, and malformed JSON', async () => {
  const url = await start();
  const valid = {
    code: 'AB12',
    name: 'Room',
    players: 1,
    maxPlayers: 4,
    maxScore: 20,
    map: 'foundry',
    phase: 'playing',
  };
  const put = (code: string, body: string) =>
    fetch(`${url}/${code}`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body,
    });
  expect((await put('bad', JSON.stringify(valid))).status).toBe(400);
  expect((await put('AB12', JSON.stringify({ ...valid, phase: 'invalid' }))).status).toBe(400);
  expect((await put('AB12', JSON.stringify({ ...valid, players: 'many' }))).status).toBe(400);
  expect((await fetch(`${url}/AB12`, { method: 'PUT' })).status).toBe(400);
  expect((await put('CD34', JSON.stringify(valid))).status).toBe(400);
  expect((await put('AB12', JSON.stringify({ ...valid, name: 7 }))).status).toBe(400);
  expect((await put('AB12', '{')).status).toBe(400);
  expect(await (await fetch(url)).json()).toEqual([]);
});

it('sweeps stale listings when the interval timer fires', async () => {
  const originalSetInterval = globalThis.setInterval;
  let tick: (() => void) | undefined;
  vi.spyOn(globalThis, 'setInterval').mockImplementation(((callback: () => void, ms: number) => {
    tick = callback;
    return originalSetInterval(callback, ms);
  }) as typeof setInterval);
  await start();
  expect(tick).toBeTypeOf('function');
  expect(() => tick?.()).not.toThrow();
});

it('prints LAN URLs immediately when the HTTP server is already listening', async () => {
  const app = express();
  server = createServer(app);
  await new Promise<void>((resolve) => server?.listen(0, '127.0.0.1', resolve));
  const plugin = lanPlugin();
  (plugin.configureServer as (server: unknown) => void)({ middlewares: app, httpServer: server });
  expect(console.log).toHaveBeenCalledWith(
    expect.stringContaining('LAN multiplayer: http://192.0.2.10:'),
  );
});

it('expires stale room listings and handles preview middleware mode', async () => {
  const now = vi.spyOn(Date, 'now').mockReturnValue(100);
  const url = await start();
  const listing = {
    code: 'AB12',
    name: 'Room',
    players: 1,
    maxPlayers: 4,
    maxScore: 20,
    map: 'foundry',
    phase: 'playing',
  };
  expect(
    (
      await fetch(`${url}/AB12`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(listing),
      })
    ).status,
  ).toBe(204);
  now.mockReturnValue(9000);
  expect(await (await fetch(url)).json()).toEqual([]);
  now.mockRestore();

  const warning = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  const plugin = lanPlugin();
  (plugin.configurePreviewServer as (server: unknown) => void)({ httpServer: null });
  expect(warning).toHaveBeenCalledOnce();
  warning.mockRestore();
});

it('leaves unrelated socket upgrades untouched and routes the LAN socket', async () => {
  await start();
  const handle = vi
    .spyOn(WebSocketServer.prototype, 'handleUpgrade')
    .mockImplementation((req, _socket, _head, callback) => callback({} as WebSocket, req));
  const socket = {} as Parameters<Server['emit']>[1];
  server?.emit('upgrade', { url: '/vite' }, socket, Buffer.alloc(0));
  server?.emit('upgrade', {}, socket, Buffer.alloc(0));
  expect(handle).not.toHaveBeenCalled();
  server?.emit('upgrade', { url: '/lan/peerjs' }, socket, Buffer.alloc(0));
  expect(handle).toHaveBeenCalledOnce();
  handle.mockRestore();
});

it('reports unexpected route failures as a server error', async () => {
  const url = await start();
  const realNow = Date.now;
  const now = vi.spyOn(Date, 'now').mockImplementation(() => {
    if (new Error().stack?.includes('lan-server.ts')) throw new Error('boom');
    return realNow();
  });
  try {
    const res = await fetch(url);
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'server error' });
  } finally {
    now.mockRestore();
  }
});

it('prints the no-interface startup banner for preview servers', async () => {
  const interfaces = vi.mocked(networkInterfaces);
  interfaces.mockReturnValueOnce({});
  const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
  await start();
  expect(log).toHaveBeenCalledWith('  LAN multiplayer: no non-internal IPv4 interface found');
  log.mockRestore();
});

it('handles an unknown listening address and TLS servers in the banner', async () => {
  const app = express();
  server = createServer(app);
  await new Promise<void>((resolve) => server?.listen(0, '127.0.0.1', resolve));
  const address = vi.spyOn(server, 'address').mockReturnValue(null);
  const plugin = lanPlugin();
  (plugin.configureServer as (server: unknown) => void)({ middlewares: app, httpServer: server });
  expect(console.log).toHaveBeenCalledWith(
    expect.stringContaining('LAN multiplayer: http://192.0.2.10:0'),
  );
  address.mockRestore();

  await new Promise<void>((resolve) => server?.close(() => resolve()));
  server = createHttpsServer({}, app);
  await new Promise<void>((resolve) => server?.listen(0, '127.0.0.1', resolve));
  const secure = lanPlugin();
  (secure.configureServer as (server: unknown) => void)({ middlewares: app, httpServer: server });
  expect(console.log).toHaveBeenCalledWith(
    expect.stringContaining('LAN multiplayer: https://192.0.2.10:'),
  );
});
