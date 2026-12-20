import { describe, expect, it } from 'vitest';
import { compileOptions } from './compile-options.ts';

describe('compileOptions', () => {
  it('uses the native executable name by default', () => {
    expect(compileOptions([], 'linux')).toEqual(['--outfile', 'dist/shooty']);
    expect(compileOptions([], 'win32')).toEqual(['--outfile', 'dist/shooty.exe']);
  });

  it('selects the Windows x64 target and executable name', () => {
    expect(compileOptions(['--windows'], 'linux')).toEqual([
      '--target=bun-windows-x64',
      '--outfile',
      'dist/shooty.exe',
    ]);
  });

  it('rejects unknown or repeated arguments', () => {
    expect(() => compileOptions(['--other'], 'linux')).toThrow();
    expect(() => compileOptions(['--windows', '--windows'], 'linux')).toThrow();
  });
});
