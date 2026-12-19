import * as THREE from 'three';
import { WEAPONS } from '../../../weapons/definitions.ts';
import { rbox, cyl, ball, at } from '../../shared/shapes.ts';
import { addHands } from '../../hands.ts';
import { getWeaponMaterials } from '../weapon-materials.ts';
import { box, buildMag, triggerGuard } from '../parts.ts';

// Gun-group rest position (matches viewmodel.js) and the sight line height.
// The sight picture is the rear notch and front post top, both at SIGHT_Y.
const REST = new THREE.Vector3(
  WEAPONS['pistol'].presentation.restPosition.x,
  WEAPONS['pistol'].presentation.restPosition.y,
  WEAPONS['pistol'].presentation.restPosition.z,
);
const SIGHT_Y = 0.1025;

export function buildPistol(viewmodel = true): THREE.Group {
  const M = getWeaponMaterials();
  const g = new THREE.Group();
  const gripRot = -0.25;

  // ---- slide (group origin; racks back along +z during reload) ----
  const slide = new THREE.Group();
  slide.add(at(rbox(0.085, 0.105, 0.54, M.steel, 0.03), 0, 0.03, -0.26));
  // top rail (slotted picatinny) running along the slide
  slide.add(at(box(0.05, 0.012, 0.3, M.blackSteel), 0, 0.0865, -0.33));
  for (let i = 0; i < 12; i++) {
    slide.add(at(box(0.052, 0.004, 0.008, M.dark), 0, 0.0935, -0.2 - i * 0.025));
  }
  // vented muzzle ports across the front of the slide
  for (let i = 0; i < 4; i++) {
    slide.add(at(box(0.05, 0.004, 0.014, M.dark), 0, 0.0825, -0.43 - i * 0.022));
    for (const s of [-1, 1]) {
      slide.add(at(box(0.004, 0.03, 0.012, M.dark), s * 0.0432, 0.045, -0.43 - i * 0.022));
    }
  }
  // safety lever on the rear of the slide
  for (const s of [-1, 1]) {
    slide.add(at(rbox(0.012, 0.022, 0.05, M.blackSteel, 0.004, 2), s * 0.046, 0.06, -0.035));
  }
  // serrations on both sides of the rear slide
  for (let i = 0; i < 10; i++) {
    for (const s of [-1, 1]) {
      const cut = at(box(0.004, 0.06, 0.007, M.blackSteel), s * 0.0432, 0.04, -0.09 - i * 0.017);
      cut.rotation.x = 0.45;
      slide.add(cut);
    }
  }
  // ejection port on the right side
  slide.add(at(box(0.002, 0.026, 0.07, M.dark), 0.0428, 0.05, -0.3));
  // rear sight: two ears with a notch between them, on a base
  slide.add(at(box(0.03, 0.01, 0.03, M.blackSteel), 0, 0.087, -0.04));
  for (const s of [-1, 1]) {
    slide.add(at(rbox(0.008, 0.02, 0.026, M.blackSteel, 0.002, 2), s * 0.0115, 0.0925, -0.04));
  }
  // front sight: post with an orange dot on top, lined up with the rear notch
  slide.add(at(rbox(0.007, 0.02, 0.014, M.blackSteel, 0.002, 2), 0, 0.0925, -0.5));
  slide.add(
    at(
      ball(0.0022, new THREE.MeshBasicMaterial({ color: 0xff8a1a }), 6),
      0,
      SIGHT_Y + 0.0012,
      -0.5,
    ),
  );
  // (the orange dot is an emissive-looking MeshBasic so it reads in any light)
  g.add(slide);

  // ---- frame ----
  g.add(at(rbox(0.078, 0.06, 0.26, M.steel, 0.02), 0, -0.025, -0.12));
  for (const s of [-1, 1]) {
    g.add(at(box(0.006, 0.014, 0.2, M.blackSteel), s * 0.0405, -0.045, -0.14)); // frame rails
  }
  g.add(at(rbox(0.016, 0.026, 0.012, M.blackSteel, 0.004, 2), 0, 0.03, 0.02)); // hammer
  g.add(triggerGuard(M.steel, 0.045, 0.009, -0.035, -0.09));
  g.add(at(rbox(0.014, 0.036, 0.018, M.blackSteel, 0.005, 2), 0, -0.045, -0.085)); // trigger

  // ---- barrel, flash hider ----
  const barrel = cyl(0.022, 0.03, M.dark, 24);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.0, -0.535);
  g.add(barrel);

  // ---- grip, magwell flare, magazine ----
  const grip = rbox(0.078, 0.18, 0.118, M.grip, 0.03);
  grip.name = 'pistolGrip';
  grip.position.set(0, -0.13, -0.02);
  grip.rotation.x = gripRot;
  g.add(grip);
  const flare = rbox(0.08, 0.02, 0.106, M.polymer, 0.008, 2);
  flare.position.set(0, -0.215, -0.02);
  flare.rotation.x = gripRot;
  g.add(flare);

  const magOpts = { w: 0.062, h: 0.19, d: 0.082, r: 0.018, mat: M.mag, baseMat: M.polymer };
  const mag = buildMag(magOpts);
  mag.name = 'attachment-base-magazine';
  // Seat the base plate flush with the bottom of the grip, rather than below it.
  mag.position.set(0, -0.12, -0.02);
  mag.rotation.x = gripRot;
  g.add(mag);
  const newMag = buildMag(magOpts);
  newMag.position.copy(mag.position);
  newMag.rotation.x = gripRot;
  newMag.visible = false;
  g.add(newMag);

  if (!viewmodel) return g;

  // ---- muzzle ----
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0.0, -0.56);
  g.add(muzzle);
  const flash = ball(
    0.1,
    new THREE.MeshBasicMaterial({ color: 0xffaa00, transparent: true, opacity: 0 }),
  );
  flash.position.copy(muzzle.position);
  flash.visible = false;
  g.add(flash);

  // ---- hands ----
  const { leftHand } = addHands(g, {
    skinMat: M.skin,
    sleeveMat: M.sleeve,
    rightPos: new THREE.Vector3(0.01, -0.12, 0.02),
    rightRot: -0.3,
    leftPos: new THREE.Vector3(-0.04, -0.11, 0.02),
    leftRot: -0.3,
  });

  g.userData.flash = flash;
  g.userData.muzzle = muzzle;
  g.userData.mag = mag;
  g.userData.magBasePos = mag.position.clone();
  g.userData.newMag = newMag;
  g.userData.slide = slide;
  g.userData.slideBasePos = slide.position.clone();
  g.userData.slideTravel = 0.04;
  g.userData.boltPoint = new THREE.Vector3(0, 0.12, -0.04);
  g.userData.leftHand = leftHand;
  g.userData.leftHandBasePos = leftHand.position.clone();
  g.userData.reloadHandOffset = new THREE.Vector3(0, 0.045, 0.14);
  // Gun-group translation (rotation 0) that puts the rear notch and front post
  // on the camera's forward axis: x = 0 (sights are on x = 0), y = -SIGHT_Y.
  g.userData.adsOffset = new THREE.Vector3(-REST.x, -SIGHT_Y - REST.y, 0.11); // z: keeps the aimed distance as before
  return g;
}
