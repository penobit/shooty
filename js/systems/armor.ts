import * as THREE from 'three';
import { scene } from '../core/scene.ts';
import { player } from '../entities/player.ts';
import { createArmorPickupMesh } from '../entities/armor-pickups.ts';
import { game } from '../state.ts';
import { sounds } from '../audio/sounds.ts';
import { updateHUD, flashMessage } from '../ui/hud.ts';
import { updateArmorViewmodel, hideArmorViewmodel } from '../models/armor-viewmodel.ts';
import { setArmorBar, hideArmorBar } from '../ui/armor-bar.ts';
import { isThirdPerson } from './view-mode.ts';
import { applyPlate } from './vitals.ts';
import { createGrenadeMesh } from './grenade-effects.ts';
import { GRENADES } from '../weapons/grenades.ts';

export interface ArmorPickup {
  mesh: THREE.Object3D;
  floorY: number;
  phase: number;
  kind: 'armor' | 'primary' | 'secondary';
}

const MAX_ARMOR = 5;
const PICKUP_RADIUS = 1.5; // horizontal pickup distance
const PICKUP_FLOOR_TOL = 1.5; // max vertical difference between player's feet and pickup floor
const PICKUP_HOVER = 0.5; // height above the floor

// Armor use: a timed action. A plate is consumed and armor points restored only on completion.
export const ARMOR_USE_TIME = 3.5;
const LOWER_IN = 0.5; // gun (and its hands) leave the screen first, over this many seconds
const LOWER_OUT = 0.45; // the gun comes back only after the armor is gone, over this many seconds
const LOWER_RELEASE = 12; // rate (per second) the gun returns after a cancel

const pickups: ArmorPickup[] = []; // { mesh, floorY, phase }
let kills = 0;
let killsForDrop = rollKillsForDrop();

let useActive = false;
let useElapsed = 0; // seconds into the action
const cue = { draw: false, insert: false };
let lowerBlend = 0; // 0 = gun ready, 1 = gun fully lowered (read by weaponUpdate.js)

// Random integer 5..7
function rollKillsForDrop(): number {
  return 5 + Math.floor(Math.random() * 3);
}

// Called by shooting.js with the killed enemy's world position (position.y = floor height)
export function registerKill(position: THREE.Vector3): void {
  kills++;
  if (kills < killsForDrop) return;
  kills = 0;
  killsForDrop = rollKillsForDrop();
  spawnPickup(position);
}

function spawnPickup(position: THREE.Vector3): void {
  const kind = (['armor', 'primary', 'secondary'] as const)[Math.floor(Math.random() * 3)]!;
  const mesh =
    kind === 'armor'
      ? createArmorPickupMesh()
      : createGrenadeMesh(kind === 'primary' ? 'explosive' : (game.loadout.grenade ?? 'flash'));
  const floorY = position.y;
  mesh.position.set(position.x, floorY + PICKUP_HOVER, position.z);
  scene.add(mesh);
  pickups.push({ mesh, floorY, phase: Math.random() * Math.PI * 2, kind });
}

// Called after a plate is applied locally (multiplayer forwards it to the authoritative host).
let plateAppliedHandler: (() => void) | null = null;
export function setPlateAppliedHandler(fn: (() => void) | null): void {
  plateAppliedHandler = fn;
}

// A plate helps only when one is carried and the armor is not already full.
export function canUseArmorPlate(): boolean {
  return game.armor > 0 && player.armor < player.maxArmor;
}

// Key 4: starts the armor-use action (ends in finishArmorUse). Ignored while one is running.
export function useArmor(): boolean {
  if (!game.started || game.gameOver) return false;
  if (useActive) return false;
  if (!canUseArmorPlate()) return false;

  useActive = true;
  useElapsed = 0;
  cue.draw = cue.insert = false;
  return true;
}

export function isUsingArmor(): boolean {
  // dying ends the action: the world freezes on game over, so this is the only place it can be cleared
  if (useActive && game.gameOver) cancelArmorUse();
  return useActive;
}

// 0..1 over the action, 0 when idle
export function getArmorUseProgress(): number {
  return useActive ? Math.min(1, useElapsed / ARMOR_USE_TIME) : 0;
}

// 0..1 how far the gun is lowered out of view (eases in and out around the action)
export function getArmorLower(): number {
  return lowerBlend;
}

// Stops the action without spending a plate (used by weapon switching and death)
export function cancelArmorUse(): void {
  if (!useActive) return;
  useActive = false;
  useElapsed = 0;
  hideArmorPresentation();
}

function finishArmorUse(): void {
  useActive = false;
  useElapsed = 0;
  game.armor -= 1;
  // local prediction; in multiplayer the host confirms with its own vitals
  player.armor = Math.min(player.maxArmor, applyPlate(player.armor));
  hideArmorPresentation();
  sounds.reloadEnd();
  flashMessage('ARMOR APPLIED');
  updateHUD();
  plateAppliedHandler?.();
}

function hideArmorPresentation(): void {
  hideArmorViewmodel();
  hideArmorBar();
}

const smooth = (u: number): number => u * u * (3 - 2 * u);

// gun lowering envelope for an elapsed time e within the action
function lowerEnvelope(e: number): number {
  const inT = smooth(Math.min(1, e / LOWER_IN));
  const outT = smooth(Math.min(1, (ARMOR_USE_TIME - e) / LOWER_OUT));
  return Math.min(inT, outT);
}

function tickArmorUse(dt: number): void {
  if (useActive) {
    useElapsed += dt;
    if (useElapsed >= ARMOR_USE_TIME) finishArmorUse();
  }

  if (useActive) {
    lowerBlend = lowerEnvelope(useElapsed);
    const p = getArmorUseProgress();
    // the armor animation only plays between the gun lowering and the gun returning
    const q = (useElapsed - LOWER_IN) / (ARMOR_USE_TIME - LOWER_IN - LOWER_OUT);
    // First person shows the plate-hand viewmodel; third person animates the body instead.
    if (isThirdPerson()) hideArmorViewmodel();
    else updateArmorViewmodel(Math.min(1, Math.max(0, q)), q > 0 && q < 1);
    // sound cues: plate drawn, then slid into the vest
    if (q > 0.02 && !cue.draw) {
      cue.draw = true;
      sounds.switchWeapon();
    }
    if (q > 0.52 && !cue.insert) {
      cue.insert = true;
      sounds.reloadStart();
    }
    setArmorBar(p);
  } else {
    // returns to the ready pose smoothly (after a cancel) and snaps once close
    lowerBlend += (0 - lowerBlend) * (1 - Math.exp(-LOWER_RELEASE * dt));
    if (lowerBlend < 1e-3) lowerBlend = 0;
  }
}

// Animates pickups and collects any the player walks over
export function updateArmor(dt: number): void {
  tickArmorUse(dt);

  if (pickups.length === 0) return;

  const feetY = player.pos.y - player.stanceHeight;
  for (let i = pickups.length - 1; i >= 0; i--) {
    const p = pickups[i]!;
    p.phase += dt * 2.5;
    p.mesh.rotation.y += dt * 1.8;
    p.mesh.position.y = p.floorY + PICKUP_HOVER + Math.sin(p.phase) * 0.08;

    const dx = p.mesh.position.x - player.pos.x;
    const dz = p.mesh.position.z - player.pos.z;
    const close = Math.hypot(dx, dz) < PICKUP_RADIUS;
    const sameLevel = Math.abs(feetY - p.floorY) < PICKUP_FLOOR_TOL;
    if (close && sameLevel) {
      collectPickup(i);
    }
  }
}

function collectPickup(index: number): void {
  const [p] = pickups.splice(index, 1) as [ArmorPickup];
  scene.remove(p.mesh);
  if (p.kind === 'armor') {
    game.armor = Math.min(MAX_ARMOR, game.armor + 1);
    flashMessage(game.armor >= MAX_ARMOR ? 'ARMOR +1 (MAX)' : 'ARMOR +1');
  } else {
    const kind = p.kind === 'primary' ? 'explosive' : (game.loadout.grenade ?? 'flash');
    game.grenades[kind] = Math.min(GRENADES[kind].perLife, game.grenades[kind] + 1);
    flashMessage(
      `${p.kind === 'primary' ? 'PRIMARY' : 'SECONDARY'} GRENADE +1${game.grenades[kind] >= GRENADES[kind].perLife ? ' (MAX)' : ''}`,
    );
  }
  sounds.switchWeapon();
  updateHUD();
}

// New run: remove all pickups, restart the kill counter, and clear any armor action
export function resetArmor(): void {
  for (const p of pickups) scene.remove(p.mesh);
  pickups.length = 0;
  kills = 0;
  killsForDrop = rollKillsForDrop();
  useActive = false;
  useElapsed = 0;
  lowerBlend = 0;
  hideArmorPresentation();
}
