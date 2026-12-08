import * as THREE from 'three';
import { WEAPONS } from '../../../weapons/definitions.ts';
import { at, ball, cyl, rbox } from '../../shared/shapes.ts';
import { addHands } from '../../hands.ts';
import { getWeaponMaterials } from '../weapon-materials.ts';
import { box, buildMag, flashHider, triggerGuard } from '../parts.ts';

const REST = new THREE.Vector3(
  WEAPONS['mp5'].presentation.restPosition.x,
  WEAPONS['mp5'].presentation.restPosition.y,
  WEAPONS['mp5'].presentation.restPosition.z,
);
const SIGHT_Y = 0.1;

/** Build a compact MP5-style submachine gun viewmodel. */
export function buildMP5(viewmodel = true): THREE.Group {
  const M = getWeaponMaterials();
  const g = new THREE.Group();

  // Stamped steel receiver with the characteristic angled ejection port.
  g.add(at(rbox(0.12, 0.1, 0.48, M.blackSteel, 0.025), 0, -0.015, -0.31));
  g.add(at(rbox(0.008, 0.035, 0.095, M.dark, 0.003, 2), 0.061, 0.015, -0.31));
  g.add(at(rbox(0.018, 0.015, 0.12, M.steel, 0.004, 2), -0.066, 0.025, -0.28)); // cocking tube
  g.add(at(cyl(0.012, 0.13, M.blackSteel, 16), -0.068, 0.027, -0.3));
  const cockingHandle = new THREE.Group();
  cockingHandle.add(at(cyl(0.009, 0.045, M.blackSteel, 12), -0.068, 0.027, -0.26));
  cockingHandle.add(at(ball(0.012, M.rubber), -0.068, 0.027, -0.235));
  g.add(cockingHandle);

  // Fixed iron sights and a short top rail.
  g.add(at(rbox(0.07, 0.012, 0.34, M.blackSteel, 0.004), 0, 0.045, -0.31));
  for (let i = 0; i < 7; i++) {
    g.add(at(box(0.072, 0.004, 0.008, M.dark), 0, 0.053, -0.18 - i * 0.04));
  }
  g.add(at(rbox(0.036, 0.025, 0.025, M.blackSteel, 0.004), 0, 0.07, -0.08));
  g.add(at(rbox(0.008, 0.028, 0.018, M.blackSteel, 0.002, 2), 0, 0.084, -0.08));
  g.add(at(rbox(0.022, 0.012, 0.03, M.blackSteel, 0.003, 2), 0, 0.05, -0.56));
  g.add(at(rbox(0.006, 0.025, 0.012, M.blackSteel, 0.002, 2), 0, 0.066, -0.56));

  // Ventilated polymer handguard, barrel and front sight tower.
  g.add(at(rbox(0.082, 0.085, 0.31, M.polymer, 0.018), 0, -0.004, -0.57));
  for (let i = 0; i < 6; i++) {
    const z = -0.45 - i * 0.045;
    for (const side of [-1, 1]) {
      g.add(at(box(0.004, 0.035, 0.018, M.dark), side * 0.041, 0.0, z));
    }
  }
  const barrel = cyl(0.014, 0.31, M.blackSteel, 20);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.005, -0.77);
  g.add(barrel);
  g.add(at(rbox(0.025, 0.04, 0.035, M.blackSteel, 0.006), 0, 0.04, -0.66));
  g.add(at(rbox(0.008, 0.03, 0.014, M.blackSteel, 0.002, 2), 0, 0.073, -0.66));
  const hider = flashHider(0.018, 0.07, M.blackSteel, M.dark, 6);
  hider.position.set(0, 0.005, -0.94);
  g.add(hider);

  // Trigger group, angled pistol grip, and the MP5's curved magazine.
  g.add(at(rbox(0.08, 0.045, 0.13, M.polymer, 0.012), 0, -0.075, -0.26));
  g.add(triggerGuard(M.polymer, 0.035, 0.007, -0.03, -0.13));
  g.add(at(rbox(0.012, 0.03, 0.014, M.blackSteel, 0.003, 2), 0, -0.055, -0.2));
  const grip = rbox(0.066, 0.16, 0.09, M.grip, 0.025);
  grip.position.set(0, -0.15, -0.045);
  grip.rotation.x = -0.25;
  g.add(grip);

  const magOptions = { w: 0.07, h: 0.25, d: 0.09, r: 0.018, mat: M.mag, baseMat: M.polymer };
  const mag = buildMag(magOptions);
  mag.position.set(0, -0.18, -0.31);
  mag.rotation.x = -0.08;
  g.add(mag);
  const newMag = buildMag(magOptions);
  newMag.position.copy(mag.position);
  newMag.rotation.copy(mag.rotation);
  newMag.visible = false;
  g.add(newMag);

  // Retractable stock.
  g.add(at(rbox(0.04, 0.04, 0.2, M.blackSteel, 0.01), 0, 0.01, 0.02));
  g.add(at(rbox(0.055, 0.09, 0.23, M.polymer, 0.018), 0, -0.015, 0.22));
  g.add(at(rbox(0.06, 0.11, 0.025, M.rubber, 0.009, 2), 0, -0.015, 0.34));

  if (!viewmodel) return g;

  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0.005, -0.98);
  g.add(muzzle);
  const flash = ball(
    0.12,
    new THREE.MeshBasicMaterial({ color: 0xffaa00, transparent: true, opacity: 0 }),
  );
  flash.position.copy(muzzle.position);
  flash.visible = false;
  g.add(flash);

  const { leftHand } = addHands(g, {
    skinMat: M.skin,
    sleeveMat: M.sleeve,
    rightPos: new THREE.Vector3(0.01, -0.13, 0.02),
    rightRot: -0.3,
    leftPos: new THREE.Vector3(-0.08, -0.005, -0.47),
    leftRot: 0,
  });

  g.userData.flash = flash;
  g.userData.muzzle = muzzle;
  g.userData.mag = mag;
  g.userData.magBasePos = mag.position.clone();
  g.userData.newMag = newMag;
  g.userData.slide = cockingHandle;
  g.userData.slideBasePos = cockingHandle.position.clone();
  g.userData.slideTravel = 0.045;
  g.userData.boltPoint = new THREE.Vector3(-0.068, 0.027, -0.235);
  g.userData.leftHand = leftHand;
  g.userData.leftHandBasePos = leftHand.position.clone();
  g.userData.adsOffset = new THREE.Vector3(-REST.x, -SIGHT_Y - REST.y, 0);
  return g;
}
