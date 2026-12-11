import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Group, Vector3 } from 'three';

const f = vi.hoisted(() => ({ collide: vi.fn((): boolean => false) }));
vi.mock('../world/collision.ts', () => ({ collidesWithWall: f.collide }));

import {
  applyHitReaction,
  clearHitReactions,
  getHitReactionMagnitude,
  updateHitReactions,
} from './hit-reactions.ts';

function makeEnemy(): { enemy: Group; head: Group; upper: Group; legL: Group; pose: () => void } {
  const enemy = new Group();
  const hips = new Group();
  const upper = new Group();
  const head = new Group();
  const legL = new Group();
  const legR = new Group();
  const kneeL = new Group();
  const kneeR = new Group();
  upper.add(head);
  hips.add(legL, legR);
  legL.add(kneeL);
  legR.add(kneeR);
  enemy.add(hips, upper);
  enemy.userData = {
    dead: false,
    radius: 0.4,
    hips,
    upper,
    head,
    legL,
    legR,
    kneeL,
    kneeR,
    footL: new Group(),
    footR: new Group(),
  };
  // Mimic the AI rig: absolute poses written every frame.
  const pose = (): void => {
    upper.rotation.set(0.03, 0.1, 0);
    head.rotation.set(0.05, 0.2, 0);
    hips.position.y = -0.02;
    kneeL.rotation.set(0.3, 0, 0);
    kneeR.rotation.set(0.1, 0, 0);
  };
  pose();
  return { enemy, head, upper, legL, pose };
}

function run(pose: () => void, seconds: number): void {
  for (let i = 0; i < seconds * 60; i++) {
    pose();
    updateHitReactions(1 / 60);
  }
}

describe('hit reactions', () => {
  beforeEach(() => {
    clearHitReactions();
    f.collide.mockReturnValue(false);
  });

  it('flinches the upper body away along the shot then decays to the base pose', () => {
    const { enemy, upper, pose } = makeEnemy();
    pose();
    const base = upper.quaternion.clone();
    applyHitReaction(enemy, new Vector3(0, 0, 1), 40, upper);
    pose();
    updateHitReactions(1 / 60);
    for (let i = 0; i < 6; i++) {
      pose();
      updateHitReactions(1 / 60);
    }
    expect(upper.quaternion.angleTo(base)).toBeGreaterThan(0.02);
    run(pose, 1.5);
    pose();
    const settledBase = upper.quaternion.clone();
    expect(getHitReactionMagnitude(enemy)).toBe(0);
    updateHitReactions(1 / 60);
    expect(upper.quaternion.angleTo(settledBase)).toBeLessThan(1e-6);
  });

  it('snaps the head harder on a head hit and dips the hips on a leg hit', () => {
    const a = makeEnemy();
    a.pose();
    const headBase = a.head.quaternion.clone();
    applyHitReaction(a.enemy, new Vector3(0, 0, 1), 40, a.head);
    let headPeak = 0;
    for (let i = 0; i < 20; i++) {
      a.pose();
      updateHitReactions(1 / 60);
      headPeak = Math.max(headPeak, a.head.quaternion.angleTo(headBase));
    }
    const b = makeEnemy();
    b.pose();
    const hb = b.head.quaternion.clone();
    applyHitReaction(b.enemy, new Vector3(0, 0, 1), 40, b.upper);
    let torsoHeadPeak = 0;
    for (let i = 0; i < 20; i++) {
      b.pose();
      updateHitReactions(1 / 60);
      torsoHeadPeak = Math.max(torsoHeadPeak, b.head.quaternion.angleTo(hb));
    }
    expect(headPeak).toBeGreaterThan(torsoHeadPeak);

    const c = makeEnemy();
    const hips = (c.enemy.userData as { hips: Group }).hips;
    c.pose();
    applyHitReaction(c.enemy, new Vector3(0, 0, 1), 40, c.legL);
    let minY = 0;
    for (let i = 0; i < 20; i++) {
      c.pose();
      updateHitReactions(1 / 60);
      minY = Math.min(minY, hips.position.y + 0.02);
    }
    expect(minY).toBeLessThan(-0.01);
  });

  it('does not drift after many hits', () => {
    const { enemy, upper, head, pose } = makeEnemy();
    pose();
    const uBase = upper.quaternion.clone();
    const hBase = head.quaternion.clone();
    for (let i = 0; i < 200; i++) {
      applyHitReaction(
        enemy,
        new Vector3(Math.sin(i), 0, Math.cos(i)),
        30 + (i % 5) * 20,
        i % 2 ? head : upper,
      );
      run(pose, 0.05);
    }
    run(pose, 2);
    pose();
    expect(upper.quaternion.angleTo(uBase)).toBeLessThan(1e-6);
    expect(head.quaternion.angleTo(hBase)).toBeLessThan(1e-6);
  });

  it('does not drift when the rig does not rewrite the pose', () => {
    const { enemy, upper, pose } = makeEnemy();
    pose();
    const base = upper.quaternion.clone();
    applyHitReaction(enemy, new Vector3(0, 0, 1), 50, upper);
    for (let i = 0; i < 120; i++) updateHitReactions(1 / 60);
    expect(upper.quaternion.angleTo(base)).toBeLessThan(1e-4);
  });

  it('staggers the root a little, but never into walls', () => {
    const a = makeEnemy();
    applyHitReaction(a.enemy, new Vector3(0, 0, 1), 60, a.upper);
    run(a.pose, 1);
    expect(a.enemy.position.z).toBeGreaterThan(0.03);
    expect(a.enemy.position.z).toBeLessThan(0.3);

    const b = makeEnemy();
    f.collide.mockReturnValue(true);
    applyHitReaction(b.enemy, new Vector3(0, 0, 1), 60, b.upper);
    run(b.pose, 1);
    expect(b.enemy.position.length()).toBe(0);
  });

  it('ignores dead enemies', () => {
    const { enemy, upper, pose } = makeEnemy();
    (enemy.userData as { dead: boolean }).dead = true;
    applyHitReaction(enemy, new Vector3(0, 0, 1), 60, upper);
    expect(getHitReactionMagnitude(enemy)).toBe(0);
    run(pose, 0.2);
    expect(enemy.position.length()).toBe(0);
  });

  it('drops reactions of enemies that die mid-flinch', () => {
    const { enemy, upper, pose } = makeEnemy();
    applyHitReaction(enemy, new Vector3(0, 0, 1), 60, upper);
    (enemy.userData as { dead: boolean }).dead = true;
    run(pose, 0.2);
    expect(enemy.position.length()).toBe(0);
  });
});
