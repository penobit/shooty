import { describe, expect, it } from 'vitest';
import { blocksCharacterMove, type CharacterBody } from './character-collision.ts';

const body: CharacterBody = { x: 0, y: 0, z: 0, radius: 0.5, height: 1.8 };

describe('blocksCharacterMove', () => {
  it('blocks movement into an overlapping body but allows movement away', () => {
    expect(blocksCharacterMove(1.2, 0, 0.8, 0, 0, 0.5, 1.8, [body])).toBe(true);
    expect(blocksCharacterMove(0.8, 0, 1.2, 0, 0, 0.5, 1.8, [body])).toBe(false);
  });

  it('allows tangency and ignores bodies with no vertical overlap', () => {
    expect(blocksCharacterMove(2, 0, 1, 0, 0, 0.5, 1.8, [body])).toBe(false);
    expect(blocksCharacterMove(0.8, 0, 0.7, 0, 2, 0.5, 1.8, [body])).toBe(false);
    expect(blocksCharacterMove(0.8, 0, 0.7, 0, -2, 0.5, 1.8, [body])).toBe(false);
  });

  it('does not block a move that preserves distance inside an overlap', () => {
    expect(blocksCharacterMove(0.8, 0, 0, 0.8, 0, 0.5, 1.8, [body])).toBe(false);
  });
});
