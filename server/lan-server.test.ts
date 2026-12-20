import { afterEach, expect, it } from 'vitest';
import { spawn, type ChildProcess } from 'node:child_process';
import { createServer } from 'node:net';

let child: ChildProcess | undefined;
let base: string;

async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('missing address');
  await new Promise<void>((resolve) => server.close(() => resolve()));
  return address.port;
}

async function start(): Promise<string> {
  const port = await freePort();
  base = `http://127.0.0.1:${port}`;
  child = spawn('bun', ['server/lan-server.ts'], {
    cwd: process.cwd(),
    env: { ...process.env, PORT: String(port) },
    stdio: 'ignore',
  });
  for (let attempt = 0; attempt < 100; attempt++) {
    if (child.exitCode !== null) throw new Error(`LAN server exited: ${child.exitCode}`);
    try {
      const response = await fetch(`${base}/lan/rooms`);
      if (response.ok) return base;
    } catch {
      /* wait for listener */
    }
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error('LAN server did not start');
}

afterEach(async () => {
  if (!child) return;
  const running = child;
  child = undefined;
  running.kill();
  await new Promise<void>((resolve) => {
    if (running.exitCode !== null) resolve();
    else running.once('exit', () => resolve());
  });
});

it('serves embedded assets and falls back to the embedded index', async () => {
  const port = await freePort();
  base = `http://127.0.0.1:${port}`;
  child = spawn(
    'bun',
    [
      '-e',
      `import { startLanServer } from './server/lan-server.ts';
       startLanServer({ port: ${port}, serveFiles: true, announce: false,
         embeddedFiles: new Map([['index.html', new Blob(['embedded index'], { type: 'text/html' })],
                                 ['assets/game.js', new Blob(['embedded script'], { type: 'text/javascript' })]]) });`,
    ],
    { cwd: process.cwd(), stdio: 'ignore' },
  );
  for (let attempt = 0; attempt < 100; attempt++) {
    try {
      if ((await fetch(`${base}/lan/rooms`)).ok) break;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
  }
  const asset = await fetch(`${base}/assets/game.js`);
  expect(asset.headers.get('content-type')).toContain('text/javascript');
  expect(await asset.text()).toBe('embedded script');
  expect(await (await fetch(`${base}/unknown`)).text()).toBe('embedded index');
  expect(await (await fetch(`${base}/lan/rooms`)).json()).toEqual([]);
});

const listing = {
  code: 'AB12',
  name: 'L'.repeat(50),
  players: 100,
  maxPlayers: 100,
  maxScore: 2000,
  map: 'unknown',
  phase: 'lobby',
};

it('registers, lists, and deletes sanitized rooms', async () => {
  const url = `${await start()}/lan/rooms`;
  const put = await fetch(`${url}/AB12`, { method: 'PUT', body: JSON.stringify(listing) });
  expect(put.status).toBe(204);
  const response = await fetch(url);
  expect(response.headers.get('cache-control')).toBe('no-store');
  const rooms = (await response.json()) as Array<Record<string, unknown>>;
  expect(rooms).toHaveLength(1);
  expect(rooms[0]).toMatchObject({
    code: 'AB12',
    name: 'L'.repeat(40),
    mode: 'tdm',
    phase: 'lobby',
  });
  expect(Number(rooms[0]?.players)).toBeLessThan(100);
  await fetch(`${url}/AB12`, { method: 'PUT', body: JSON.stringify({ ...listing, mode: 'bomb' }) });
  const updated = (await (await fetch(url)).json()) as Array<Record<string, unknown>>;
  expect(updated[0]?.mode).toBe('bomb');
  expect((await fetch(`${url}/AB12`, { method: 'DELETE' })).status).toBe(204);
  expect(await (await fetch(url)).json()).toEqual([]);
});

it('rejects invalid listings, malformed JSON, and oversized bodies', async () => {
  const url = `${await start()}/lan/rooms`;
  const put = (code: string, body: string) => fetch(`${url}/${code}`, { method: 'PUT', body });
  expect((await put('bad', JSON.stringify(listing))).status).toBe(400);
  expect((await put('AB12', JSON.stringify({ ...listing, phase: 'invalid' }))).status).toBe(400);
  expect((await put('CD34', JSON.stringify(listing))).status).toBe(400);
  expect((await put('AB12', '{')).status).toBe(400);
  expect((await put('AB12', 'x'.repeat(2049))).status).toBe(413);
  expect(await (await fetch(url)).json()).toEqual([]);
});

it('lists public rooms per net and rejects private or unknown-net listings', async () => {
  const url = `${await start()}/lan/rooms`;
  const put = (code: string, body: object) =>
    fetch(`${url}/${code}`, { method: 'PUT', body: JSON.stringify({ ...listing, code, ...body }) });
  expect((await put('LAN1', {})).status).toBe(204);
  expect((await put('NET1', { net: 'internet', visibility: 'public' })).status).toBe(204);
  expect((await put('PRV1', { net: 'internet', visibility: 'private' })).status).toBe(400);
  expect((await put('BAD1', { net: 'mars' })).status).toBe(400);
  const lan = (await (await fetch(url)).json()) as Array<Record<string, unknown>>;
  expect(lan.map((r) => r.code)).toEqual(['LAN1']);
  expect(lan[0]).toMatchObject({ net: 'lan', visibility: 'public' });
  const explicitLan = (await (await fetch(`${url}?net=lan`)).json()) as unknown[];
  expect(explicitLan).toHaveLength(1);
  const online = (await (await fetch(`${url}?net=internet`)).json()) as Array<
    Record<string, unknown>
  >;
  expect(online.map((r) => r.code)).toEqual(['NET1']);
  expect((await fetch(`${url}?net=mars`)).status).toBe(400);
});

function connect(
  id: string,
  token: string,
  onSignal?: (message: Record<string, unknown>) => void,
): Promise<WebSocket> {
  const url = `${base.replace('http:', 'ws:')}/net/peerjs?key=peerjs&id=${id}&token=${token}`;
  const socket = new WebSocket(url);
  return new Promise((resolve, reject) => {
    socket.addEventListener('error', () => reject(new Error('socket failed')), { once: true });
    socket.addEventListener(
      'message',
      (event) => {
        const message = JSON.parse(String(event.data)) as { type: string };
        if (message.type === 'OPEN') resolve(socket);
        else reject(new Error(`unexpected first message: ${message.type}`));
      },
      { once: true },
    );
    if (onSignal)
      socket.addEventListener('message', (event) => {
        const message = JSON.parse(String(event.data)) as Record<string, unknown>;
        if (message.type !== 'OPEN') onSignal(message);
      });
  });
}

function nextMessage(socket: WebSocket): Promise<Record<string, unknown>> {
  return new Promise((resolve) =>
    socket.addEventListener(
      'message',
      (event) => {
        resolve(JSON.parse(String(event.data)) as Record<string, unknown>);
      },
      { once: true },
    ),
  );
}

it('provides PeerJS IDs and routes signalling over native WebSockets', async () => {
  const origin = await start();
  const id = await (await fetch(`${origin}/net/peerjs/id`)).text();
  expect(id).toBeTruthy();
  const a = await connect('peer-a', 'token-a');
  const b = await connect('peer-b', 'token-b');
  expect(await (await fetch(`${origin}/net/peerjs/peers`)).json()).toEqual(['peer-a', 'peer-b']);
  const incoming = nextMessage(b);
  a.send(JSON.stringify({ type: 'OFFER', dst: 'peer-b', payload: { sdp: 'test' }, src: 'forged' }));
  expect(await incoming).toMatchObject({
    type: 'OFFER',
    src: 'peer-a',
    dst: 'peer-b',
    payload: { sdp: 'test' },
  });
  a.close();
  b.close();
});

it('queues offers until the destination connects', async () => {
  await start();
  const a = await connect('peer-a', 'token-a');
  a.send(JSON.stringify({ type: 'OFFER', dst: 'peer-b', payload: { sdp: 'queued' } }));
  const signals: Array<Record<string, unknown>> = [];
  const b = await connect('peer-b', 'token-b', (message) => signals.push(message));
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(signals).toContainEqual(
    expect.objectContaining({ type: 'OFFER', src: 'peer-a', dst: 'peer-b' }),
  );
  a.close();
  b.close();
});

it('hosts a game over native sockets and transfers ownership on disconnect', async () => {
  const origin = await start();
  const sockets: WebSocket[] = [];
  const openGame = async (): Promise<{
    socket: WebSocket;
    messages: Array<Record<string, unknown>>;
  }> => {
    const socket = new WebSocket(`${origin.replace('http:', 'ws:')}/net/game`);
    sockets.push(socket);
    const messages: Array<Record<string, unknown>> = [];
    socket.addEventListener('message', (event) => {
      messages.push(JSON.parse(String(event.data)) as Record<string, unknown>);
    });
    await new Promise<void>((resolve, reject) => {
      socket.addEventListener('open', () => resolve(), { once: true });
      socket.addEventListener('error', () => reject(new Error('game socket failed')), {
        once: true,
      });
    });
    return { socket, messages };
  };
  const listings = async (): Promise<Array<Record<string, unknown>>> =>
    (await (await fetch(`${origin}/lan/rooms?net=lan`)).json()) as Array<Record<string, unknown>>;

  try {
    const owner = await openGame();
    owner.socket.send(
      JSON.stringify({
        type: 'create',
        mode: 'lan',
        name: 'Owner',
        voiceId: 'owner',
        config: {
          name: 'Socket room',
          mode: 'tdm',
          maxScore: 10,
          maxPlayers: 4,
          map: 'foundry',
          camera: 'free',
          visibility: 'public',
        },
      }),
    );
    await expect
      .poll(() => owner.messages.find((message) => message.type === 'created'))
      .toBeDefined();
    const created = owner.messages.find((message) => message.type === 'created');
    expect(created).toMatchObject({ type: 'created', id: 'owner', ownerId: 'owner' });
    expect(created?.code).toMatch(/^[A-Z0-9]{4}$/);
    const code = created?.code;
    expect(await listings()).toMatchObject([{ code, name: 'Socket room', players: 1, net: 'lan' }]);

    const guest = await openGame();
    guest.socket.send(
      JSON.stringify({ type: 'join', mode: 'lan', name: 'Guest', voiceId: 'guest', code }),
    );
    await expect
      .poll(() => guest.messages.find((message) => message.type === 'joined'))
      .toMatchObject({
        code,
        id: 'guest',
        ownerId: 'owner',
      });
    await expect.poll(async () => (await listings())[0]?.players).toBe(2);
    expect(await (await fetch(`${origin}/net/peerjs/peers`)).json()).toEqual([]);

    guest.socket.send(JSON.stringify({ type: 'command', command: 'addBot', team: 0 }));
    await expect
      .poll(() => guest.messages.find((message) => message.type === 'error'))
      .toMatchObject({
        message: 'Owner only',
      });

    owner.socket.close();
    await expect
      .poll(() => guest.messages.find((message) => message.type === 'owner'))
      .toEqual({
        type: 'owner',
        ownerId: 'guest',
      });
    await expect.poll(async () => (await listings())[0]?.players).toBe(1);
    guest.socket.send(JSON.stringify({ type: 'command', command: 'addBot', team: 0 }));
    await expect.poll(async () => (await listings())[0]?.players).toBe(2);

    guest.socket.close();
    await expect.poll(listings).toEqual([]);
  } finally {
    for (const socket of sockets) socket.close();
  }
});
