import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('multiplayer hub styles', () => {
  it('stacks the pickers in a single column', () => {
    const css = readFileSync('assets/menu/multiplayer.css', 'utf8');
    expect(css).toMatch(/#msg \.mm-pickers\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)/);
  });
});
