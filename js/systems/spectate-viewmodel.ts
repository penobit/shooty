import * as THREE from 'three';
import { camera } from '../core/scene.ts';
import { game } from '../state.ts';
import { getWeaponDefinition } from '../weapons/equipped.ts';
import { WEAPONS, type WeaponKey } from '../weapons/definitions.ts';
import type { PoseState } from '../net/protocol.ts';
import { getDualPistols } from '../models/weapons/firearms.ts';
import {
  finishWeaponHandSwitch,
  getWeaponRestPosition,
  gunGroup,
  poseKnifeHands,
  setActiveWeaponModel,
  setSpectatorWeaponHand,
} from '../models/weapons/viewmodel.ts';
import { applyReloadPose, REST_POSE, sampleBoltPose, sampleReloadPose } from './animations.ts';
import { updateSpectatorScope } from '../ui/scope.ts';
import { showSpectatorGrenade } from './grenades.ts';
import { updateTraversalHands } from '../models/traversal-hands.ts';
import { updateReviveHands } from '../models/revive-hands.ts';
import { hideSlideLegs, updateSlideLegs } from '../models/slide-legs.ts';

let modelKey = '';
let flashTime = 0;
let flashHand: 'left' | 'right' = 'right';
const isWeaponKey = (key: string): key is WeaponKey => Object.hasOwn(WEAPONS, key);

export function spectateShot(hand?: 'left' | 'right'): void {
  flashTime = 0.1;
  flashHand = hand ?? 'right';
}

export function updateSpectatorViewmodel(pose: PoseState | null, dt: number): void {
  showSpectatorGrenade(pose?.view?.grenade);
  updateTraversalHands(
    pose?.traversal?.kind ?? null,
    pose?.traversal?.t ?? 0,
    pose?.view?.grip ?? null,
  );
  updateReviveHands(pose?.action ?? null, dt);
  if (pose)
    updateSlideLegs(dt, {
      sliding: pose.sliding,
      eyeHeight: pose.eyeHeight ?? 1.6,
      speed: pose.moving ? (pose.sprinting ? 7 : 4) : 0,
    });
  else hideSlideLegs();
  if (!pose || !isWeaponKey(pose.weapon)) {
    gunGroup.visible = false;
    updateSpectatorScope(false, 0);
    return;
  }
  const key = pose.weapon;
  const cacheKey = `${key}:${JSON.stringify(pose.customization ?? null)}`;
  if (cacheKey !== modelKey) {
    setActiveWeaponModel(key, pose.customization ?? null);
    modelKey = cacheKey;
  }
  const view = pose.view;
  if (view) {
    gunGroup.position.fromArray(view.position);
    gunGroup.rotation.set(...view.rotation);
    setSpectatorWeaponHand(view.hand);
    if (Math.abs(camera.fov - view.fov) > 0.01) {
      camera.fov = view.fov;
      camera.updateProjectionMatrix();
    }
  } else {
    gunGroup.position.copy(getWeaponRestPosition(key));
    gunGroup.rotation.set(0, 0.05, 0);
  }
  const definition = getWeaponDefinition(key);
  const model = gunGroup.userData.activeModel as THREE.Object3D | undefined;
  const boltHand = definition.boltAction ? 'right' : 'left';
  if (key === 'knife') poseKnifeHands(0, view?.knifeSwing ?? 0);
  else if (model) {
    const reloadPose = view?.bolt
      ? sampleBoltPose(view.bolt, boltHand)
      : view?.reload
        ? sampleReloadPose(view.reload, boltHand, view.reloadBolt)
        : REST_POSE;
    applyReloadPose(model, reloadPose, !!view?.reload);
  }
  const dual = model ? getDualPistols(model) : null;
  const flash = dual
    ? dual[flashHand].flash
    : (gunGroup.userData.flash as
        | THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
        | undefined);
  if (flash) {
    flash.visible = flashTime > 0;
    if (flash.visible) flash.material.opacity = Math.min(1, flashTime * 12);
  }
  flashTime = Math.max(0, flashTime - dt);
  updateSpectatorScope(definition.scoped === true, view?.ads ?? 0);
  gunGroup.visible = view?.visible ?? true;
}

export function resetSpectatorViewmodel(): void {
  showSpectatorGrenade();
  updateTraversalHands(null, 0);
  updateReviveHands(null, 0);
  hideSlideLegs();
  updateSpectatorScope(false, 0);
  flashTime = 0;
  modelKey = '';
  setActiveWeaponModel(game.currentWeaponKey);
  finishWeaponHandSwitch();
  gunGroup.visible = false;
}
