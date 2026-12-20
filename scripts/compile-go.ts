import { cp, mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, resolve } from 'node:path';
import { spawn } from 'node:child_process';

const args = process.argv.slice(2);
if (args.some((arg) => arg !== '--windows') || new Set(args).size !== args.length) {
  throw new Error('Usage: bun scripts/compile-go.ts [--windows]');
}
const windows = args.includes('--windows');
const root = process.cwd();
const temp = await mkdtemp(resolve(tmpdir(), 'shooty-go-build-'));
try {
  await cp(resolve(root, 'server/go'), temp, { recursive: true });
  // The destination is newly created by mkdtemp and contains only our copied build inputs.
  await rm(resolve(temp, 'assets'), { recursive: true, force: true });
  await cp(resolve(root, 'dist'), resolve(temp, 'assets'), {
    recursive: true,
    filter: (source) => !['shooty', 'shooty.exe', 'compile-entry.ts'].includes(basename(source)),
  });
  const files = await readdir(resolve(temp, 'assets'));
  if (!files.includes('index.html')) throw new Error('Production build is missing index.html');
  const output = resolve(
    root,
    'dist',
    windows || process.platform === 'win32' ? 'shooty.exe' : 'shooty',
  );
  const child = spawn('go', ['build', '-trimpath', '-o', output, '.'], {
    cwd: temp,
    env: {
      ...process.env,
      ...(windows ? { GOOS: 'windows', GOARCH: 'amd64', CGO_ENABLED: '0' } : {}),
    },
    stdio: 'inherit',
  });
  const code = await new Promise<number>((resolveExit, reject) => {
    child.once('error', reject);
    child.once('exit', (status) => resolveExit(status ?? 1));
  });
  if (code !== 0) process.exitCode = code;
  else console.log(`Go executable built: ${output}`);
} finally {
  await rm(temp, { recursive: true, force: true });
}
