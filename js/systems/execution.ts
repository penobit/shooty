import * as THREE from 'three';
import { enemies } from '../entities/enemies.ts';
import { player } from '../entities/player.ts';
import { damageSoloEnemy } from './shooting.ts';
import { executionPositionValid } from './execution-geometry.ts';
import { getExecutionType } from '../settings/execution.ts';
import {
  isExecutionPresentationActive,
  startSoloExecutionPresentation,
} from './execution-coordinator.ts';

export function trySoloExecution(): void {
  if (isExecutionPresentationActive()) return;
  const from = {
    x: player.pos.x,
    y: player.pos.y - player.stanceHeight,
    z: player.pos.z,
    yaw: player.yaw,
  };
  const target = enemies
    .filter(
      (enemy) =>
        !enemy.userData.dead &&
        executionPositionValid(from, {
          x: enemy.position.x,
          y: enemy.position.y,
          z: enemy.position.z,
          yaw: enemy.rotation.y + Math.PI,
        }),
    )
    .sort(
      (a, b) => a.position.distanceToSquared(player.pos) - b.position.distanceToSquared(player.pos),
    )[0];
  if (!target) return;
  const dir = new THREE.Vector3(
    target.position.x - from.x,
    0,
    target.position.z - from.z,
  ).normalize();
  startSoloExecutionPresentation(target, getExecutionType(), () => {
    if (enemies.includes(target) && !target.userData.dead) {
      damageSoloEnemy(target, 10000, false, { dir, damage: 10000 });
    }
  });
}
