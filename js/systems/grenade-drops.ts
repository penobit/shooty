import { scene } from '../core/scene.ts';
import { player } from '../entities/player.ts';
import { game } from '../state.ts';
import type { GrenadeDrop } from '../net/protocol.ts';
import { GRENADES } from '../weapons/grenades.ts';
import { createGrenadeMesh } from './grenade-effects.ts';
import type { Group } from 'three';
import { isTouchDevice } from './touch-session.ts';

const drops = new Map<number, { data: GrenadeDrop; mesh: Group }>();
let send: ((id: number, automatic: boolean) => void) | null = null;
let lastRequest = 0;

export function setGrenadePickupSender(sender: typeof send): void {
  send = sender;
}

export function syncGrenadeDrops(snapshot: GrenadeDrop[]): void {
  const ids = new Set(snapshot.map((drop) => drop.id));
  for (const [id, entry] of drops) {
    if (!ids.has(id)) {
      scene.remove(entry.mesh);
      drops.delete(id);
    }
  }
  for (const data of snapshot) {
    const existing = drops.get(data.id);
    if (existing) {
      existing.data = data;
      continue;
    }
    const mesh = createGrenadeMesh(data.kind);
    mesh.scale.setScalar(1.7);
    mesh.position.set(data.x, data.y + 0.5, data.z);
    scene.add(mesh);
    drops.set(data.id, { data, mesh });
  }
}

export function clearGrenadeDrops(): void {
  syncGrenadeDrops([]);
  send = null;
  lastRequest = 0;
}

function nearby(drop: GrenadeDrop): boolean {
  return (
    Math.hypot(player.pos.x - drop.x, player.pos.z - drop.z) < 1.5 &&
    Math.abs(player.pos.y - player.stanceHeight - drop.y) < 1.5
  );
}

function swapTarget(): GrenadeDrop | undefined {
  return [...drops.values()]
    .map(({ data }) => data)
    .find(
      (drop) =>
        drop.kind !== 'explosive' &&
        drop.kind !== (game.loadout.grenade ?? 'flash') &&
        nearby(drop),
    );
}

export function hasGrenadeSwapTarget(): boolean {
  return send !== null && swapTarget() !== undefined;
}

export function interactGrenadeDrop(): boolean {
  const target = swapTarget();
  if (!target || !send) return false;
  send(target.id, false);
  return true;
}

export function updateGrenadeDrops(dt: number, active: boolean): void {
  for (const { mesh } of drops.values()) mesh.rotation.y += dt * 1.8;
  if (!active || !send) return;
  const now = performance.now();
  if (now - lastRequest >= 250) {
    const drop = [...drops.values()]
      .map((entry) => entry.data)
      .find(
        (entry) =>
          nearby(entry) &&
          (entry.kind === 'explosive' || entry.kind === (game.loadout.grenade ?? 'flash')) &&
          game.grenades[entry.kind] < GRENADES[entry.kind].perLife,
      );
    if (drop) {
      lastRequest = now;
      send(drop.id, true);
    }
  }
  const target = swapTarget();
  const prompt = document.getElementById('weaponPickupPrompt');
  if (target && prompt) {
    prompt.hidden = false;
    prompt.textContent = `${isTouchDevice() ? '' : '[F] '}Swap for ${GRENADES[target.kind].name}`;
  }
}
