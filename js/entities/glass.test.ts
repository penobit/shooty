import * as THREE from 'three';
import { afterEach, expect, it } from 'vitest';
import { clearGlass, createGlassPane, damageGlass, glassTargets, updateGlass } from './glass.ts';
import type { WindowDef } from '../maps/types.ts';

const windowDef: WindowDef = { x: 2, z: -4, length: 2, height: 1.2, y: 1.5, axis: 'x' };

afterEach(() => clearGlass());

it('cracks a pane for the first hits and shatters it on the last one', () => {
  const group = createGlassPane(windowDef);
  const pane = group.children[0] as THREE.Mesh;
  const point = new THREE.Vector3(windowDef.x, windowDef.y, windowDef.z);

  expect(glassTargets).toContain(pane);
  for (let hit = 1; hit < 4; hit++) {
    expect(damageGlass(pane, point)).toBe(true);
    expect(group.children).toContain(pane);
    expect(glassTargets).toContain(pane);
  }

  expect(damageGlass(pane, point)).toBe(true);
  expect(group.children).not.toContain(pane);
  expect(glassTargets).not.toContain(pane);
  expect(group.children.length).toBeGreaterThan(0);
});

it('drops the shards and removes them after a few seconds', () => {
  const scene = new THREE.Scene();
  const group = createGlassPane(windowDef);
  scene.add(group);
  const pane = group.children[0] as THREE.Mesh;
  const point = new THREE.Vector3(windowDef.x, windowDef.y, windowDef.z);
  for (let hit = 0; hit < 4; hit++) damageGlass(pane, point);

  const shard = group.children[0] as THREE.Mesh;
  const startY = shard.position.y;
  updateGlass(0.2);
  expect(shard.position.y).toBeLessThan(startY);

  updateGlass(10);
  expect(group.children).toHaveLength(0);
  expect(group.parent).toBeNull();
});

it('ignores objects that are not glass panes', () => {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
  expect(damageGlass(mesh, new THREE.Vector3())).toBe(false);
});
