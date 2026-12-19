import * as THREE from 'three';
import { WEAPONS } from '../../../weapons/definitions.ts';
import { rbox, cyl, ball, at } from '../../shared/shapes.ts';
import { addHands } from '../../hands.ts';
import { getWeaponMaterials } from '../weapon-materials.ts';
import { box, flashHider, buildMag, buildRoundSight, triggerGuard } from '../parts.ts';

const REST = new THREE.Vector3(
  WEAPONS['ar'].presentation.restPosition.x,
  WEAPONS['ar'].presentation.restPosition.y,
  WEAPONS['ar'].presentation.restPosition.z,
);

// Scope: optical axis height above the bore, centre along the gun, and the
// rear face of the eyepiece (which the player's eye sits behind).
const SCOPE_Y = 0.155;
const SCOPE_Z = -0.35;
const SCOPE_HALF = 0.14;
const EYE_LENS_Z = SCOPE_Z + SCOPE_HALF + 0.05; // rear face of the holo sight

export function buildAR(viewmodel = true): THREE.Group {
  const M = getWeaponMaterials();
  const g = new THREE.Group();

  // ---- receivers ----
  const receiver = at(rbox(0.12, 0.09, 0.62, M.polymer, 0.03), 0, -0.035, -0.33);
  receiver.name = 'arLowerReceiver';
  g.add(receiver);
  g.add(at(rbox(0.11, 0.075, 0.66, M.blackSteel, 0.025), 0, 0.055, -0.35)); // upper
  g.add(at(box(0.002, 0.03, 0.12, M.dark), 0.0557, 0.058, -0.33)); // ejection port

  // charging handle on the left side (group pulls it back during reload)
  const charging = at(rbox(0.02, 0.02, 0.05, M.blackSteel, 0.006, 2), -0.06, 0.04, -0.12);
  g.add(charging);

  // top rail with notches
  g.add(at(rbox(0.066, 0.02, 0.56, M.blackSteel, 0.006), 0, 0.1025, -0.35));
  for (let i = 0; i < 9; i++) {
    g.add(at(box(0.068, 0.003, 0.005, M.dark), 0, 0.1145, -0.1 - i * 0.05));
  }

  // ---- lower: magwell flare, magazine, grip, trigger ----
  g.add(at(rbox(0.085, 0.04, 0.14, M.polymer, 0.015), 0, -0.085, -0.3));
  const magOpts = { w: 0.075, h: 0.22, d: 0.12, r: 0.02, mat: M.mag, baseMat: M.polymer };
  const mag = buildMag(magOpts);
  mag.name = 'attachment-base-magazine';
  mag.position.set(0, -0.15, -0.3);
  mag.rotation.x = 0.15;
  g.add(mag);
  const newMag = buildMag(magOpts);
  newMag.position.copy(mag.position);
  newMag.rotation.x = 0.15;
  newMag.visible = false;
  g.add(newMag);

  const grip = rbox(0.065, 0.2, 0.1, M.grip, 0.03);
  grip.position.set(0, -0.15, -0.05);
  grip.rotation.x = -0.3;
  g.add(grip);
  g.add(triggerGuard(M.polymer, 0.035, 0.006, -0.07, -0.19));
  g.add(at(rbox(0.012, 0.03, 0.016, M.blackSteel, 0.004, 2), 0, -0.06, -0.19));

  // ---- stock ----
  // Extend the buffer tube into the receiver, rather than starting in mid-air
  // behind its rounded rear face. Its outer end still reaches the stock body.
  const buffer = at(rbox(0.04, 0.04, 0.34, M.blackSteel, 0.012), 0, 0.02, 0.13);
  buffer.name = 'arStockBuffer';
  g.add(buffer);
  const stock = new THREE.Group();
  stock.name = 'attachment-base-stock';
  stock.add(at(rbox(0.055, 0.1, 0.26, M.polymer, 0.02), 0, -0.01, 0.27));
  stock.add(at(rbox(0.06, 0.12, 0.025, M.rubber, 0.01, 2), 0, -0.01, 0.41));
  g.add(stock);

  // ---- handguard, vents, barrel ----
  const hg = rbox(0.075, 0.075, 0.4, M.blackSteel, 0.012);
  hg.position.set(0, 0.005, -0.62);
  g.add(hg);
  // quad rails: ridged strips on all four faces
  for (let i = 0; i < 14; i++) {
    const z = -0.46 - i * 0.026;
    g.add(at(box(0.05, 0.006, 0.01, M.dark), 0, 0.0475, z));
    g.add(at(box(0.05, 0.006, 0.01, M.dark), 0, -0.0375, z));
    for (const s of [-1, 1]) g.add(at(box(0.006, 0.05, 0.01, M.dark), s * 0.0425, 0.005, z));
  }
  const barrel = cyl(0.014, 0.5, M.blackSteel, 24);
  barrel.name = 'attachment-base-barrel';
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.01, -0.85);
  g.add(barrel);

  // front sight post on the barrel (below the scope line)
  g.add(at(rbox(0.022, 0.012, 0.03, M.blackSteel, 0.004, 2), 0, 0.036, -0.92));
  g.add(at(rbox(0.01, 0.03, 0.018, M.blackSteel, 0.003, 2), 0, 0.06, -0.92));

  // ---- flash hider ----
  const hider = flashHider(0.02, 0.09, M.blackSteel, M.dark, 6);
  hider.name = 'attachment-base-muzzle';
  hider.position.set(0, 0.01, -1.14);
  g.add(hider);

  const sight = buildRoundSight({
    y: SCOPE_Y,
    rearZ: EYE_LENS_Z,
    blackSteel: M.blackSteel,
    reticle: viewmodel,
  });
  sight.name = 'attachment-base-scope';
  g.add(sight);

  if (!viewmodel) return g;

  // ---- muzzle ----
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0.01, -1.185);
  g.add(muzzle);
  const flash = ball(
    0.15,
    new THREE.MeshBasicMaterial({ color: 0xffaa00, transparent: true, opacity: 0 }),
  );
  flash.position.copy(muzzle.position);
  flash.visible = false;
  g.add(flash);

  // ---- hands ----
  const { leftHand } = addHands(g, {
    skinMat: M.skin,
    sleeveMat: M.sleeve,
    rightPos: new THREE.Vector3(0.01, -0.14, 0.02),
    rightRot: -0.3,
    leftPos: new THREE.Vector3(-0.08, 0, -0.5),
    leftRot: 0,
  });

  // eyepiece Object3D: the point the eye lines up with
  const eyepiece = new THREE.Object3D();
  eyepiece.position.set(0, SCOPE_Y, EYE_LENS_Z);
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
  g.userData.boltPoint = new THREE.Vector3(-0.06, 0.06, -0.12);
  g.userData.leftHand = leftHand;
  g.userData.leftHandBasePos = leftHand.position.clone();
  // Gun-group translation (rotation 0) that puts the eyepiece centre on the
  // camera's forward axis: x = 0 for the eyepiece, y = SCOPE_Y.
  g.userData.adsOffset = new THREE.Vector3(-REST.x, -SCOPE_Y - REST.y, 0);
  return g;
}
