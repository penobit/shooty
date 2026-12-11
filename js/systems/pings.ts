import * as THREE from 'three';
import { camera, scene } from '../core/scene.ts';
import { enemies } from '../entities/enemies.ts';
import { game } from '../state.ts';
import { getGroundHeight } from '../world/map.ts';
import { castImpactRay, getImpactTargets } from '../core/raycaster.ts';
import { getAvatar, getAvatarHitMeshes } from '../net/remote-players.ts';
import { isFriendlyTeam, sendMultiplayerPing } from './mp-game.ts';
import type { PingTarget } from '../net/protocol.ts';
import { getSoloPingFeed } from '../ui/components/ping-feed.ts';

const DURATION = 6000;
const BAR_HEIGHT = 1.7;
const BAR_GROW_MS = 350;
const TOP_POP_MS = 220;
const direction = new THREE.Vector3();
interface Marker {
  target: PingTarget;
  sprite: THREE.Sprite;
  bar?: THREE.Mesh<THREE.CylinderGeometry, THREE.MeshBasicMaterial>;
  groundY?: number;
  started: number;
  expires: number;
}
const markers = new Map<string, Marker>();

function makeMarker(enemy: boolean): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = enemy ? '#df1025' : '#f5cb4b';
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(32, 4);
    ctx.lineTo(58, 32);
    ctx.lineTo(32, 60);
    ctx.lineTo(6, 32);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  const material = new THREE.SpriteMaterial({
    map: new THREE.CanvasTexture(canvas),
    transparent: true,
    depthTest: false,
    depthWrite: false,
    fog: false,
  });
  const sprite = new THREE.Sprite(material);
  sprite.scale.setScalar(enemy ? 0.38 : 0.65);
  sprite.renderOrder = 1001;
  scene.add(sprite);
  return sprite;
}

function makeBar(): THREE.Mesh<THREE.CylinderGeometry, THREE.MeshBasicMaterial> {
  const bar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.025, 0.025, 1, 6),
    new THREE.MeshBasicMaterial({
      color: 0xf5cb4b,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      fog: false,
    }),
  );
  bar.renderOrder = 1000;
  scene.add(bar);
  return bar;
}

function remove(key: string): void {
  const marker = markers.get(key);
  if (!marker) return;
  scene.remove(marker.sprite);
  marker.sprite.material.map?.dispose();
  marker.sprite.material.dispose();
  if (marker.bar) {
    scene.remove(marker.bar);
    marker.bar.geometry.dispose();
    marker.bar.material.dispose();
  }
  markers.delete(key);
}

export function clearPings(): void {
  for (const key of [...markers.keys()]) remove(key);
  getSoloPingFeed()?.clear();
}

export function acceptPing(target: PingTarget): void {
  const key = target.kind === 'place' ? 'place' : `enemy:${target.id}`;
  remove(key);
  const sprite = makeMarker(target.kind === 'enemy');
  const started = performance.now();
  markers.set(key, {
    target,
    sprite,
    ...(target.kind === 'place'
      ? { bar: makeBar(), groundY: getGroundHeight(target.x, target.z, target.y) }
      : {}),
    started,
    expires: started + DURATION,
  });
  updatePings();
}

export function pingAtCrosshair(): void {
  camera.getWorldDirection(direction);
  const actors: THREE.Object3D[] = [];
  if (game.mode === 'mp') actors.push(...getAvatarHitMeshes());
  else {
    for (const enemy of enemies) {
      enemy.traverseVisible((child) => {
        if (child instanceof THREE.Mesh) {
          child.userData.pingEnemy = enemy;
          actors.push(child);
        }
      });
    }
  }
  const hit = castImpactRay(camera.position, direction, getImpactTargets(actors), 100);
  if (hit && game.mode === 'mp') {
    const id = hit.object.userData.playerId;
    if (typeof id === 'string') {
      const avatar = getAvatar(id);
      if (avatar && !isFriendlyTeam(avatar.team)) {
        sendMultiplayerPing({ kind: 'enemy', id });
        return;
      }
    }
  }
  if (hit && game.mode !== 'mp') {
    const enemy = hit.object.userData.pingEnemy;
    if (enemy instanceof THREE.Group) {
      acceptPing({ kind: 'enemy', id: enemy.uuid });
      getSoloPingFeed()?.show(enemy.name || 'an enemy');
      return;
    }
  }
  const point = hit?.point ?? camera.position.clone().addScaledVector(direction, 80);
  const target: PingTarget = { kind: 'place', x: point.x, y: point.y, z: point.z };
  if (game.mode === 'mp') sendMultiplayerPing(target);
  else {
    acceptPing(target);
    getSoloPingFeed()?.show('a place');
  }
}

export function updatePings(): void {
  const now = performance.now();
  for (const [key, marker] of markers) {
    if (now >= marker.expires) {
      remove(key);
      continue;
    }
    const target = marker.target;
    if (target.kind === 'place') {
      const age = now - marker.started;
      const grow = Math.min(1, age / BAR_GROW_MS);
      const easedGrow = 1 - (1 - grow) ** 3;
      const height = Math.max(0.001, BAR_HEIGHT * easedGrow);
      const groundY = marker.groundY ?? target.y;
      if (marker.bar) {
        marker.bar.scale.y = height;
        marker.bar.position.set(target.x, groundY + height / 2, target.z);
      }
      marker.sprite.position.set(target.x, groundY + BAR_HEIGHT + 0.12, target.z);
      const pop = Math.max(0, Math.min(1, (age - BAR_GROW_MS) / TOP_POP_MS));
      const overshoot = 1 + 2.70158 * (pop - 1) ** 3 + 1.70158 * (pop - 1) ** 2;
      marker.sprite.scale.setScalar(0.65 * overshoot);
      marker.sprite.visible = pop > 0;
    } else {
      const avatar = game.mode === 'mp' ? getAvatar(target.id) : null;
      const enemy =
        game.mode === 'mp'
          ? avatar?.group
          : enemies.find((candidate) => candidate.uuid === target.id);
      if ((avatar && avatar.dead) || (game.mode !== 'mp' && (!enemy || !enemy.parent))) {
        remove(key);
        continue;
      }
      if (!enemy || !enemy.visible || !enemy.parent) {
        marker.sprite.visible = false;
        continue;
      }
      marker.sprite.visible = true;
      marker.sprite.position.copy(enemy.position).add(new THREE.Vector3(0, 2.45, 0));
    }
  }
}

export function getPings(): readonly PingTarget[] {
  return [...markers.values()].map((marker) => marker.target);
}
