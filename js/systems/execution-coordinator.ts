import * as THREE from 'three';
import { camera } from '../core/scene.ts';
import { player } from '../entities/player.ts';
import { gunGroup } from '../models/weapons/viewmodel.ts';
import { getAvatar } from '../net/remote-players.ts';
import type { HostMsg } from '../net/protocol.ts';
import { mapColliders } from '../world/map.ts';
import { updateScope } from '../ui/scope.ts';
import { sounds } from '../audio/sounds.ts';
import { toListenerSpace } from '../audio/spatial.ts';
import {
  positionExecutionCamera,
  neckSnapAlignment,
  applyExecutionPose,
  applyNeckSnapGrip,
  applySlitThroatGrip,
  applyExecutionPistol,
  EXECUTION_PISTOL_SHOT,
  executionFall,
  executionHeadPoint,
  executionVictimPosition,
  type ExecutionRole,
  type ExecutionStyle,
} from './execution-presentation.ts';
import { resetThirdPersonCamera } from './third-person-camera.ts';
import { HIP_FOV } from './ads.ts';
import type { EnemyUserData } from './enemy-ai.ts';

export const EXECUTION_PRESENTATION_DURATION = 2;
const KICK_PRESENTATION_DURATION = 2.65;
const EXECUTION_FOV = 60;
type ExecutionEvent = Extract<HostMsg, { t: 'execution' }>;
interface Actor {
  position: THREE.Vector3;
  yaw: number;
}
interface ActiveExecution {
  event: ExecutionEvent;
  localId: string;
  attacker: Actor;
  victim: Actor;
  elapsed: number;
  cameraOwned: boolean;
  gunVisible: boolean;
  soloTarget?: THREE.Group;
  soloTargetGunVisible?: boolean;
  onComplete?: () => void;
}

/** Start a solo cinematic. Completion is distinct from cancellation and runs once. */
export function startSoloExecutionPresentation(
  target: THREE.Group,
  kind: ExecutionStyle,
  onComplete: () => void,
): boolean {
  if (active) return false;
  const rig = target.userData as EnemyUserData;
  const attacker = actor('solo', 'solo');
  if (!attacker) return false;
  active = {
    event: { t: 'execution', attacker: 'solo', target: 'solo-target', kind },
    localId: 'solo',
    attacker,
    victim: { position: target.position.clone(), yaw: target.rotation.y - Math.PI },
    elapsed: 0,
    cameraOwned: true,
    gunVisible: gunGroup.visible,
    soloTarget: target,
    soloTargetGunVisible: rig.gun.visible,
    onComplete,
  };
  return true;
}

/** Pose the stationary solo target after its usual animation has stopped. */
export function poseSoloExecutionTarget(): void {
  if (!active?.soloTarget) return;
  const target = active.soloTarget;
  const rig = target.userData as EnemyUserData;
  const actor = getExecutionActor(active.event.target);
  if (!actor) return;
  target.position.copy(actor.position);
  target.rotation.set(actor.bodyPitch, actor.yaw + Math.PI, 0, 'YXZ');
  rig.gun.visible = false;
  poseExecutionActor(rig, actor);
}
let active: ActiveExecution | null = null;
const observed = new Set<ActiveExecution>();

function actor(id: string, localId: string): Actor | null {
  if (id === localId)
    return {
      position: new THREE.Vector3(player.pos.x, player.pos.y - player.stanceHeight, player.pos.z),
      yaw: player.yaw,
    };
  const av = getAvatar(id);
  return av?.hasPose
    ? { position: av.group.position.clone(), yaw: av.group.rotation.y - Math.PI }
    : null;
}

/** Forward the authoritative event here before processing its associated kill. */
export function startExecutionPresentation(event: ExecutionEvent, localId: string): boolean {
  const fromAnchor = ({
    x,
    y,
    z,
    yaw,
  }: NonNullable<ExecutionEvent['start']>['attacker']): Actor => ({
    position: new THREE.Vector3(x, y, z),
    yaw,
  });
  const attacker = event.start ? fromAnchor(event.start.attacker) : actor(event.attacker, localId);
  const victim = event.start ? fromAnchor(event.start.target) : actor(event.target, localId);
  if (!attacker || !victim || event.attacker === event.target) return false;
  cancelExecutionActor(event.attacker);
  cancelExecutionActor(event.target);
  const cameraOwned = localId === event.attacker || localId === event.target;
  const execution = {
    event,
    localId,
    attacker,
    victim,
    elapsed: 0,
    cameraOwned,
    gunVisible: gunGroup.visible,
  };
  if (cameraOwned) active = execution;
  else observed.add(execution);
  return true;
}

export interface ExecutionActorPresentation {
  style: ExecutionStyle;
  role: ExecutionRole;
  progress: number;
  position: THREE.Vector3;
  yaw: number;
  bodyPitch: number;
  pistolVisible: boolean;
  pistolFlash: boolean;
  victim: Actor;
}

function duration(execution: ActiveExecution): number {
  return execution.event.kind === 'kick-pistol'
    ? KICK_PRESENTATION_DURATION
    : EXECUTION_PRESENTATION_DURATION;
}

function attackerAt(execution: ActiveExecution, progress: number): Actor {
  const { attacker, victim } = execution;
  const forward = new THREE.Vector3(-Math.sin(victim.yaw), 0, -Math.cos(victim.yaw));
  if (execution.event.kind === 'kick-pistol') {
    const side = new THREE.Vector3(Math.cos(victim.yaw), 0, -Math.sin(victim.yaw));
    const kickPosition = victim.position
      .clone()
      .addScaledVector(forward, -0.81)
      .addScaledVector(side, -0.13);
    const victimPosition = executionVictimPosition(
      'kick-pistol',
      EXECUTION_PISTOL_SHOT,
      victim.position,
      victim.yaw,
    );
    const head = executionHeadPoint(
      'kick-pistol',
      EXECUTION_PISTOL_SHOT,
      victimPosition,
      victim.yaw,
      new THREE.Vector3(0, 0.16, 0),
    );
    const approach = head.clone().addScaledVector(side, -0.55).addScaledVector(forward, -0.28);
    approach.y = victim.position.y;
    const step = THREE.MathUtils.smoothstep(progress, 0.36, 0.68);
    const position = attacker.position
      .clone()
      .lerp(kickPosition, THREE.MathUtils.smoothstep(progress, 0, 0.2))
      .lerp(approach, step);
    position.addScaledVector(side, -0.48 * Math.sin(Math.PI * step));
    const aimYaw = Math.atan2(position.x - head.x, position.z - head.z);
    const yaw = blendYaw(
      blendYaw(attacker.yaw, victim.yaw, THREE.MathUtils.smoothstep(progress, 0, 0.23)),
      aimYaw,
      THREE.MathUtils.smoothstep(progress, 0.51, 0.7),
    );
    const reset = THREE.MathUtils.smoothstep(progress, 0.88, 1);
    position.lerp(attacker.position, reset);
    position.addScaledVector(side, -0.48 * Math.sin(Math.PI * reset));
    return {
      position,
      yaw: blendYaw(yaw, attacker.yaw, reset),
    };
  }
  const blend = neckSnapAlignment(progress);
  const aligned = victim.position
    .clone()
    .addScaledVector(forward, execution.event.kind === 'knife' ? -0.35 : -0.43);
  return {
    position: attacker.position.clone().lerp(aligned, blend),
    yaw: blendYaw(attacker.yaw, victim.yaw, blend),
  };
}

function blendYaw(from: number, to: number, blend: number): number {
  const angle = to - from;
  return from + Math.atan2(Math.sin(angle), Math.cos(angle)) * blend;
}

/** Returns the presentation transform and current pose for a local or observed actor. */
export function getExecutionActor(id: string): ExecutionActorPresentation | null {
  let execution = active && includesActor(active, id) ? active : null;
  if (!execution) {
    for (const candidate of observed) {
      if (includesActor(candidate, id)) {
        execution = candidate;
        break;
      }
    }
  }
  if (!execution) return null;
  const role = id === execution.event.attacker ? 'attacker' : 'victim';
  const progress = Math.min(1, execution.elapsed / duration(execution));
  const style = execution.event.kind;
  const victim = {
    ...execution.victim,
    position: executionVictimPosition(
      style,
      progress,
      execution.victim.position,
      execution.victim.yaw,
    ),
  };
  const a = role === 'attacker' ? attackerAt(execution, progress) : victim;
  const pistolVisible =
    role === 'attacker' && style === 'kick-pistol' && progress >= 0.49 && progress <= 0.95;
  return {
    style,
    role,
    progress,
    position: a.position,
    yaw: a.yaw,
    bodyPitch: role === 'victim' && style === 'kick-pistol' ? executionFall(progress) : 0,
    pistolVisible,
    pistolFlash:
      pistolVisible && progress >= EXECUTION_PISTOL_SHOT && progress < EXECUTION_PISTOL_SHOT + 0.04,
    victim,
  };
}

export function poseExecutionActor(rig: EnemyUserData, actor: ExecutionActorPresentation): void {
  applyExecutionPose(rig, actor.style, actor.role, actor.progress);
  if (actor.role !== 'attacker') return;
  const { progress, victim } = actor;
  if (actor.style === 'neck-snap') applyNeckSnapGrip(rig, progress, victim.position, victim.yaw);
  else if (actor.style === 'knife') applySlitThroatGrip(rig, progress, victim.position, victim.yaw);
  else if (actor.pistolVisible) applyExecutionPistol(rig, progress, victim.position, victim.yaw);
}

export function getLocalExecutionActor(): ExecutionActorPresentation | null {
  return active ? getExecutionActor(active.localId) : null;
}

export function isExecutionPresentationActive(): boolean {
  return active !== null || observed.size > 0;
}

/** Called after normal player and death/spectator cameras, once per multiplayer frame. */
export function updateExecutionPresentation(dt: number): void {
  const step = Math.max(0, Number.isFinite(dt) ? dt : 0);
  for (const execution of observed) {
    advance(execution, step);
    if (execution.elapsed >= duration(execution)) observed.delete(execution);
  }
  if (!active) return;
  if (active.cameraOwned) {
    updateScope(0, 0);
    gunGroup.visible = false;
    if (camera.fov !== EXECUTION_FOV) {
      camera.fov = EXECUTION_FOV;
      camera.updateProjectionMatrix();
    }
    const progress = active.elapsed / duration(active);
    const attacker = attackerAt(active, progress);
    positionExecutionCamera(
      camera,
      active.event.kind,
      progress,
      attacker.position,
      executionVictimPosition(
        active.event.kind,
        progress,
        active.victim.position,
        active.victim.yaw,
      ),
      active.event.kind === 'neck-snap' ? attacker.yaw : active.victim.yaw,
      mapColliders,
    );
  }
  advance(active, step);
  if (active.elapsed >= duration(active)) {
    const complete = active.onComplete;
    clearLocalExecution(true);
    complete?.();
  }
}

function advance(execution: ActiveExecution, step: number): void {
  const shotTime = EXECUTION_PISTOL_SHOT * duration(execution);
  if (
    execution.event.kind === 'kick-pistol' &&
    execution.elapsed < shotTime &&
    execution.elapsed + step >= shotTime
  ) {
    const at = attackerAt(execution, EXECUTION_PISTOL_SHOT).position;
    if (at.distanceTo(camera.position) < 45) sounds.pistolShot(toListenerSpace(at));
  }
  execution.elapsed += step;
}

/** Call on session teardown, respawn or match reset as well as on normal completion. */
export function cancelExecutionPresentation(): void {
  observed.clear();
  clearLocalExecution();
}

function includesActor(execution: ActiveExecution, id: string): boolean {
  return execution.event.attacker === id || execution.event.target === id;
}

export function cancelExecutionActor(id: string): void {
  if (active && includesActor(active, id)) clearLocalExecution();
  for (const execution of observed) {
    if (includesActor(execution, id)) observed.delete(execution);
  }
}

function clearLocalExecution(completed = false): void {
  if (!active) return;
  if (active.soloTarget && active.soloTargetGunVisible !== undefined) {
    (active.soloTarget.userData as EnemyUserData).gun.visible = active.soloTargetGunVisible;
    if (!completed) {
      active.soloTarget.position.copy(active.victim.position);
      active.soloTarget.rotation.set(0, active.victim.yaw + Math.PI, 0);
    }
  }
  if (active.cameraOwned) {
    gunGroup.visible = active.gunVisible && active.localId !== active.event.target;
    camera.fov = HIP_FOV;
    camera.updateProjectionMatrix();
    resetThirdPersonCamera();
  }
  active = null;
}
