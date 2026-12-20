export function compileOptions(args: string[], platform: NodeJS.Platform): string[] {
  if (args.length > 1 || (args.length === 1 && args[0] !== '--windows')) {
    throw new Error('Usage: bun scripts/compile.ts [--windows]');
  }
  const windows = args[0] === '--windows';
  return [
    ...(windows ? ['--target=bun-windows-x64'] : []),
    '--outfile',
    windows || platform === 'win32' ? 'dist/shooty.exe' : 'dist/shooty',
  ];
}
