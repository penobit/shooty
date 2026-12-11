import * as THREE from 'three';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { EnemyUserData } from './enemy-ai.ts';
import { applyTraversalPose, sampleTraversalPose } from './traversal-pose.ts';
import type { TraversalKind } from './traversal.ts';

const KINDS: TraversalKind[] = ['vault', 'window', 'climb'];

type Builder = typeof import('../models/characters/enemy.ts').buildEnemyModel;
let build: Builder;

beforeAll(async () => {
  vi.stubGlobal('document', {
    createElement: () => ({
      width: 0,
      height: 0,
      getContext: () => ({
        createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
        putImageData: () => undefined,
        fillRect: () => undefined,
        drawImage: () => undefined,
      }),
    }),
  });
  build = (await import('../models/characters/enemy.ts')).buildEnemyModel;
});

// Tests share one module graph (isolate: false); never leak the fake document.
afterAll(() => vi.unstubAllGlobals());

function rig(): EnemyUserData {
  return build().userData as EnemyUserData;
}

function snapshot(u: EnemyUserData): number[] {
  const out: number[] = [];
  const joints = [
    u.hips,
    u.upper,
    u.head,
    u.legL,
    u.legR,
    u.kneeL,
    u.kneeR,
    u.footL,
    u.footR,
    u.armL,
    u.armR,
    u.elbowL,
    u.elbowR,
    u.handL,
    u.handR,
    u.gun,
  ];
  for (const j of joints) out.push(...j.position.toArray(), ...j.quaternion.toArray());
  return out;
}

/** Height of the hand above its shoulder in the torso frame. */
function handRise(u: EnemyUserData, side: 'L' | 'R'): number {
  u.upper.updateWorldMatrix(true, true);
  const shoulder = u[`arm${side}`];
  const hand = u[`hand${side}`];
  const s = u.upper.worldToLocal(shoulder.getWorldPosition(new THREE.Vector3()));
  const h = u.upper.worldToLocal(hand.getWorldPosition(new THREE.Vector3()));
  return h.y - s.y;
}

describe('applyTraversalPose', () => {
  it('leaves the rig untouched at weight 0', () => {
    for (const kind of KINDS) {
      const u = rig();
      const before = snapshot(u);
      applyTraversalPose(u, kind, 0.5, 0);
      expect(snapshot(u)).toEqual(before);
    }
  });

  it('raises both arms overhead during the climb reach', () => {
    const u = rig();
    const rest = handRise(u, 'L');
    applyTraversalPose(u, 'climb', 0.2, 1);
    expect(handRise(u, 'L')).toBeGreaterThan(rest + 0.5);
    expect(handRise(u, 'R')).toBeGreaterThan(rest + 0.5);
  });

  it('tucks the knees during a window dive', () => {
    const u = rig();
    const hip = u.legL.rotation.x;
    applyTraversalPose(u, 'window', 0.5, 1);
    expect(u.legL.rotation.x).toBeLessThan(hip - 1);
    expect(u.kneeR.rotation.x).toBeGreaterThan(1.5);
    expect(u.legR.rotation.x).toBeLessThan(-1);
    expect(u.hips.position.y).toBeLessThan(-0.2);
  });

  it('rolls onto one hand: free hand planted, body on its side, weapon arm not used', () => {
    const u = rig();
    // Obstacle top 0.1 m below the feet at the peak of the vault, hand 0.3 m ahead.
    applyTraversalPose(u, 'vault', 0.45, 1, { up: -0.1, fwd: 0.3 });
    u.upper.updateWorldMatrix(true, true);
    expect(sampleTraversalPose('vault', 0.45).roll).toBeLessThan(-1);
    // Torso is rolled well over: head sits to the free-hand side of the hips.
    const head = u.head.getWorldPosition(new THREE.Vector3());
    const hips = u.hips.localToWorld(new THREE.Vector3(0, 0.92, 0));
    expect(head.x - hips.x).toBeGreaterThan(0.5);
    // The free (left) hand is down on the obstacle, the weapon hand is not.
    const left = u.handL.getWorldPosition(new THREE.Vector3());
    const right = u.handR.getWorldPosition(new THREE.Vector3());
    expect(left.y).toBeLessThan(0.1);
    expect(right.y).toBeGreaterThan(left.y);
  });

  it('does not accumulate the vault roll across frames', () => {
    const u = rig();
    const root = u.hips.parent!;
    const frame = (t: number): void => {
      root.position.y = 0; // the avatar update re-sets the root height every frame
      applyTraversalPose(u, 'vault', t, 1, { up: -0.1, fwd: 0.3 });
    };
    frame(0.45);
    root.updateWorldMatrix(true, true);
    const foot = u.footR.getWorldPosition(new THREE.Vector3());
    const waist = u.hips.localToWorld(new THREE.Vector3(0, 0.92, 0));
    for (let i = 0; i < 60; i++) frame(0.45);
    root.updateWorldMatrix(true, true);
    expect(u.footR.getWorldPosition(new THREE.Vector3()).distanceTo(foot)).toBeLessThan(1e-6);
    expect(u.hips.localToWorld(new THREE.Vector3(0, 0.92, 0)).distanceTo(waist)).toBeLessThan(1e-6);
    // The waist stays above the feet' start position instead of sliding sideways.
    expect(Math.abs(waist.x)).toBeLessThan(1e-6);
    // Finishing the move leaves the rig upright with no sideways offset.
    frame(1);
    expect(root.rotation.z).toBeCloseTo(0, 6);
    expect(root.position.x).toBeCloseTo(0, 6);
  });

  it('rolls towards the free hand when the rig is mirrored', () => {
    const u = rig();
    const root = u.hips.parent!;
    root.scale.x = -1; // weapon in the left hand: the free hand is the rig's left, mirrored
    applyTraversalPose(u, 'vault', 0.45, 1, { up: -0.1, fwd: 0.3 });
    root.updateWorldMatrix(true, true);
    const head = u.head.getWorldPosition(new THREE.Vector3());
    const hand = u.handL.getWorldPosition(new THREE.Vector3());
    expect(Math.sign(head.x)).toBe(Math.sign(hand.x));
    expect(hand.y).toBeLessThan(0.1);
  });

  it('scrambles with alternating knees while pulling up a climb', () => {
    const early = sampleTraversalPose('climb', 0.42);
    const lead = early.lLh;
    const later = sampleTraversalPose('climb', 0.56);
    expect(lead).toBeLessThan(-0.8);
    expect(later.lRh).toBeLessThan(-0.8);
    expect(later.lLh).toBeGreaterThan(lead);
  });

  it('puts the wrists on the ledge while hanging', () => {
    const u = rig();
    // Ledge 1.7 m above the feet, 0.4 m ahead.
    applyTraversalPose(u, 'climb', 0.3, 1, { up: 1.7, fwd: 0.4 });
    u.upper.updateWorldMatrix(true, true);
    const wrist = u.handL.getWorldPosition(new THREE.Vector3());
    expect(wrist.y).toBeCloseTo(1.74, 1);
    expect(wrist.z).toBeCloseTo(0.48, 1);
  });

  it('blends partially for fractional weights', () => {
    const full = rig();
    const half = rig();
    applyTraversalPose(full, 'window', 0.5, 1);
    applyTraversalPose(half, 'window', 0.5, 0.5);
    expect(half.kneeL.rotation.x).toBeGreaterThan(0.2);
    expect(half.kneeL.rotation.x).toBeLessThan(full.kneeL.rotation.x);
  });

  it('is deterministic and finite across the whole move', () => {
    for (const kind of KINDS) {
      // Two rigs fed the same pose sequence must stay identical.
      const a = rig();
      const b = rig();
      for (let i = 0; i <= 20; i++) {
        const t = i / 20;
        applyTraversalPose(a, kind, t, 1);
        applyTraversalPose(b, kind, t, 1);
        const sa = snapshot(a);
        expect(sa).toEqual(snapshot(b));
        expect(sa.every(Number.isFinite)).toBe(true);
        for (const v of Object.values(sampleTraversalPose(kind, t))) {
          expect(Number.isFinite(v)).toBe(true);
        }
      }
    }
  });

  it('clamps out-of-range progress', () => {
    expect(sampleTraversalPose('climb', -1)).toEqual(sampleTraversalPose('climb', 0));
    expect({ ...sampleTraversalPose('climb', 2) }).toEqual({ ...sampleTraversalPose('climb', 1) });
  });
});
