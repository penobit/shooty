import * as THREE from 'three';
import { WEAPONS } from '../../../weapons/definitions.ts';
import { rbox, cyl, ball, at } from '../../shared/shapes.ts';
import { addHands } from '../../hands.ts';
import { getWeaponMaterials } from '../weapon-materials.ts';
import { box, flashHider, buildMag, buildRoundSight, triggerGuard } from '../parts.ts';

const SCOPE_Y = 0.155;
const SCOPE_REAR_Z = 0.0; // rear face of the eyepiece
const SCOPE_LENGTH = 0.12; // short, chunky optic
const MUZZLE_Z = -1.115;

const olive = new THREE.MeshStandardMaterial({ color: 0x66693f, roughness: 0.8 });

// Steyr AUG: olive bullpup body, black carry-handle rail with a long scope,
// forward vertical grip and a magazine behind the pistol grip.
export function buildAug(viewmodel = true): THREE.Group {
  const M = getWeaponMaterials();
  const rest = WEAPONS['aug'].presentation.restPosition;
  const g = new THREE.Group();

  // ---- bullpup body and stock ----
  g.add(at(rbox(0.1, 0.13, 0.55, M.blackSteel, 0.03), 0, 0.03, -0.15)); // black receiver
  g.add(at(rbox(0.1, 0.13, 0.5, olive, 0.03), 0, 0.03, 0.23)); // olive stock
  g.add(at(rbox(0.07, 0.1, 0.1, olive, 0.025), 0, 0.045, 0.43)); // tapered butt
  g.add(at(rbox(0.1, 0.15, 0.03, M.rubber, 0.012, 2), 0, 0.02, 0.495)); // butt pad
  g.add(at(box(0.002, 0.03, 0.12, M.dark), 0.0507, 0.05, 0.1)); // ejection port

  // charging handle on the left side
  const charging = at(rbox(0.02, 0.02, 0.05, M.blackSteel, 0.006, 2), -0.06, 0.06, -0.15);
  g.add(charging);

  // ---- grips, trigger, magazine ----
  const grip = at(rbox(0.067, 0.145, 0.102, olive, 0.021), 0, -0.112, 0.025);
  grip.rotation.x = -0.24;
  g.add(grip, triggerGuard(M.dark, 0.044, 0.009, -0.055, -0.094));
  g.add(at(rbox(0.012, 0.03, 0.016, M.blackSteel, 0.004, 2), 0, -0.04, -0.09)); // trigger

  const magMat = new THREE.MeshStandardMaterial({
    color: 0xc2b48e,
    roughness: 0.6,
    transparent: true,
    opacity: 0.85,
  });
  const magOpts = { w: 0.06, h: 0.2, d: 0.1, r: 0.02, mat: magMat, baseMat: M.polymer };
  const mag = buildMag(magOpts);
  mag.name = 'attachment-base-magazine';
  mag.position.set(0, -0.15, 0.24);
  g.add(mag);
  const newMag = buildMag(magOpts);
  newMag.position.copy(mag.position);
  newMag.visible = false;
  g.add(newMag);

  // ---- handguard, vertical foregrip, barrel ----
  g.add(at(rbox(0.082, 0.085, 0.3, M.blackSteel, 0.016), 0, 0.02, -0.57));
  const foregrip = at(rbox(0.05, 0.17, 0.06, olive, 0.02), 0, -0.1, -0.45);
  foregrip.name = 'attachment-base-grip';
  foregrip.rotation.x = 0.12;
  g.add(foregrip);
  const barrel = cyl(0.016, 0.45, M.blackSteel, 24);
  barrel.name = 'attachment-base-barrel';
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.028, -0.8);
  g.add(barrel);
  g.add(at(rbox(0.03, 0.05, 0.05, M.blackSteel, 0.008, 2), 0, 0.06, -0.74)); // gas block
  const hider = flashHider(0.021, 0.09, M.blackSteel, M.dark, 6);
  hider.name = 'attachment-base-muzzle';
  hider.position.set(0, 0.028, MUZZLE_Z + 0.045);
  g.add(hider);

  // ---- carry-handle rail and long scope ----
  g.add(at(rbox(0.06, 0.022, 0.3, M.blackSteel, 0.008), 0, 0.1, -0.1));
  const scopeStart = g.children.length;
  const tubeMat = M.blackSteel.clone();
  tubeMat.side = THREE.DoubleSide;
  const tubeZ = SCOPE_REAR_Z - 0.05 - SCOPE_LENGTH / 2;
  const tube = new THREE.Mesh(
    new THREE.CylinderGeometry(0.035, 0.035, SCOPE_LENGTH, 32, 1, true),
    tubeMat,
  );
  tube.rotation.x = Math.PI / 2;
  tube.position.set(0, SCOPE_Y, tubeZ);
  g.add(tube);
  const bell = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.04, 0.06, 32, 1, true), tubeMat);
  bell.rotation.x = Math.PI / 2;
  bell.position.set(0, SCOPE_Y, SCOPE_REAR_Z - 0.05 - SCOPE_LENGTH - 0.02);
  g.add(bell);
  for (const z of [-0.04, -0.14]) {
    g.add(at(rbox(0.05, 0.03, 0.05, M.blackSteel, 0.008, 2), 0, 0.118, z)); // scope mounts
  }
  // rear section: glass lens, rim, reticle
  g.add(
    buildRoundSight({
      y: SCOPE_Y,
      rearZ: SCOPE_REAR_Z,
      blackSteel: M.blackSteel,
      reticle: viewmodel,
    }),
  );
  const scopeParts = new THREE.Group();
  scopeParts.name = 'attachment-base-scope';
  scopeParts.add(...g.children.slice(scopeStart));
  g.add(scopeParts);

  if (!viewmodel) return g;

  // ---- muzzle ----
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0.028, MUZZLE_Z);
  g.add(muzzle);
  const flash = ball(
    0.15,
    new THREE.MeshBasicMaterial({ color: 0xffaa00, transparent: true, opacity: 0 }),
  );
  flash.position.copy(muzzle.position);
  flash.visible = false;
  g.add(flash);

  // ---- hands ----
  const { leftHand, rightHand } = addHands(g, {
    skinMat: M.skin,
    sleeveMat: M.sleeve,
    rightPos: new THREE.Vector3(0, -0.119, 0.023),
    rightRot: -0.29,
    leftPos: new THREE.Vector3(-0.02, -0.07, -0.45),
    leftRot: 0,
  });

  const eyepiece = new THREE.Object3D();
  eyepiece.position.set(0, SCOPE_Y, SCOPE_REAR_Z);
  g.add(eyepiece);

  g.userData.flash = flash;
  g.userData.muzzle = muzzle;
  g.userData.scope = true;
  g.userData.scopeEyepiece = eyepiece;
  g.userData.mag = mag;
  g.userData.magBasePos = mag.position.clone();
  g.userData.newMag = newMag;
  g.userData.slide = charging;
  g.userData.slideBasePos = charging.position.clone();
  g.userData.slideTravel = 0.05;
  g.userData.boltPoint = new THREE.Vector3(-0.06, 0.06, -0.15);
  g.userData.leftHand = leftHand;
  g.userData.leftHandBasePos = leftHand.position.clone();
  g.userData.rightHand = rightHand;
  g.userData.rightHandBasePos = rightHand.position.clone();
  g.userData.adsOffset = new THREE.Vector3(-rest.x, -SCOPE_Y - rest.y, 0);
  return g;
}
