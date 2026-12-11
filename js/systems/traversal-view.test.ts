import { describe, expect, it } from 'vitest';
import { traversalCameraOffset } from './traversal-view.ts';
import type { TraversalKind } from './traversal.ts';

const KINDS: TraversalKind[] = ['vault', 'window', 'climb'];

describe('traversalCameraOffset', () => {
  it.each(KINDS)('is exactly zero at the endpoints for %s', (kind) => {
    for (const t of [0, 1]) {
      const o = traversalCameraOffset(kind, t);
      expect(Math.abs(o.y)).toBe(0);
      expect(Math.abs(o.pitch)).toBe(0);
      expect(Math.abs(o.roll)).toBe(0);
    }
  });

  it.each(KINDS)('stays bounded and continuous for %s', (kind) => {
    let prev = traversalCameraOffset(kind, 0);
    for (let i = 1; i <= 200; i++) {
      const o = traversalCameraOffset(kind, i / 200);
      expect(Math.abs(o.pitch)).toBeLessThanOrEqual(0.4);
      expect(Math.abs(o.roll)).toBeLessThanOrEqual(0.1);
      expect(Math.abs(o.y)).toBeLessThanOrEqual(0.15);
      expect(Math.abs(o.pitch - prev.pitch)).toBeLessThan(0.03);
      expect(Math.abs(o.roll - prev.roll)).toBeLessThan(0.01);
      expect(Math.abs(o.y - prev.y)).toBeLessThan(0.02);
      prev = o;
    }
  });

  it('clamps out-of-range progress', () => {
    expect(traversalCameraOffset('vault', -1).pitch).toBe(0);
    expect(traversalCameraOffset('climb', 2).pitch).toBe(0);
  });

  it('pitches down for vault and window', () => {
    expect(traversalCameraOffset('vault', 0.45).pitch).toBeLessThan(-0.1);
    const w = traversalCameraOffset('window', 0.5);
    expect(w.pitch).toBeLessThan(-0.2);
    expect(w.y).toBeLessThan(0);
  });

  it('looks up while reaching then down hard while pushing over the edge on climb', () => {
    expect(traversalCameraOffset('climb', 0.25).pitch).toBeGreaterThan(0.1);
    expect(traversalCameraOffset('climb', 0.72).pitch).toBeLessThan(-0.3);
    expect(traversalCameraOffset('climb', 0.4).roll).toBeGreaterThan(0.03);
  });
});
