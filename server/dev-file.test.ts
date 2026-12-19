import { describe, expect, it } from 'vitest';
import { isTestFile } from './dev-file.ts';

describe('development test file detection', () => {
  it.each(['js/game.test.ts', 'js/game.spec.tsx', 'tests/game.test.js', 'tests/game.spec.mjs'])(
    'ignores %s',
    (path) => expect(isTestFile(path)).toBe(true),
  );

  it.each(['js/game.ts', 'js/test.ts', 'js/game.test-helper.ts'])('does not ignore %s', (path) =>
    expect(isTestFile(path)).toBe(false),
  );
});
