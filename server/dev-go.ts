import { spawn, type ChildProcess } from 'node:child_process';
import { watch } from 'node:fs';
import { createInterface } from 'node:readline';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const RELOAD_DELAY_MS = 150;
const GO_SOURCE = /(\.go|(^|[\\/])(go\.mod|go\.sum|maps\.json))$/;
const binaryName = process.platform === 'win32' ? 'shooty.exe' : 'shooty';

function isGoSource(file: string): boolean {
  return !file.endsWith('_test.go') && GO_SOURCE.test(file);
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function buildGo(root: string, output: string): Promise<void> {
  const build = spawn('go', ['build', '-o', output, '.'], { cwd: root, stdio: 'inherit' });
  return new Promise((resolve, reject) => {
    build.once('error', reject);
    build.once('exit', (code) =>
      code === 0 ? resolve() : reject(new Error(`Go build failed (code ${code})`)),
    );
  });
}

async function launch(
  root: string,
  binary: string,
  port: number,
): Promise<{ child: ChildProcess; port: number }> {
  const child = spawn(binary, ['--port', String(port)], {
    cwd: root,
    env: { ...process.env, SHOOTY_DEV: '1' },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  if (!child.stdout) {
    child.kill('SIGTERM');
    throw new Error('Go server stdout unavailable');
  }
  const lines = createInterface({ input: child.stdout });
  try {
    const actualPort = await new Promise<number>((resolve, reject) => {
      const onError = (error: Error): void => reject(error);
      const onExit = (code: number | null): void =>
        reject(new Error(`Go server exited before starting (code ${code})`));
      child.once('error', onError);
      child.once('exit', onExit);
      lines.on('line', (line) => {
        const match = /^SHOOTY_DEV_PORT=(\d+)$/.exec(line);
        if (!match?.[1]) return;
        child.off('error', onError);
        child.off('exit', onExit);
        resolve(Number(match[1]));
      });
    });
    return { child, port: actualPort };
  } catch (error) {
    child.kill('SIGTERM');
    throw error;
  }
}

function stopProcess(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve();
  return new Promise((resolve) => {
    child.once('exit', () => resolve());
    child.kill('SIGTERM');
  });
}

export async function startGoServer(
  port: number,
  root = 'server',
): Promise<{ port: number; stop(): void }> {
  const directory = await mkdtemp(join(tmpdir(), 'shooty-dev-'));
  let generation = 0;
  const nextBinary = (): string => join(directory, `${++generation}-${binaryName}`);

  let current: { child: ChildProcess; binary: string } | undefined;
  let serverPort = 0;
  let stopped = false;
  let busy = false;
  let pending = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  try {
    const binary = nextBinary();
    await buildGo(root, binary);
    const started = await launch(root, binary, port);
    current = { child: started.child, binary };
    serverPort = started.port;
  } catch (error) {
    await rm(directory, { recursive: true, force: true });
    throw error;
  }

  const reload = async (): Promise<void> => {
    const binary = nextBinary();
    try {
      await buildGo(root, binary);
    } catch (error) {
      console.error(`[go] ${message(error)}; keeping the running server`);
      await rm(binary, { force: true });
      return;
    }
    if (stopped) return;
    const previous = current;
    current = undefined;
    if (previous) {
      await stopProcess(previous.child);
      await rm(previous.binary, { force: true });
    }
    try {
      const started = await launch(root, binary, serverPort);
      if (stopped) {
        await stopProcess(started.child);
        return;
      }
      current = { child: started.child, binary };
      console.log(`[go] restarted on port ${serverPort}`);
    } catch (error) {
      console.error(`[go] restart failed: ${message(error)}`);
    }
  };

  const requestReload = async (): Promise<void> => {
    if (busy) {
      pending = true;
      return;
    }
    busy = true;
    try {
      do {
        pending = false;
        await reload();
      } while (pending && !stopped);
    } finally {
      busy = false;
    }
  };

  const watcher = watch(root, { recursive: true }, (_event, file) => {
    if (file && !isGoSource(file)) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = undefined;
      void requestReload();
    }, RELOAD_DELAY_MS);
  });

  return {
    port: serverPort,
    stop: () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      watcher.close();
      current?.child.kill('SIGTERM');
      void rm(directory, { recursive: true, force: true });
    },
  };
}
