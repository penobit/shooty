import * as THREE from 'three';
import { addBatmanGauntlet, addHandDetails, buildWeaponPalm } from '../hands.ts';
import { at, rbox } from '../shared/shapes.ts';
import { getWeaponMaterials } from './weapon-materials.ts';

export function buildKnife(showHandle = true): THREE.Group {
  const materials = getWeaponMaterials();
  const model = new THREE.Group();
  const outline = new THREE.Shape();
  outline.moveTo(-0.035, 0);
  outline.lineTo(0.035, 0);
  outline.lineTo(0.042, 0.19);
  outline.quadraticCurveTo(0.042, 0.31, -0.02, 0.38);
  outline.lineTo(-0.036, 0.23);
  outline.closePath();
  const blade = new THREE.Mesh(
    new THREE.ExtrudeGeometry(outline, { depth: 0.008, bevelThickness: 0.004, bevelSize: 0.004 }),
    materials.steel,
  );
  blade.rotation.x = -Math.PI / 2;
  blade.position.z = -0.065;
  model.add(blade);
  if (showHandle) model.add(at(rbox(0.07, 0.075, 0.19, materials.grip, 0.018), 0, 0, 0.025));
  model.add(at(rbox(0.115, 0.06, 0.025, materials.dark, 0.006), 0, 0, -0.063));
  return model;
}

const UP = new THREE.Vector3(0, 1, 0);
const LEFT_ROTATION = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.18, 0.18, -0.23));

export function buildKnifeViewmodel() {
  const model = buildKnife(false);
  const { skin, sleeve } = getWeaponMaterials();
  const leftPalm = buildWeaponPalm(skin);
  const rightPalm = at(new THREE.Mesh(leftPalm.geometry, skin), 0, -0.008, -0.007);
  addHandDetails(rightPalm, skin);
  const sleeveShape = new THREE.CylinderGeometry(0.049, 0.072, 1, 16);
  const rightSleeve = new THREE.Mesh(sleeveShape, sleeve);
  const leftSleeve = new THREE.Mesh(sleeveShape, sleeve);
  addBatmanGauntlet(rightSleeve, skin, 1);
  addBatmanGauntlet(leftSleeve, skin, -1);
  model.add(rightPalm, leftPalm, rightSleeve, leftSleeve);

  const inverse = new THREE.Quaternion();
  const elbow = new THREE.Vector3();
  const direction = new THREE.Vector3();
  const rightWrist = new THREE.Vector3(0.005, -0.036, 0.033);
  const leftWrist = new THREE.Vector3();

  function toModel(point: THREE.Vector3, weaponPose: THREE.Group): void {
    point.sub(weaponPose.position).applyQuaternion(inverse);
  }

  function poseSleeve(mesh: THREE.Mesh, wrist: THREE.Vector3, anchor: THREE.Vector3): void {
    direction.subVectors(wrist, anchor);
    const length = direction.length();
    mesh.position.copy(anchor).lerp(wrist, 0.5);
    mesh.quaternion.setFromUnitVectors(UP, direction.multiplyScalar(1 / length));
    mesh.scale.y = length + 0.035;
  }

  function poseHands(weaponPose: THREE.Group, lowered: number, swing: number): void {
    inverse.copy(weaponPose.quaternion).invert();
    // Keep the elbows below the camera while the palm and blade move together.
    toModel(elbow.set(0.43, -0.62 - lowered, -0.26), weaponPose);
    poseSleeve(rightSleeve, rightWrist, elbow);

    toModel(
      leftPalm.position.set(-0.24 - swing * 0.05, -0.31 - lowered - swing * 0.025, -0.52),
      weaponPose,
    );
    leftPalm.quaternion.copy(inverse).multiply(LEFT_ROTATION);
    leftWrist.set(0, -0.022, 0.035).applyQuaternion(leftPalm.quaternion).add(leftPalm.position);
    toModel(elbow.set(-0.45, -0.63 - lowered, -0.25), weaponPose);
    poseSleeve(leftSleeve, leftWrist, elbow);
  }

  return { model, poseHands };
}
