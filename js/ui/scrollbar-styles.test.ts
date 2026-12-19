import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('shared game scrollbars', () => {
  it('uses the operator picker colors and dimensions for both axes', () => {
    const css = readFileSync('assets/styles.css', 'utf8');
    expect(css).toMatch(/scrollbar-width:\s*thin/);
    expect(css).toMatch(
      /scrollbar-color:\s*var\(--ms-accent,\s*#ff7a1a\)\s+rgba\(10,\s*14,\s*20,\s*0\.8\)/,
    );
    expect(css).toMatch(/\*::-webkit-scrollbar\s*\{[^}]*width:\s*6px;[^}]*height:\s*6px/s);
    expect(css).toMatch(/\*::-webkit-scrollbar-thumb\s*\{[^}]*border-radius:\s*3px/s);
  });

  it('does not override the shared palette in the operator or loadout pickers', () => {
    for (const file of ['assets/menu/character.css', 'assets/menu/loadout.css']) {
      expect(readFileSync(file, 'utf8')).not.toMatch(
        /scrollbar-(?:color|width)|::-webkit-scrollbar/,
      );
    }
  });
});
