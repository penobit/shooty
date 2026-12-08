import * as THREE from 'three';
import { WEAPONS } from '../../../weapons/definitions.ts';
import { rbox, cyl, ball, at } from '../../shared/shapes.ts';
import { addHands } from '../../hands.ts';
import { getWeaponMaterials } from '../weapon-materials.ts';
import { box, flashHider, buildMag, triggerGuard } from '../parts.ts';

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

  // glass: dark blue-green, physically tinted, transparent
  const glass = new THREE.MeshPhysicalMaterial({
    color: 0x9fd8d0,
    transparent: true,
    opacity: 0.07,
    roughness: 0.05,
    metalness: 0,
    clearcoat: 1,
    clearcoatRoughness: 0.03,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  // ---- receivers ----
  g.add(at(rbox(0.12, 0.09, 0.62, M.polymer, 0.03), 0, -0.035, -0.33)); // lower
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

  // ---- optics: round sight tube ----
  // Thin open tubes: the player looks straight through the circular opening.
  const sightMat = M.blackSteel.clone();
  sightMat.side = THREE.DoubleSide;
  const openTube = (r: number, len: number, z: number): void => {
    const t = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 32, 1, true), sightMat);
    t.rotation.x = Math.PI / 2;
    t.position.set(0, SCOPE_Y, z);
    g.add(t);
    // thin rim at the rear edge
    const rim = new THREE.Mesh(new THREE.TorusGeometry(r, 0.003, 8, 32), M.blackSteel);
    rim.position.set(0, SCOPE_Y, z + len / 2);
    g.add(rim);
  };
  openTube(0.034, 0.05, EYE_LENS_Z - 0.025); // sight
  // glass in the sight
  const eyeLens = new THREE.Mesh(new THREE.CircleGeometry(0.033, 32), glass);
  eyeLens.position.set(0, SCOPE_Y, EYE_LENS_Z - 0.01);
  g.add(eyeLens);
  // mounts on the rail
  g.add(at(rbox(0.05, 0.03, 0.07, M.blackSteel, 0.008, 2), 0, 0.125, EYE_LENS_Z - 0.03));

  // ---- lower: magwell flare, magazine, grip, trigger ----
  g.add(at(rbox(0.085, 0.04, 0.14, M.polymer, 0.015), 0, -0.085, -0.3));
  const magOpts = { w: 0.075, h: 0.22, d: 0.12, r: 0.02, mat: M.mag, baseMat: M.polymer };
  const mag = buildMag(magOpts);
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
  g.add(at(rbox(0.04, 0.04, 0.3, M.blackSteel, 0.015), 0, 0.02, 0.15)); // buffer tube
  g.add(at(rbox(0.055, 0.1, 0.26, M.polymer, 0.02), 0, -0.01, 0.27)); // slim stock
  g.add(at(rbox(0.06, 0.12, 0.025, M.rubber, 0.01, 2), 0, -0.01, 0.41)); // butt pad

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
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.01, -0.85);
  g.add(barrel);

  // front sight post on the barrel (below the scope line)
  g.add(at(rbox(0.022, 0.012, 0.03, M.blackSteel, 0.004, 2), 0, 0.036, -0.92));
  g.add(at(rbox(0.01, 0.03, 0.018, M.blackSteel, 0.003, 2), 0, 0.06, -0.92));

  // ---- flash hider ----
  const hider = flashHider(0.02, 0.09, M.blackSteel, M.dark, 6);
  hider.position.set(0, 0.01, -1.14);
  g.add(hider);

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

  // reticle: thin crosshair with a gap, mil-dots and a glowing red centre dot, drawn on a
  // plane inside the tube so it is seen through the eyepiece lens (correct size/alignment)
  {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const x = c.getContext('2d') as CanvasRenderingContext2D;
    x.clearRect(0, 0, 256, 256);
    x.strokeStyle = 'rgba(8,8,8,0.95)';
    x.lineWidth = 4;
    x.beginPath();
    x.moveTo(128, 6);
    x.lineTo(128, 112);
    x.moveTo(128, 144);
    x.lineTo(128, 250);
    x.moveTo(6, 128);
    x.lineTo(112, 128);
    x.moveTo(144, 128);
    x.lineTo(250, 128);
    x.stroke();
    x.lineWidth = 8; // heavy outer posts
    x.beginPath();
    x.moveTo(128, 6);
    x.lineTo(128, 44);
    x.moveTo(128, 212);
    x.lineTo(128, 250);
    x.moveTo(6, 128);
    x.lineTo(44, 128);
    x.moveTo(212, 128);
    x.lineTo(250, 128);
    x.stroke();
    x.fillStyle = 'rgba(8,8,8,0.95)';
    for (let i = 1; i <= 3; i++) {
      // mil-dots
      for (const d of [-1, 1]) {
        x.beginPath();
        x.arc(128 + d * i * 22, 128, 2.6, 0, 7);
        x.fill();
        x.beginPath();
        x.arc(128, 128 + d * i * 22, 2.6, 0, 7);
        x.fill();
      }
    }
    const glow = x.createRadialGradient(128, 128, 0, 128, 128, 16);
    glow.addColorStop(0, 'rgba(255,60,40,1)');
    glow.addColorStop(0.4, 'rgba(255,40,30,0.85)');
    glow.addColorStop(1, 'rgba(255,40,30,0)');
    x.fillStyle = glow;
    x.beginPath();
    x.arc(128, 128, 16, 0, 7);
    x.fill();
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const reticle = new THREE.Mesh(
      new THREE.PlaneGeometry(0.036, 0.036),
      new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    reticle.position.set(0, SCOPE_Y, EYE_LENS_Z - 0.02);
    reticle.renderOrder = 5;
    g.add(reticle);
  }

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
