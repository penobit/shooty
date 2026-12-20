import { spawn, type ChildProcess } from 'node:child_process';
import { createInterface } from 'node:readline';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export async function startGoServer(port: number): Promise<{ port: number; stop(): void }> {
  const directory = await mkdtemp(join(tmpdir(), 'shooty-dev-'));
  const binary = join(directory, process.platform === 'win32' ? 'shooty.exe' : 'shooty');
  const build = spawn('go', ['build', '-o', binary, '.'], { cwd: 'server/go', stdio: 'inherit' });
  try {
    await new Promise<void>((resolve, reject) => {
      build.once('error', reject);
      build.once('exit', (code) =>
        code === 0 ? resolve() : reject(new Error(`Go build failed (code ${code})`)),
      );
    });
  } catch (error) {
    await rm(directory, { recursive: true, force: true });
    throw error;
  }
  const child: ChildProcess = spawn(binary, ['--port', String(port)], {
    cwd: 'server/go',
    env: { ...process.env, SHOOTY_DEV: '1' },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  child.once('close', () => {
    void rm(directory, { recursive: true, force: true });
  });
  if (!child.stdout) throw new Error('Go server stdout unavailable');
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
    return {
      port: actualPort,
      stop: () => {
        child.kill('SIGTERM');
      },
    };
  } catch (error) {
    child.kill('SIGTERM');
    throw error;
  }
}
