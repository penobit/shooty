import { readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { compileOptions } from './compile-options.ts';

const options = compileOptions(process.argv.slice(2), process.platform);

async function filesIn(directory: string, prefix = ''): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = await Promise.all(
    entries.map(async (entry) => {
      const path = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) return filesIn(join(directory, entry.name), path);
      return entry.isFile() ? [path] : [];
    }),
  );
  return files.flat().sort();
}

const files = await filesIn('dist');
if (!files.includes('index.html')) throw new Error('Production build is missing index.html');

const imports = files.map(
  (file, index) => `import file${index} from ${JSON.stringify(`./${file}`)} with { type: 'file' };`,
);
const entries = files.map((file, index) => `  [${JSON.stringify(file)}, Bun.file(file${index})],`);
const entry = [
  "import { startLanServer } from '../server/lan-server.ts';",
  "import { serverPort } from '../server/port.ts';",
  ...imports,
  'const embeddedFiles = new Map<string, Blob>([',
  ...entries,
  ']);',
  'startLanServer({ port: serverPort(process.argv.slice(2), process.env.PORT), serveFiles: true, embeddedFiles });',
  '',
].join('\n');
await writeFile('dist/compile-entry.ts', entry);

const build = Bun.spawn(['bun', 'build', '--compile', 'dist/compile-entry.ts', ...options], {
  stdout: 'inherit',
  stderr: 'inherit',
});
const exitCode = await build.exited;
if (exitCode !== 0) process.exit(exitCode);
