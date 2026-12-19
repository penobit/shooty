import * as THREE from 'three';
import { camera } from '../core/scene.ts';
import { player } from '../entities/player.ts';
import { getProfile } from '../storage/store.ts';
import type { SkinKey } from '../skins/definitions.ts';
import { buildEnemyModel, disposeEnemyModel, type EnemyUserData } from './characters/enemy.ts';

// A camera-relative body uses the same geometry and palette as the operator.
const legs = new THREE.Group();
legs.name = 'firstPersonLegs';
legs.visible = false;
camera.add(legs);

let model: THREE.Group | null = null;
let skin: SkinKey | null = null;
let slideBlend = 0;
let walkPhase = 0;
const bodyOffset = new THREE.Vector3();
const pitchAxis = new THREE.Vector3(1, 0, 0);

function ensureModel(): EnemyUserData {
  const selected = getProfile().skin;
  if (!model || skin !== selected) {
    if (model) {
      legs.remove(model);
      disposeEnemyModel(model);
    }
    model = buildEnemyModel(selected);
    skin = selected;
    const rig = model.userData as EnemyUserData;
    // The head and arms would overlap the camera and first-person weapon.
    for (const child of rig.upper.children) {
      if (
        child === rig.head ||
        child === rig.armL ||
        child === rig.armR ||
        child === rig.gun ||
        child.userData.zone === 'head'
      ) {
        child.visible = false;
      }
    }
    // Pouria's regular rig hides the thighs underneath his robe.
    legs.add(model);
  }
  return model.userData as EnemyUserData;
}

export function updateSlideLegs(
  dt: number,
  view?: { sliding: boolean; eyeHeight: number; speed: number },
): number {
  const rig = ensureModel();
  const target = (view?.sliding ?? player.sliding) ? 1 : 0;
  slideBlend += (target - slideBlend) * (1 - Math.exp(-dt * (target ? 18 : 20)));
  const eased = slideBlend * slideBlend * (3 - 2 * slideBlend);
  legs.visible = true;
  // Only reveal the torso when looking down; it must not obstruct level aim.
  rig.upper.visible = camera.rotation.x < -0.35;
  // Cancel camera pitch so the body remains upright as the player looks down.
  legs.rotation.set(-camera.rotation.x, 0, 0);
  // Place the eye farther forward so the torso doesn't block the downward view.
  bodyOffset
    .set(0, -(view?.eyeHeight ?? player.stanceHeight), 0.3)
    .applyAxisAngle(pitchAxis, -camera.rotation.x);
  legs.position.copy(bodyOffset);
  model!.rotation.y = Math.PI;
  rig.hips.position.y = -0.48 * eased;
  rig.upper.position.y = rig.hips.position.y;
  const speed = view?.speed ?? Math.hypot(player.velX, player.velZ);
  walkPhase += dt * Math.min(speed, 8) * 2;
  const stride = Math.sin(walkPhase) * Math.min(speed / 5, 1) * (1 - eased);
  rig.legL.rotation.x = stride * 0.45 - 1.28 * eased;
  rig.legR.rotation.x = -stride * 0.45 - 1.18 * eased;
  rig.kneeL.rotation.x = Math.max(0, -stride) * 0.4 + 0.3 * eased;
  rig.kneeR.rotation.x = Math.max(0, stride) * 0.4 + 0.34 * eased;
  rig.footL.rotation.x = 0.98 * eased;
  rig.footR.rotation.x = 0.84 * eased;
  return eased;
}

export function hideSlideLegs(): void {
  slideBlend = 0;
  legs.visible = false;
}
