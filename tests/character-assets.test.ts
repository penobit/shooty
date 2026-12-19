import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { SKIN_KEYS } from '../js/skins/definitions.ts';

it('includes every character portrait at its runtime URL in the production build', () => {
  const outDir = mkdtempSync(join(tmpdir(), 'shooty-build-'));
  try {
    const build = spawnSync('bun', ['run', 'build', '--outDir', outDir], { encoding: 'utf8' });
    expect(build.status, build.stderr).toBe(0);
    expect(build.stdout + build.stderr).not.toContain('INEFFECTIVE_DYNAMIC_IMPORT');
    for (const key of SKIN_KEYS) {
      const path = `assets/menu/characters/${key}.svg`;
      expect(readFileSync(join(outDir, path), 'utf8')).toBe(readFileSync(path, 'utf8'));
    }
  } finally {
    rmSync(outDir, { recursive: true, force: true });
  }
}, 60000);
