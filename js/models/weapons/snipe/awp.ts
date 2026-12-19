import * as THREE from 'three';
import { WEAPONS } from '../../../weapons/definitions.ts';
import { rbox, cyl, ball, at } from '../../shared/shapes.ts';
import { addHands } from '../../hands.ts';
import { getWeaponMaterials } from '../weapon-materials.ts';
import { box, flashHider, buildMag, triggerGuard } from '../parts.ts';

const REST = new THREE.Vector3(
  WEAPONS['sniper'].presentation.restPosition.x,
  WEAPONS['sniper'].presentation.restPosition.y,
  WEAPONS['sniper'].presentation.restPosition.z,
);

// Scope: optical axis height above the bore, centre along the gun, and the
// rear face of the eyepiece (which the player's eye sits behind).
const SCOPE_Y = 0.15;
const SCOPE_Z = -0.32;
const SCOPE_HALF = 0.17;

export interface SniperScope {
  eyepiece: THREE.Object3D;
  flare: { obj: THREE.Object3D; axis: 'y' | 'z' }[];
}

// Large variable scope shared by the AWP and Scout: tube, bells, lenses, rings and turrets mounted
// on `g`. The returned eyepiece sits at the rear lens; `flare` parts widen while aiming so the
// eyepiece opening is the only aperture seen.
export function buildSniperScope(
  g: THREE.Group,
  M: ReturnType<typeof getWeaponMaterials>,
  SCOPE_Y: number,
  SCOPE_Z: number,
): SniperScope {
  const scopeStart = g.children.length;
  const EYE_LENS_Z = SCOPE_Z + SCOPE_HALF + 0.055;
  const OBJ_LENS_Z = SCOPE_Z - SCOPE_HALF - 0.055;
  const glass = new THREE.MeshPhysicalMaterial({
    color: 0x9fd8d0,
    transparent: true,
    opacity: 0.07,
    roughness: 0.05,
    clearcoat: 1,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const scopeMat = M.blackSteel.clone();
  scopeMat.side = THREE.DoubleSide;
  const openTube = (rTop: number, rBottom: number, len: number): THREE.Mesh =>
    new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBottom, len, 32, 1, true), scopeMat);

  const tube = openTube(0.024, 0.024, SCOPE_HALF * 2);
  tube.rotation.x = Math.PI / 2;
  tube.position.set(0, SCOPE_Y, SCOPE_Z);
  g.add(tube);
  const objBell = openTube(0.038, 0.026, 0.06);
  objBell.rotation.x = -Math.PI / 2;
  objBell.position.set(0, SCOPE_Y, SCOPE_Z - SCOPE_HALF - 0.03);
  g.add(objBell);
  const eyeBell = openTube(0.021, 0.025, 0.05);
  eyeBell.rotation.x = Math.PI / 2;
  eyeBell.position.set(0, SCOPE_Y, SCOPE_Z + SCOPE_HALF + 0.025);
  g.add(eyeBell);
  const objLens = new THREE.Mesh(new THREE.CircleGeometry(0.036, 32), glass);
  objLens.rotation.y = Math.PI;
  objLens.position.set(0, SCOPE_Y, OBJ_LENS_Z);
  g.add(objLens);
  const eyeLens = new THREE.Mesh(new THREE.CircleGeometry(0.021, 32), glass);
  eyeLens.position.set(0, SCOPE_Y, EYE_LENS_Z);
  g.add(eyeLens);
  // parts that flare outwards while aiming so the eyepiece opening is the only aperture seen
  const flare: { obj: THREE.Object3D; axis: 'y' | 'z' }[] = [
    { obj: tube, axis: 'y' },
    { obj: objBell, axis: 'y' },
  ];
  for (const rz of [SCOPE_Z - 0.1, SCOPE_Z + 0.1]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.031, 0.006, 12, 32), M.blackSteel);
    ring.position.set(0, SCOPE_Y, rz);
    g.add(ring);
    flare.push({ obj: ring, axis: 'z' });
    g.add(at(rbox(0.04, 0.026, 0.05, M.blackSteel, 0.008, 2), 0, 0.108, rz));
  }
  const topTurret = cyl(0.01, 0.013, M.blackSteel, 16);
  topTurret.position.set(0, SCOPE_Y + 0.03, SCOPE_Z + 0.02);
  g.add(topTurret);
  const sideTurret = cyl(0.01, 0.013, M.blackSteel, 16);
  sideTurret.rotation.z = Math.PI / 2;
  sideTurret.position.set(0.03, SCOPE_Y, SCOPE_Z + 0.02);
  g.add(sideTurret);

  const eyepiece = new THREE.Object3D();
  eyepiece.position.set(0, SCOPE_Y, EYE_LENS_Z);
  g.add(eyepiece);
  const scopeParts = new THREE.Group();
  scopeParts.name = 'attachment-base-scope';
  scopeParts.add(...g.children.slice(scopeStart));
  g.add(scopeParts);
  return { eyepiece, flare };
}

// Bolt-action sniper rifle: olive polymer chassis with a thumbhole stock, long thin barrel with a
// muzzle brake, box magazine, side bolt handle and a large variable scope.
export function buildSniper(viewmodel = true): THREE.Group {
  const M = getWeaponMaterials();
  const g = new THREE.Group();

  const olive = new THREE.MeshStandardMaterial({
    color: 0x4a5236,
    roughness: 0.8,
    metalness: 0.05,
  });
  const oliveDark = new THREE.MeshStandardMaterial({
    color: 0x3a412a,
    roughness: 0.85,
    metalness: 0.05,
  });

  // ---- action / chassis ----
  g.add(at(rbox(0.07, 0.1, 0.5, olive, 0.02), 0, -0.01, -0.28)); // receiver chassis
  g.add(at(rbox(0.05, 0.05, 0.4, M.steel, 0.012), 0, 0.055, -0.3)); // steel action on top
  g.add(at(box(0.002, 0.026, 0.1, M.dark), 0.0255, 0.06, -0.28)); // ejection port
  // forend (long, slim, slightly tapered look via two blocks)
  g.add(at(rbox(0.066, 0.075, 0.4, olive, 0.022), 0, -0.02, -0.68));
  g.add(at(rbox(0.056, 0.06, 0.3, oliveDark, 0.02), 0, -0.025, -0.95));
  // rail on top of the action for the scope
  g.add(at(rbox(0.04, 0.012, 0.5, M.blackSteel, 0.004), 0, 0.09, -0.32));

  // ---- bolt handle (right side); the group slides back during reload ----
  const bolt = new THREE.Group();
  const boltArm = at(cyl(0.007, 0.07, M.blackSteel, 12), 0.05, 0.05, 0);
  boltArm.rotation.z = Math.PI / 2;
  bolt.add(boltArm);
  const knobStem = at(cyl(0.005, 0.06, M.blackSteel, 12), 0.085, 0.02, 0);
  bolt.add(knobStem);
  bolt.add(at(ball(0.014, M.rubber), 0.085, -0.012, 0));
  bolt.position.set(0, 0, -0.1);
  g.add(bolt);

  // ---- thumbhole stock ----
  g.add(at(rbox(0.06, 0.085, 0.42, olive, 0.03), 0, 0.02, 0.25)); // comb + upper stock
  g.add(at(rbox(0.056, 0.06, 0.34, olive, 0.025), 0, -0.1, 0.3)); // lower stock rail
  g.add(at(rbox(0.058, 0.2, 0.06, olive, 0.02), 0, -0.04, 0.48)); // butt block
  g.add(at(rbox(0.062, 0.19, 0.025, M.rubber, 0.01, 2), 0, -0.04, 0.52)); // recoil pad
  // thumbhole grip, with the open hole between it and the stock
  const grip = rbox(0.058, 0.2, 0.08, olive, 0.025);
  grip.position.set(0, -0.14, -0.02);
  grip.rotation.x = -0.28;
  g.add(grip);
  g.add(at(rbox(0.05, 0.05, 0.2, olive, 0.02), 0, -0.1, 0.1)); // web joining grip and lower rail
  g.add(triggerGuard(M.blackSteel, 0.03, 0.005, -0.075, -0.2));
  g.add(at(rbox(0.01, 0.026, 0.014, M.blackSteel, 0.004, 2), 0, -0.065, -0.2)); // trigger

  // ---- magazine ----
  g.add(at(rbox(0.06, 0.03, 0.1, oliveDark, 0.01), 0, -0.07, -0.34));
  const magOpts = { w: 0.05, h: 0.14, d: 0.085, r: 0.012, mat: M.mag, baseMat: M.polymer };
  const mag = buildMag(magOpts);
  mag.name = 'attachment-base-magazine';
  mag.position.set(0, -0.15, -0.34);
  g.add(mag);
  const newMag = buildMag(magOpts);
  newMag.position.copy(mag.position);
  newMag.visible = false;
  g.add(newMag);

  // ---- barrel + muzzle brake ----
  const barrel = cyl(0.014, 1.0, M.blackSteel, 20);
  barrel.name = 'attachment-base-barrel';
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.015, -1.15);
  g.add(barrel);
  const brake = flashHider(0.02, 0.1, M.blackSteel, M.dark, 6);
  brake.name = 'attachment-base-muzzle';
  brake.position.set(0, 0.015, -1.6);
  g.add(brake);

  // folded bipod legs under the forend
  for (const s of [-1, 1]) {
    const leg = cyl(0.005, 0.2, M.blackSteel, 8);
    leg.rotation.x = Math.PI / 2;
    leg.position.set(s * 0.025, -0.07, -0.85);
    g.add(leg);
  }

  const { eyepiece, flare } = buildSniperScope(g, M, SCOPE_Y, SCOPE_Z);

  if (!viewmodel) return g;

  // ---- muzzle ----
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0.015, -1.66);
  g.add(muzzle);
  const flash = ball(
    0.2,
    new THREE.MeshBasicMaterial({ color: 0xffaa00, transparent: true, opacity: 0 }),
  );
  flash.position.copy(muzzle.position);
  flash.visible = false;
  g.add(flash);

  // ---- hands ----
  const { leftHand, rightHand } = addHands(g, {
    skinMat: M.skin,
    sleeveMat: M.sleeve,
    rightPos: new THREE.Vector3(0.01, -0.14, 0.0),
    rightRot: -0.3,
    leftPos: new THREE.Vector3(-0.08, 0, -0.62),
    leftRot: 0,
  });

  g.userData.flash = flash;
  g.userData.muzzle = muzzle;
  g.userData.scope = true;
  g.userData.scopeEyepiece = eyepiece;
  g.userData.scopeFlare = flare;
  g.userData.mag = mag;
  g.userData.magBasePos = mag.position.clone();
  g.userData.newMag = newMag;
  g.userData.slide = bolt;
  g.userData.slideBasePos = bolt.position.clone();
  g.userData.slideTravel = 0.09;
  g.userData.boltPoint = new THREE.Vector3(0.085, 0.02, -0.1);
  g.userData.leftHand = leftHand;
  g.userData.leftHandBasePos = leftHand.position.clone();
  g.userData.rightHand = rightHand;
  g.userData.rightHandBasePos = rightHand.position.clone();
  g.userData.boltHand = 'right';
  g.userData.adsOffset = new THREE.Vector3(-REST.x, -SCOPE_Y - REST.y, 0);
  return g;
}
