import * as THREE from 'three';
import { WEAPONS } from '../../../weapons/definitions.ts';
import { addHands } from '../../hands.ts';
import { at, ball, cyl, rbox } from '../../shared/shapes.ts';
import { triggerGuard } from '../parts.ts';
import { getWeaponMaterials } from '../weapon-materials.ts';

const wood = new THREE.MeshStandardMaterial({ color: 0x874526, roughness: 0.75 });
const sightHeight = 0.14;

/** Distinctive stamped receiver, wooden furniture and curved detachable magazine. */
export function buildAK47(viewmodel = true): THREE.Group {
  const m = getWeaponMaterials();
  const gun = new THREE.Group();
  const addBox = (
    name: string,
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    material: THREE.Material,
  ): THREE.Mesh => {
    const part = at(rbox(w, h, d, material, 0.012), x, y, z);
    part.name = name;
    gun.add(part);
    return part;
  };
  const tube = (radius: number, length: number, y: number, z: number): void => {
    const part = cyl(radius, length, m.blackSteel, 16);
    part.rotation.x = Math.PI / 2;
    part.position.set(0, y, z);
    gun.add(part);
  };

  addBox('akReceiver', 0.105, 0.12, 0.43, 0, 0.005, -0.19, m.blackSteel);
  addBox('akDustCover', 0.09, 0.052, 0.34, 0, 0.078, -0.14, m.blackSteel);
  addBox('akSelector', 0.006, 0.012, 0.17, 0.055, 0.012, -0.12, m.steel).rotation.x = -0.12;
  addBox('akChargingHandle', 0.04, 0.016, 0.035, 0.065, 0.065, -0.12, m.blackSteel);
  const grip = addBox('akGrip', 0.062, 0.16, 0.085, 0, -0.13, 0.015, wood);
  grip.rotation.x = -0.24;
  gun.add(triggerGuard(m.blackSteel, 0.038, 0.006, -0.069, -0.095));

  // Solid fixed stock: a narrow receiver wrist expands into the dropped butt.
  // The profile is drawn in the side plane (shape x is negative gun z).
  const stockProfile = new THREE.Shape();
  stockProfile.moveTo(-0.02, 0.045);
  stockProfile.lineTo(-0.14, 0.039);
  stockProfile.lineTo(-0.3, 0.025);
  stockProfile.lineTo(-0.43, 0.015);
  stockProfile.lineTo(-0.43, -0.145);
  stockProfile.lineTo(-0.32, -0.13);
  stockProfile.lineTo(-0.19, -0.085);
  stockProfile.lineTo(-0.1, -0.055);
  stockProfile.lineTo(-0.02, -0.045);
  stockProfile.closePath();
  const stock = new THREE.Mesh(
    new THREE.ExtrudeGeometry(stockProfile, {
      depth: 0.064,
      bevelEnabled: true,
      bevelSize: 0.006,
      bevelThickness: 0.004,
      bevelSegments: 2,
    }),
    wood,
  );
  stock.name = 'akStock';
  stock.rotation.y = Math.PI / 2;
  stock.position.x = -0.032;
  const stockGroup = new THREE.Group();
  stockGroup.name = 'attachment-base-stock';
  stockGroup.add(stock);
  stockGroup.add(addBox('akButtplate', 0.073, 0.16, 0.014, 0, -0.065, 0.435, m.blackSteel));
  gun.add(stockGroup);

  tube(0.016, 0.72, 0.035, -0.69);
  tube(0.024, 0.08, 0.035, -1.05);
  tube(0.021, 0.39, 0.091, -0.59);
  addBox('akLowerHandguard', 0.105, 0.09, 0.3, 0, -0.005, -0.57, wood);
  addBox('akUpperHandguard', 0.071, 0.055, 0.25, 0, 0.092, -0.57, wood);
  addBox('akHandguardBand', 0.11, 0.095, 0.018, 0, -0.005, -0.72, m.blackSteel);
  addBox('akGasBlock', 0.06, 0.105, 0.055, 0, 0.064, -0.76, m.blackSteel);
  addBox('akFrontSightBase', 0.06, 0.095, 0.04, 0, 0.075, -0.95, m.blackSteel);
  addBox('akFrontSightPost', 0.009, 0.044, 0.018, 0, sightHeight - 0.022, -0.95, m.blackSteel);
  for (const x of [-0.025, 0.025]) {
    addBox('akFrontSightEar', 0.012, 0.055, 0.025, x, 0.12, -0.95, m.blackSteel);
    addBox(
      'akRearSightEar',
      0.013,
      0.025,
      0.035,
      x * 0.8,
      sightHeight - 0.0125,
      -0.35,
      m.blackSteel,
    );
  }

  function magazine(): THREE.Group {
    const group = new THREE.Group();
    group.name = 'akMagazine';
    const bodyMaterial = m.mag.clone();
    bodyMaterial.transparent = true;
    const baseMaterial = m.blackSteel.clone();
    baseMaterial.transparent = true;
    // Overlapping angled sections produce the forward-curving AK magazine silhouette.
    for (let i = 0; i < 5; i++) {
      const segment = at(
        rbox(0.066, 0.057, 0.125, bodyMaterial, 0.012),
        0,
        -i * 0.047,
        -i * i * 0.006,
      );
      segment.rotation.x = -i * 0.12;
      group.add(segment);
    }
    const base = at(rbox(0.072, 0.012, 0.13, baseMaterial, 0.004), 0, -0.218, -0.107);
    base.rotation.x = -0.48;
    group.add(base);
    group.position.set(0, -0.075, -0.24);
    return group;
  }
  const mag = magazine();
  gun.add(mag);
  const muzzle = new THREE.Object3D();
  muzzle.name = 'rightMuzzle';
  muzzle.position.set(0, 0.035, -1.09);
  gun.add(muzzle);
  if (!viewmodel) return gun;

  const spare = magazine();
  spare.visible = false;
  gun.add(spare);
  const flash = ball(
    0.11,
    new THREE.MeshBasicMaterial({ color: 0xffaa00, transparent: true, opacity: 0 }),
  );
  flash.visible = false;
  muzzle.add(flash);
  const { leftHand, rightHand } = addHands(gun, {
    skinMat: m.skin,
    sleeveMat: m.sleeve,
    rightPos: new THREE.Vector3(0, -0.12, 0.02),
    rightRot: -0.29,
    leftPos: new THREE.Vector3(-0.075, -0.018, -0.5),
    leftRot: 0,
  });
  gun.userData = {
    muzzle,
    flash,
    mag,
    newMag: spare,
    magBasePos: mag.position.clone(),
    leftHand,
    leftHandBasePos: leftHand.position.clone(),
    rightHand,
    rightHandBasePos: rightHand.position.clone(),
    boltPoint: new THREE.Vector3(0.07, 0.065, -0.12),
    adsOffset: new THREE.Vector3(0, -sightHeight - WEAPONS.ak47.presentation.restPosition.y, -0.06),
  };
  return gun;
}
