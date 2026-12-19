import * as THREE from 'three';
import { rbox, cyl, ball, segment } from '../shared/shapes.ts';
import { createEnemyMaterials } from '../shared/materials.ts';
import { DEFAULT_SKIN, type SkinKey } from '../../skins/definitions.ts';
import { getSpiderWebTexture } from './spider-web.ts';

// Enemy root sits on the ground (y = 0) and faces +Z. Roughly 1.8 units tall.
// The enemy's own right side is -X (it faces +Z), so armR/legR sit at -X.
//
// Rig (all in metres, relative to the parent):
//   group
//    +- hips (pelvis + legs; bobs while walking)
//    |    +- legL/legR  hip pivots  -> kneeL/kneeR -> footL/footR (ankle)
//    +- upper (torso, arms, neck, head pivot, rifle; leans/turns in enemyAI)
//         +- head (pivot at the neck base; head, goggles, eyes)
//         +- armR/armL shoulder pivots -> elbowR/elbowL -> handR/handL
//              (two-bone IK each frame, see systems/enemyRig.js)
//         +- gun (rifle; posed each frame). Locators on it: gripR, gripL,
//            stockPoint, muzzle. muzzleFlash hangs off muzzle.
//
// userData: hips, upper, head, legL, legR, kneeL, kneeR, footL, footR,
//           armL, armR, elbowL, elbowR, handL, handR, gun, gripR, gripL,
//           stockPoint, muzzle, muzzleFlash, eyes
// Every mesh carries userData.zone: 'head' | 'torso' | 'arm' | 'leg'.

export type HitZone = 'head' | 'torso' | 'arm' | 'leg';

export interface EnemyUserData {
  hips: THREE.Group;
  upper: THREE.Group;
  head: THREE.Group;
  legL: THREE.Group;
  legR: THREE.Group;
  kneeL: THREE.Group;
  kneeR: THREE.Group;
  footL: THREE.Object3D;
  footR: THREE.Object3D;
  armL: THREE.Group;
  armR: THREE.Group;
  elbowL: THREE.Group;
  elbowR: THREE.Group;
  handL: THREE.Mesh;
  handR: THREE.Mesh;
  gun: THREE.Group;
  gripR: THREE.Object3D;
  gripL: THREE.Object3D;
  stockPoint: THREE.Object3D;
  muzzle: THREE.Object3D;
  muzzleFlash: THREE.Group;
  eyes: THREE.Mesh[];
}

// Leg geometry shared with the walk IK in enemyAI.js
export const LEG = { hipX: 0.11, hipY: 0.94, thigh: 0.46, shin: 0.42, ankleY: 0.06 };
// Arm bone lengths shared with the arm IK in enemyAI.js
export const ARM = { upper: 0.3, fore: 0.3 };

const HEAD_Y = 1.48; // neck base; the head pivots here

// Muzzle flash geometry is shared by every enemy.
const FLASH_FRONT_GEO = new THREE.PlaneGeometry(0.12, 0.12);
const FLASH_SIDE_GEO = new THREE.PlaneGeometry(0.22, 0.07);
// Flash planes are visual only: they must never be picked by shooting.js.
const noRaycast = (): void => {};

interface EnemyRenderResources {
  materials: THREE.Material[];
  hitMaterials: THREE.MeshStandardMaterial[];
  geometries: Set<THREE.BufferGeometry>;
}

// Attachments can borrow shared weapon assets. Track only what this rig creates.
const renderResources = new WeakMap<THREE.Group, EnemyRenderResources>();

export function getEnemyRenderResources(model: THREE.Group): EnemyRenderResources {
  return renderResources.get(model)!;
}

export function setEnemyHitFlash(model: THREE.Group, intensity: number): void {
  for (const material of getEnemyRenderResources(model).hitMaterials) {
    material.emissive.setRGB(intensity * 0.5, 0, 0);
  }
}

export function disposeEnemyModel(model: THREE.Group): void {
  const resources = renderResources.get(model);
  if (!resources) return;
  for (const geometry of resources.geometries) geometry.dispose();
  for (const material of resources.materials) material.dispose();
  renderResources.delete(model);
}

export function buildEnemyModel(skin: SkinKey = DEFAULT_SKIN): THREE.Group {
  const group = new THREE.Group();
  const m = createEnemyMaterials();
  const kitty = skin === 'hello-kitty' || skin === 'hello-kitty-bangs';
  if (skin !== 'soldier') {
    const palette = {
      'hello-kitty': [0xf6a9c8, 0xfff8f6, 0xe96798],
      'hello-kitty-bangs': [0xf6a9c8, 0xfff8f6, 0xe96798],
      'spider-man': [0x2454a8, 0xc92230, 0xb81e29],
      batman: [0x555963, 0x171a20, 0x252932],
      rick: [0xe9f0e9, 0x98d9df, 0xb5e1e4],
      morty: [0xf3d34f, 0x633f2c, 0xf3d34f],
      link: [0x4c8f42, 0x477b3b, 0x4c8f42],
      'pouria-vali': [0x9b91bd, 0xe4b49e, 0x713b70],
    }[skin];
    for (const material of [m.uniform, m.helmet, m.vest]) {
      material.map = null;
      material.bumpMap = null;
    }
    m.uniform.color.setHex(palette[0]!);
    m.helmet.color.setHex(palette[1]!);
    m.vest.color.setHex(palette[2]!);
    m.skin.color.setHex(palette[1]!);
    m.glove.color.setHex(palette[1]!);
    m.gear.color.setHex(palette[2]!);
    m.boot.color.setHex(palette[1]!);
    m.eye.color.setHex(kitty ? 0x171717 : 0xffffff);
    if (skin === 'rick' || skin === 'morty' || skin === 'link' || skin === 'pouria-vali') {
      m.skin.color.setHex(0xe4b49e);
      m.glove.color.copy(m.skin.color);
      m.boot.color.setHex(0x4a3830);
    }
    if (skin === 'spider-man') {
      for (const material of [m.skin, m.helmet, m.vest, m.glove, m.boot, m.gear]) {
        material.map = getSpiderWebTexture();
        material.bumpMap = null;
      }
    }
  }
  const materials = Object.values(m);
  // Keep the shared head collision surface without rendering a soldier helmet on other skins.
  const helmetMaterial =
    skin === DEFAULT_SKIN
      ? m.helmet
      : new THREE.MeshBasicMaterial({
          transparent: true,
          opacity: 0,
          depthWrite: false,
          colorWrite: false,
        });
  if (helmetMaterial !== m.helmet) materials.push(helmetMaterial);
  const beltMaterial =
    skin === 'batman'
      ? new THREE.MeshStandardMaterial({ color: 0xd5a62c, roughness: 0.65, metalness: 0.2 })
      : m.gear;
  if (beltMaterial !== m.gear) materials.push(beltMaterial);
  const pants =
    skin === 'morty'
      ? new THREE.MeshStandardMaterial({ color: 0x315e9d, roughness: 0.9 })
      : m.uniform;
  if (pants !== m.uniform) materials.push(pants);
  const hitMaterials = materials.filter(
    (material): material is THREE.MeshStandardMaterial =>
      material instanceof THREE.MeshStandardMaterial,
  );
  const geometries = new Set<THREE.BufferGeometry>();
  renderResources.set(group, { materials, hitMaterials, geometries });

  // Adds a mesh to a parent, tagging its hit zone.
  const add = <T extends THREE.Object3D>(
    parent: THREE.Object3D,
    mesh: T,
    zone: HitZone,
    shadow = false,
  ): T => {
    mesh.userData.zone = zone;
    mesh.castShadow = shadow;
    if (
      mesh instanceof THREE.Mesh &&
      mesh.geometry !== FLASH_FRONT_GEO &&
      mesh.geometry !== FLASH_SIDE_GEO
    ) {
      geometries.add(mesh.geometry);
    }
    parent.add(mesh);
    return mesh;
  };

  // Ellipsoidal lathe: profile is [radius, y] pairs, bottom to top.
  const lathe = (
    profile: readonly (readonly [number, number])[],
    mat: THREE.Material,
    sx: number,
    sz: number,
  ): THREE.Mesh => {
    const pts = profile.map(([r, y]) => new THREE.Vector2(r, y));
    const mesh = new THREE.Mesh(new THREE.LatheGeometry(pts, 28), mat);
    mesh.scale.set(sx, 1, sz);
    return mesh;
  };

  const hips = new THREE.Group();
  const upper = new THREE.Group();
  group.add(hips);
  group.add(upper);
  group.userData.hips = hips;
  group.userData.upper = upper;

  // ---- pelvis & belt (hips group) ----
  add(
    hips,
    lathe(
      [
        [0.001, 0.78],
        [0.13, 0.8],
        [0.16, 0.86],
        [0.17, 0.93],
        [0.16, 1.0],
        [0.001, 1.01],
      ],
      pants,
      skin === 'pouria-vali' ? 1.8 : 1.3,
      skin === 'pouria-vali' ? 1.15 : 0.68,
    ),
    'torso',
    true,
  );

  const belt = add(hips, cyl(0.19, 0.075, beltMaterial, 32), 'torso');
  belt.name = 'utilityBelt';
  belt.scale.set(skin === 'pouria-vali' ? 1.8 : 1.32, 1, skin === 'pouria-vali' ? 1.15 : 0.74);
  belt.position.set(0, 0.9, 0);

  // belt pouches on each hip
  for (const side of skin === 'spider-man' || skin === 'pouria-vali' ? [] : [-1, 1]) {
    add(hips, rbox(0.1, 0.13, 0.1, beltMaterial, 0.02), 'torso').position.set(
      side * 0.25,
      0.88,
      0.0,
    );
  }

  // ---- torso & plate carrier (upper group) ----
  add(
    upper,
    lathe(
      [
        [0.001, 0.86],
        [0.15, 0.88],
        [0.155, 0.95],
        [0.17, 1.05],
        [0.19, 1.18],
        [0.19, 1.3],
        [0.178, 1.4],
        [0.13, 1.48],
        [0.075, 1.53],
        [0.001, 1.55],
      ],
      m.uniform,
      skin === 'pouria-vali' ? 1.95 : 1.35,
      skin === 'pouria-vali' ? 1.15 : 0.7,
    ),
    'torso',
    true,
  );

  // plate carrier front / back plates and side panels
  if (skin !== 'pouria-vali') {
    add(upper, rbox(0.44, 0.4, 0.085, m.vest, 0.03), 'torso').position.set(0, 1.2, 0.15);
    add(upper, rbox(0.44, 0.4, 0.085, m.vest, 0.03), 'torso').position.set(0, 1.2, -0.15);
  }
  for (const side of skin === 'pouria-vali' ? [] : [-1, 1]) {
    add(
      upper,
      rbox(0.1, 0.36, 0.22, skin === 'spider-man' ? m.uniform : m.vest, 0.03),
      'torso',
    ).position.set(side * 0.25, 1.2, 0);
    // shoulder straps
    add(upper, rbox(0.1, 0.05, 0.3, m.vest, 0.02), 'torso').position.set(side * 0.16, 1.5, 0);
  }

  // front magazine pouches
  for (const x of skin === 'spider-man' || skin === 'pouria-vali' ? [] : [-0.13, 0, 0.13]) {
    add(upper, rbox(0.1, 0.14, 0.07, m.gear, 0.02), 'torso', true).position.set(x, 1.12, 0.225);
  }
  // radio on the chest rig with antenna
  if (skin !== 'spider-man' && skin !== 'pouria-vali') {
    add(upper, rbox(0.055, 0.12, 0.035, m.gear, 0.01), 'torso').position.set(0.2, 1.36, 0.19);
    add(upper, cyl(0.004, 0.3, m.gear, 6), 'torso').position.set(0.24, 1.52, 0.12);
  }

  // ---- neck (stays with the torso) ----
  add(upper, cyl(0.055, 0.12, m.skin, 16), 'head').position.set(0, 1.54, 0);

  // ---- head (pivot at the neck base so it can turn and tilt) ----
  const head = new THREE.Group();
  head.position.set(0, HEAD_Y, 0);
  upper.add(head);
  group.userData.head = head;
  const hAdd = <T extends THREE.Object3D>(mesh: T, zone: HitZone, shadow = false): T =>
    add(head, mesh, zone, shadow);

  // Other operators draw their own head over the shared hit geometry.
  const face = hAdd(ball(0.1, skin === DEFAULT_SKIN ? m.skin : helmetMaterial, 24), 'head', true);
  face.name = 'soldierFace';
  face.scale.set(0.86, 1.12, 0.95);
  face.position.set(0, 0.16, 0);

  const helmet = new THREE.Mesh(
    new THREE.SphereGeometry(0.13, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2),
    helmetMaterial,
  );
  helmet.scale.set(1, 0.92, 1.08);
  helmet.position.set(0, 0.2, -0.005);
  helmet.name = 'soldierHelmet';
  hAdd(helmet, 'head', true);
  // brim over the eyes
  if (skin === DEFAULT_SKIN) {
    hAdd(rbox(0.22, 0.018, 0.1, m.gear, 0.008), 'head').position.set(0, 0.21, 0.12);
    // NVG mount on top
    hAdd(rbox(0.05, 0.03, 0.08, m.gear, 0.01), 'head').position.set(0, 0.31, -0.03);
  }
  // The soldier's helmet straps would cover the other operators' ears.
  if (skin === DEFAULT_SKIN) {
    for (const side of [-1, 1]) {
      const strap = hAdd(rbox(0.016, 0.12, 0.22, m.gear, 0.005), 'head');
      strap.name = 'helmetStrap';
      strap.position.set(side * 0.1, 0.12, 0.02);
    }
  }

  // goggles: frame plus two glowing red lenses (userData.eyes)
  if (skin === DEFAULT_SKIN)
    hAdd(rbox(0.2, 0.055, 0.05, m.gear, 0.02), 'head').position.set(0, 0.165, 0.11);
  const eyeL = hAdd(ball(0.018, m.eye, 12), 'head');
  eyeL.scale.set(1, 1, 0.5);
  eyeL.position.set(-0.05, 0.165, 0.13);
  const eyeR = hAdd(ball(0.018, m.eye, 12), 'head');
  eyeR.scale.set(1, 1, 0.5);
  eyeR.position.set(0.05, 0.165, 0.13);
  if (skin === 'pouria-vali') {
    eyeL.visible = false;
    eyeR.visible = false;
  }
  group.userData.eyes = [eyeL, eyeR];

  // ---- arms (shoulder pivots in upper group; IK sets the rotations) ----
  // side -1 is the enemy's right arm (-X), side +1 the left.
  const makeArm = (side: number): { pivot: THREE.Group; elbow: THREE.Group; hand: THREE.Mesh } => {
    const pivot = new THREE.Group();
    pivot.position.set(side * (skin === 'pouria-vali' ? 0.34 : 0.245), 1.44, 0);
    add(pivot, ball(skin === 'pouria-vali' ? 0.105 : 0.068, m.uniform, 16), 'arm', true); // shoulder
    add(
      pivot,
      segment(
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0, -ARM.upper, 0),
        skin === 'pouria-vali' ? 0.095 : 0.058,
        m.uniform,
        12,
      ),
      'arm',
      true,
    );

    const elbow = new THREE.Group();
    elbow.position.set(0, -ARM.upper, 0);
    pivot.add(elbow);
    add(elbow, ball(skin === 'pouria-vali' ? 0.085 : 0.05, m.uniform, 12), 'arm'); // elbow
    add(
      elbow,
      segment(
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0, -ARM.fore, 0),
        skin === 'pouria-vali' ? 0.082 : 0.05,
        skin === 'batman' || skin === 'spider-man' ? m.glove : m.uniform,
        12,
      ),
      'arm',
      true,
    );
    // The hand is centred on the wrist; the wrist sits on the grip.
    const hand = add(elbow, ball(0.045, m.glove, 14), 'arm');
    hand.scale.set(0.9, 1.35, 0.65);
    hand.position.set(0, -ARM.fore, 0);

    upper.add(pivot);
    return { pivot, elbow, hand };
  };
  const R = makeArm(-1);
  const L = makeArm(1);
  group.userData.armR = R.pivot;
  group.userData.elbowR = R.elbow;
  group.userData.handR = R.hand;
  group.userData.armL = L.pivot;
  group.userData.elbowL = L.elbow;
  group.userData.handL = L.hand;

  // Cosmetic details never participate in hit testing; the existing rig remains authoritative.
  if (skin !== 'soldier') {
    const detail = (parent: THREE.Object3D, mesh: THREE.Mesh): THREE.Mesh => {
      geometries.add(mesh.geometry);
      mesh.raycast = noRaycast;
      parent.add(mesh);
      return mesh;
    };
    const markerMat = new THREE.MeshStandardMaterial({ color: 0xffffff });
    materials.push(markerMat);
    hitMaterials.push(markerMat);
    const marker = detail(L.pivot, cyl(0.071, 0.045, markerMat, 16));
    marker.position.y = -0.12;
    group.userData.teamMarkers = [markerMat];
    // Cover the soldier's equipment with a recognisable face or mask while leaving the
    // original hit meshes in place beneath it.
    const mask = detail(head, ball(kitty ? 0.15 : 0.13, m.skin, 24));
    mask.scale.set(kitty ? 1.15 : 0.85, 1, 0.9);
    mask.position.set(0, 0.18, 0.045);
    for (const side of skin === 'pouria-vali' ? [] : [-1, 1]) {
      const human = skin === 'rick' || skin === 'morty' || skin === 'link';
      const eye = detail(head, ball(kitty ? 0.012 : 0.025, m.eye, 12));
      eye.scale.set(kitty || human ? 1 : 1.5, 1, 0.35);
      eye.position.set(side * 0.055, 0.19, 0.17);
      if (human) {
        const pupil = detail(head, ball(0.007, m.metal, 10));
        pupil.position.set(side * 0.055, 0.19, 0.18);
      }
    }
    if (skin === 'pouria-vali') {
      const white = new THREE.MeshStandardMaterial({ color: 0xe9eceb, roughness: 0.85 });
      const undershirt = new THREE.MeshStandardMaterial({ color: 0x8dbbd0, roughness: 0.9 });
      const dark = new THREE.MeshStandardMaterial({ color: 0x201c20, roughness: 0.8 });
      materials.push(white, undershirt, dark);
      hitMaterials.push(white, undershirt, dark);
      const hair = detail(head, ball(0.14, white, 24));
      hair.name = 'pouriaHair';
      hair.scale.set(0.95, 1.12, 0.75);
      hair.position.set(0, 0.2, -0.035);
      const hairline = detail(head, ball(0.115, white, 24));
      hairline.name = 'pouriaHairline';
      hairline.scale.set(1, 0.35, 0.55);
      hairline.position.set(0, 0.295, 0.065);
      for (const side of [-1, 1]) {
        const lock = detail(head, ball(0.07, white, 16));
        lock.scale.set(0.7, 1.65, 0.8);
        lock.position.set(side * 0.105, 0.12, -0.04);
        const eye = detail(head, ball(0.009, dark, 12));
        eye.position.set(side * 0.047, 0.205, 0.167);
        const brow = detail(head, rbox(0.068, 0.022, 0.025, white, 0.01));
        brow.name = 'pouriaEyebrow';
        brow.position.set(side * 0.05, 0.24, 0.163);
        const moustache = detail(head, ball(0.047, white, 16));
        moustache.name = 'pouriaMoustache';
        moustache.scale.set(1.15, 0.55, 0.55);
        moustache.position.set(side * 0.042, 0.13, 0.17);
      }
      const beard = detail(head, ball(0.12, white, 24));
      beard.name = 'pouriaBeard';
      beard.scale.set(1.05, 0.65, 0.65);
      beard.position.set(0, 0.075, 0.095);
      const nose = detail(head, ball(0.024, m.skin, 16));
      nose.scale.set(0.8, 1.3, 0.7);
      nose.position.set(0, 0.17, 0.175);
      // A flat inset follows the front of the robe instead of protruding in profile.
      const shirtShape = new THREE.Shape();
      shirtShape.moveTo(-0.1, 0.09);
      shirtShape.lineTo(0.1, 0.09);
      shirtShape.lineTo(0, -0.09);
      shirtShape.closePath();
      const shirt = detail(upper, new THREE.Mesh(new THREE.ShapeGeometry(shirtShape), undershirt));
      shirt.name = 'pouriaUndershirt';
      shirt.position.set(0, 1.39, 0.205);
      const lapel = detail(upper, rbox(0.018, 0.4, 0.018, m.uniform, 0.006));
      lapel.name = 'pouriaLapel';
      lapel.rotation.z = -0.55;
      lapel.position.set(-0.04, 1.2, 0.22);
      const robe = detail(
        hips,
        new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.37, 0.82, 32, 1, true), m.uniform),
      );
      robe.name = 'pouriaRobe';
      robe.scale.z = 0.68;
      robe.position.y = 0.53;
    }
    if (skin === 'rick') {
      // A fan of broad spikes surrounds the crown and sides behind the face.
      const hair = new THREE.MeshStandardMaterial({ color: 0x5bcbd5, roughness: 0.72 });
      materials.push(hair);
      hitMaterials.push(hair);
      const cap = detail(head, ball(0.13, hair, 20));
      cap.name = 'rickHair';
      cap.scale.set(1.05, 1.12, 0.65);
      cap.position.set(0, 0.19, -0.035);
      for (let i = 0; i <= 8; i++) {
        const angle = -Math.PI * 0.7 + (i * Math.PI * 1.4) / 8;
        const dir = new THREE.Vector3(Math.sin(angle), Math.cos(angle), 0);
        const spike = detail(head, new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.17, 8), hair));
        spike.name = 'rickHairSpike';
        spike.position.set(dir.x * 0.13, 0.19 + dir.y * 0.14, -0.035);
        spike.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      }
      for (const side of [-1, 1]) {
        const coat = detail(upper, rbox(0.14, 0.48, 0.04, m.uniform, 0.01));
        coat.position.set(side * 0.16, 1.18, 0.22);
      }
    }
    if (skin === 'morty') {
      const hair = detail(head, ball(0.12, m.helmet, 16));
      hair.scale.set(0.95, 0.48, 0.9);
      hair.position.set(0, 0.29, 0);
    }
    if (skin === 'link') {
      const hair = new THREE.MeshStandardMaterial({ color: 0xe9c55d, roughness: 0.9 });
      materials.push(hair);
      hitMaterials.push(hair);
      const fringe = detail(head, rbox(0.19, 0.055, 0.05, hair, 0.012));
      fringe.position.set(0, 0.275, 0.13);
      const hat = detail(head, new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.27, 8), m.helmet));
      hat.position.set(0, 0.36, -0.035);
      hat.rotation.x = -0.5;
      for (const side of [-1, 1]) {
        const ear = detail(head, new THREE.Mesh(new THREE.ConeGeometry(0.025, 0.11, 5), m.skin));
        ear.position.set(side * 0.13, 0.19, 0);
        ear.rotation.z = -side * 1.1;
      }
    }
    if (skin === 'batman' || kitty) {
      for (const side of [-1, 1]) {
        const ear = detail(
          head,
          new THREE.Mesh(
            new THREE.ConeGeometry(kitty ? 0.045 : 0.032, kitty ? 0.15 : 0.13, 4),
            m.helmet,
          ),
        );
        ear.name = kitty ? 'kittyEar' : 'batmanEar';
        ear.position.set(side * (kitty ? 0.09 : 0.06), kitty ? 0.32 : 0.3, 0.045);
      }
    }
    if (kitty) {
      const ribbon = new THREE.MeshStandardMaterial({ color: 0xf6a9c8, roughness: 0.7 });
      materials.push(ribbon);
      hitMaterials.push(ribbon);
      const bow = new THREE.Group();
      bow.name = 'kittyRibbon';
      bow.position.set(-0.1, 0.3, 0.165);
      bow.rotation.z = 0.4;
      head.add(bow);
      for (const side of [-1, 1]) {
        const outline = detail(bow, ball(0.045, m.gear, 16));
        outline.name = 'ribbonLoop';
        outline.scale.set(1.05, 0.9, 0.3);
        outline.position.set(side * 0.045, 0, 0);
        const fill = detail(bow, ball(0.039, ribbon, 16));
        fill.scale.set(1.05, 0.9, 0.3);
        fill.position.set(side * 0.045, 0, 0.006);
      }
      const knot = detail(bow, ball(0.026, m.gear, 16));
      knot.scale.z = 0.65;
      knot.position.z = 0.015;
      const knotFill = detail(bow, ball(0.021, ribbon, 16));
      knotFill.scale.z = 0.65;
      knotFill.position.z = 0.023;
      for (const side of [-1, 1]) {
        for (const y of [0.11, 0.14, 0.17]) {
          const whisker = detail(head, rbox(0.1, 0.005, 0.005, m.eye, 0.001));
          whisker.position.set(side * 0.12, y, 0.1);
        }
      }
    }
    if (skin === 'hello-kitty-bangs') {
      const hair = new THREE.MeshStandardMaterial({ color: 0x171717, roughness: 0.85 });
      materials.push(hair);
      hitMaterials.push(hair);
      for (let i = -2; i <= 2; i++) {
        const lock = detail(head, ball(0.045, hair, 16));
        lock.name = 'kittyBangs';
        lock.scale.set(0.75, 1.15, 0.4);
        lock.position.set(i * 0.032, 0.285 - Math.abs(i) * 0.006, 0.158 - Math.abs(i) * 0.006);
      }
    }
    if (skin === 'batman') {
      const cape = detail(upper, rbox(0.45, 0.8, 0.025, m.helmet, 0.02));
      cape.position.set(0, 0.99, -0.19);
      for (const [arm, side] of [
        [R.elbow, -1],
        [L.elbow, 1],
      ] as const) {
        for (let i = 0; i < 3; i++) {
          const fin = detail(arm, new THREE.Mesh(new THREE.ConeGeometry(0.025, 0.11, 4), m.glove));
          fin.name = 'batmanGauntletFin';
          fin.position.set(side * 0.065, -0.07 - i * 0.075, 0);
          fin.rotation.z = -side * 1.1;
        }
      }
    }
    if (skin === 'batman' || skin === 'spider-man') {
      const emblem = detail(upper, ball(0.04, skin === 'batman' ? m.gear : m.metal, 12));
      emblem.name = skin === 'spider-man' ? 'spiderEmblem' : 'batEmblem';
      emblem.scale.set(2.2, 0.8, 0.25);
      emblem.position.set(0, 1.3, 0.2);
      if (skin === 'spider-man') {
        for (const side of [-1, 1]) {
          for (let i = 0; i < 3; i++) {
            const leg = detail(upper, rbox(0.07, 0.008, 0.006, m.metal, 0.002));
            leg.position.set(side * 0.065, 1.27 + i * 0.025, 0.205);
            leg.rotation.z = side * (i - 1) * 0.45;
          }
        }
      }
    }
  }

  // ---- legs (hip pivots in hips group) ----
  const makeLeg = (side: number): { hip: THREE.Group; knee: THREE.Group; ankle: THREE.Group } => {
    const hip = new THREE.Group();
    hip.position.set(side * LEG.hipX, LEG.hipY, 0);
    hips.add(hip);

    add(
      hip,
      segment(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, -LEG.thigh, 0), 0.088, pants, 12),
      'leg',
      true,
    );

    const knee = new THREE.Group();
    knee.position.set(0, -LEG.thigh, 0);
    hip.add(knee);
    add(knee, ball(0.075, pants, 14), 'leg');
    add(
      knee,
      segment(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, -LEG.shin, 0), 0.068, pants, 12),
      'leg',
      true,
    );
    // calf bulge and knee pad
    const calf = add(knee, ball(0.07, pants, 14), 'leg');
    calf.scale.set(1, 1.8, 1);
    calf.position.set(0, -0.13, -0.015);
    add(
      knee,
      rbox(
        0.13,
        0.12,
        0.06,
        skin === 'morty' || skin === 'spider-man' || skin === 'pouria-vali' ? pants : m.gear,
        0.025,
      ),
      'leg',
    ).position.set(0, 0, 0.085);

    const ankle = new THREE.Group();
    ankle.position.set(0, -LEG.shin, 0);
    knee.add(ankle);
    if (skin === 'spider-man') {
      const boot = add(
        knee,
        segment(
          new THREE.Vector3(0, -0.2, 0),
          new THREE.Vector3(0, -LEG.shin, 0),
          0.071,
          m.boot,
          12,
        ),
        'leg',
        true,
      );
      boot.name = 'spiderBoot';
    }
    // boot: sole (bottom at ankle-local y = -0.06 so the sole sits on y=0)
    add(ankle, rbox(0.15, 0.08, 0.31, m.boot, 0.03), 'leg', true).position.set(0, -0.02, 0.06);
    add(ankle, rbox(0.13, 0.18, 0.13, m.boot, 0.03), 'leg').position.set(0, 0.04, -0.005);
    add(ankle, rbox(0.14, 0.07, 0.08, m.boot, 0.03), 'leg').position.set(0, -0.03, 0.18);

    return { hip, knee, ankle };
  };
  const legL = makeLeg(1); // enemy's left (+X)
  const legR = makeLeg(-1); // enemy's right (-X)
  if (skin === 'pouria-vali') {
    // Keep the animated hit rig and feet, but do not draw legs through the robe.
    for (const leg of [legL, legR]) {
      for (const part of [...leg.hip.children, ...leg.knee.children]) {
        if (part instanceof THREE.Mesh) part.visible = false;
      }
    }
  }
  group.userData.legL = legL.hip;
  group.userData.legR = legR.hip;
  group.userData.kneeL = legL.knee;
  group.userData.kneeR = legR.knee;
  group.userData.footL = legL.ankle;
  group.userData.footR = legR.ankle;

  // ---- rifle (local frame: muzzle +Z, stock -Z, up +Y) ----
  const gun = new THREE.Group();
  gun.name = 'rifle';
  add(gun, rbox(0.075, 0.1, 0.3, m.metal, 0.02), 'arm', true); // receiver
  add(gun, rbox(0.06, 0.065, 0.2, m.metal, 0.02), 'arm').position.set(0, -0.005, 0.15); // handguard
  const barrel = add(gun, cyl(0.011, 0.24, m.metal, 10), 'arm');
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0, 0.38);
  const brake = add(gun, cyl(0.016, 0.04, m.metal, 10), 'arm');
  brake.rotation.x = Math.PI / 2;
  brake.position.set(0, 0, 0.52);
  add(gun, rbox(0.05, 0.12, 0.18, m.gear, 0.03), 'arm').position.set(0, -0.01, -0.25); // stock
  add(gun, rbox(0.04, 0.14, 0.06, m.gear, 0.01), 'arm').position.set(0, -0.12, 0.05); // magazine
  add(gun, rbox(0.04, 0.11, 0.05, m.gear, 0.015), 'arm').position.set(0, -0.11, -0.1); // pistol grip
  add(gun, rbox(0.045, 0.05, 0.1, m.gear, 0.01), 'arm').position.set(0, 0.075, 0.02); // optic

  // Locators (Object3D, not meshes, so they are never hit-tested).
  const locator = (name: string, x: number, y: number, z: number): THREE.Object3D => {
    const o = new THREE.Object3D();
    o.name = name;
    o.position.set(x, y, z);
    gun.add(o);
    return o;
  };
  const gripR = locator('gripR', 0, -0.12, -0.1); // pistol grip, right hand
  const gripL = locator('gripL', 0, -0.035, 0.08); // handguard (rear part), left hand
  const stockPoint = locator('stockPoint', 0, -0.01, -0.34); // butt of the stock
  const muzzle = locator('muzzle', 0, 0, 0.54); // barrel tip

  // Muzzle flash: crossed planes at the muzzle, hidden until a shot.
  const flash = new THREE.Group();
  flash.name = 'muzzleFlash';
  flash.visible = false;
  muzzle.add(flash);
  const flashFront = new THREE.Mesh(FLASH_FRONT_GEO, m.flash);
  const flashSide = new THREE.Mesh(FLASH_SIDE_GEO, m.flash);
  flashSide.rotation.y = Math.PI / 2;
  flashSide.position.z = 0.05;
  for (const pl of [flashFront, flashSide]) {
    add(flash, pl, 'arm');
    pl.raycast = noRaycast;
  }

  gun.position.set(-0.11, 1.4, 0.4); // placeholder; enemyAI poses it every frame
  upper.add(gun);
  group.userData.gun = gun;
  group.userData.gripR = gripR;
  group.userData.gripL = gripL;
  group.userData.stockPoint = stockPoint;
  group.userData.muzzle = muzzle;
  group.userData.muzzleFlash = flash;

  group.castShadow = true;
  return group;
}
