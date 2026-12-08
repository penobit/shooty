import { expect, it } from 'vitest';
import * as THREE from 'three';
import { player } from './player.ts';

it('starts alive at standing eye height with independent position and slide vectors', () => {
  expect(player.pos).toBeInstanceOf(THREE.Vector3);
  expect(player.pos.y).toBe(player.stanceHeight);
  expect(player.hp).toBe(player.maxHp);
  expect(player.onGround).toBe(true);
  expect(player.slideDirection).not.toBe(player.pos);
});
