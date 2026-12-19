import { afterEach, expect, it } from 'vitest';
import { spawn, type ChildProcess } from 'node:child_process';
import { createServer } from 'node:net';

let child: ChildProcess | undefined;
const sockets: WebSocket[] = [];

async function start(): Promise<string> {
  const listener = createServer();
  await new Promise<void>((resolve) => listener.listen(0, '127.0.0.1', resolve));
  const address = listener.address();
  if (!address || typeof address === 'string') throw new Error('missing address');
  await new Promise<void>((resolve) => listener.close(() => resolve()));
  const base = `http://127.0.0.1:${address.port}`;
  child = spawn('bun', ['server/lan-server.ts'], {
    env: { ...process.env, PORT: String(address.port) },
    stdio: 'ignore',
  });
  for (let attempt = 0; attempt < 100; attempt++) {
    if (child.exitCode !== null) throw new Error('server exited');
    try {
      if ((await fetch(`${base}/lan/rooms`)).ok) return base.replace('http:', 'ws:');
    } catch {
      // Wait for the listener.
    }
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error('server did not start');
}

function connect(url: string): Promise<WebSocket> {
  const socket = new WebSocket(url);
  sockets.push(socket);
  return new Promise((resolve, reject) => {
    socket.addEventListener('open', () => resolve(socket), { once: true });
    socket.addEventListener('error', () => reject(new Error('upgrade rejected')), { once: true });
  });
}

afterEach(async () => {
  for (const socket of sockets.splice(0)) socket.close();
  if (!child) return;
  const running = child;
  child = undefined;
  running.kill();
  await new Promise<void>((resolve) => {
    if (running.exitCode !== null) resolve();
    else running.once('exit', () => resolve());
  });
});

it('limits unauthenticated game sockets and frees capacity when one closes', async () => {
  const url = `${await start()}/net/game`;
  const clients = await Promise.all(Array.from({ length: 256 }, () => connect(url)));
  await expect(connect(url)).rejects.toThrow('upgrade rejected');
  const first = clients[0];
  if (!first) throw new Error('missing socket');
  const closed = new Promise<void>((resolve) =>
    first.addEventListener('close', () => resolve(), { once: true }),
  );
  first.close();
  await closed;
  await expect(connect(url)).resolves.toBeDefined();
}, 20000);

it('closes a game socket sending a message above the payload limit', async () => {
  const socket = await connect(`${await start()}/net/game`);
  const closed = new Promise<CloseEvent>((resolve) =>
    socket.addEventListener('close', resolve, { once: true }),
  );
  socket.send('x'.repeat(64 * 1024 + 1));
  expect((await closed).code).toBe(1009);
});
