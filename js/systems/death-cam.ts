import * as THREE from 'three';
import { camera } from '../core/scene.ts';
import { gunGroup } from '../models/weapons/viewmodel.ts';
import { updateScope } from '../ui/scope.ts';

// Death camera. The moment the player dies the camera detaches from the body and stays
// at the death position while the player falls. Once the fall settles it swings (and
// zooms in) onto the enemy who got the kill, holds on them, and only then does the
// caller reveal the respawn countdown / game-over screen.

const FALL_TIME = 0.6; // camera detached while the body drops
const ZOOM_TIME = 0.8; // swing + zoom onto the killer
const SHOW_TIME = 0.9; // hold on the killer so their position registers
const KILLER_DISTANCE = 3.2; // camera stands this far from the killer
const KILLER_EYE = 1.45; // height on the killer model the camera looks at

type Phase = 'fall' | 'zoom' | 'show' | 'done';

let active = false;
let phase: Phase = 'done';
let t = 0;
let hasTarget = false;

const startPos = new THREE.Vector3();
const startQuat = new THREE.Quaternion();
const targetPos = new THREE.Vector3();
const targetQuat = new THREE.Quaternion();
const lookAt = new THREE.Vector3();
const awayDir = new THREE.Vector3();
const viewMatrix = new THREE.Matrix4();
let killerPos: THREE.Vector3 | null = null;
let killerEl: HTMLElement | null = null;

function setKillerLabel(name: string | undefined): void {
  if (typeof document === 'undefined') return;
  if (!killerEl) {
    const el = document.createElement('div');
    el.id = 'deathKiller';
    el.style.cssText =
      'position:fixed;left:50%;top:14%;transform:translateX(-50%);display:none;' +
      'color:#ff5a5a;font:bold 26px sans-serif;letter-spacing:3px;text-align:center;' +
      'text-shadow:0 2px 10px #000;pointer-events:none;z-index:25;white-space:nowrap;';
    document.body.appendChild(el);
    killerEl = el;
  }
  if (name) {
    killerEl.textContent = 'KILLED BY ' + name.toUpperCase();
    killerEl.style.display = 'block';
  } else {
    killerEl.style.display = 'none';
  }
}

export function isDeathCamActive(): boolean {
  return active;
}

// True once the camera has finished holding on the killer (or immediately when there
// was no killer to show). Callers use this to reveal the respawn / game-over screen.
export function isDeathCamComplete(): boolean {
  return phase === 'done';
}

function smooth(k: number): number {
  const c = THREE.MathUtils.clamp(k, 0, 1);
  return c * c * (3 - 2 * c);
}

// Re-aims at the killer's current position so the reveal tracks them if they move.
function updateTarget(): void {
  if (!killerPos) return;
  targetPos.copy(killerPos).addScaledVector(awayDir, KILLER_DISTANCE);
  targetPos.y = killerPos.y + KILLER_EYE;
  lookAt.copy(killerPos);
  lookAt.y += KILLER_EYE;
  viewMatrix.lookAt(targetPos, lookAt, camera.up);
  targetQuat.setFromRotationMatrix(viewMatrix);
}

export function startDeathCam(killer?: THREE.Vector3, killerName?: string): void {
  if (active) return;
  active = true;
  t = 0;
  phase = 'fall';
  killerPos = killer ?? null;
  hasTarget = killerPos !== null;
  setKillerLabel(killerName);

  // Detach: freeze the view where the player died. Nothing follows the falling body.
  startPos.copy(camera.position);
  startQuat.copy(camera.quaternion);

  if (killerPos) {
    awayDir.copy(startPos).sub(killerPos);
    awayDir.y = 0;
    if (awayDir.lengthSq() < 1e-4) awayDir.set(0, 0, 1);
    awayDir.normalize();
    updateTarget();
  }

  updateScope(0, 0);
  gunGroup.visible = false;
}

export function updateDeathCam(dt: number): void {
  if (!active) return;
  t += dt;

  if (phase === 'fall') {
    // The camera does not fall with the player; it waits for the body to settle.
    camera.position.copy(startPos);
    camera.quaternion.copy(startQuat);
    if (t >= FALL_TIME) {
      t -= FALL_TIME;
      phase = hasTarget ? 'zoom' : 'done';
      if (phase === 'done') setKillerLabel(undefined);
    }
    return;
  }

  if (phase === 'zoom') {
    const k = smooth(t / ZOOM_TIME);
    updateTarget();
    camera.position.lerpVectors(startPos, targetPos, k);
    camera.quaternion.slerpQuaternions(startQuat, targetQuat, k);
    if (t >= ZOOM_TIME) {
      t -= ZOOM_TIME;
      phase = 'show';
    }
    return;
  }

  if (phase === 'show') {
    updateTarget();
    camera.position.copy(targetPos);
    camera.quaternion.copy(targetQuat);
    if (t >= SHOW_TIME) {
      t = 0;
      phase = 'done';
      setKillerLabel(undefined);
    }
  }
}

export function resetDeathCam(): void {
  setKillerLabel(undefined);
  if (!active) return;
  active = false;
  phase = 'done';
  t = 0;
  hasTarget = false;
  killerPos = null;
  camera.rotation.z = 0;
  gunGroup.visible = true;
}
