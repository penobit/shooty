import * as THREE from 'three';
import { addHands } from '../hands.ts';
import { at, ball, cyl, rbox } from '../shared/shapes.ts';
import { FIREARM_CATALOG, type FirearmKey } from '../../weapons/catalog.ts';
import { WEAPONS } from '../../weapons/definitions.ts';
import type { FiringHand } from '../../weapons/types.ts';
import { buildAug } from './assault/aug.ts';
import { buildAR } from './assault/m4a1.ts';
import { buildAK47 } from './assault/ak47.ts';
import { buildPistol } from './pistols/deset-eagle.ts';
import { buildMP5 } from './smg/mp5.ts';
import { buildSniper, buildSniperScope } from './snipe/awp.ts';
import { buildMag, buildRoundSight, triggerGuard } from './parts.ts';
import { getWeaponMaterials } from './weapon-materials.ts';
import { decorateWeapon } from './customization.ts';
import type { WeaponCustomization } from '../../weapons/customization.ts';

const existingModels = {
  ar: buildAR,
  ak47: buildAK47,
  aug: buildAug,
  pistol: buildPistol,
  mp5: buildMP5,
  sniper: buildSniper,
};
type NewFirearm = Exclude<FirearmKey, keyof typeof existingModels>;

// Original silhouettes drawn with the same materials and scale as the existing viewmodels.
// Lengths are receiver, muzzle distance and stock respectively.
const shapes: Record<NewFirearm, [number, number, number, 'black' | 'olive' | 'wood' | 'silver']> =
  {
    glock: [0.34, 0.4, 0, 'black'],
    usp: [0.38, 0.5, 0, 'black'],
    p228: [0.31, 0.38, 0, 'silver'],
    elites: [0.37, 0.45, 0, 'silver'],
    fiveseven: [0.4, 0.46, 0, 'olive'],
    m3: [0.52, 1.35, 0.4, 'black'],
    xm1014: [0.57, 1.24, 0.36, 'silver'],
    mac10: [0.45, 0.55, 0.28, 'black'],
    tmp: [0.37, 0.66, 0, 'black'],
    ump45: [0.54, 0.78, 0.4, 'black'],
    p90: [0.62, 0.74, 0.25, 'olive'],
    galil: [0.66, 1.1, 0.4, 'black'],
    famas: [0.68, 0.98, 0.38, 'black'],
    sg552: [0.56, 1.04, 0.38, 'olive'],
    scout: [0.63, 1.5, 0.43, 'olive'],
    sg550: [0.68, 1.39, 0.43, 'olive'],
    g3sg1: [0.71, 1.43, 0.45, 'black'],
    m249: [0.72, 1.34, 0.44, 'olive'],
  };

const wood = new THREE.MeshStandardMaterial({ color: 0x84472b, roughness: 0.72 });
const olive = new THREE.MeshStandardMaterial({ color: 0x535738, roughness: 0.8 });
const SIGHT_HEIGHT = 0.151;
const IRON_SIGHT_HEIGHT = 0.103;
const DUAL_PISTOL_OFFSET = -0.27;

export interface DualPistol {
  group: THREE.Group;
  muzzle: THREE.Object3D;
  flash: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  recoil: number;
}

const dualPistolModels = new WeakMap<THREE.Object3D, Record<FiringHand, DualPistol>>();

export function getDualPistols(model: THREE.Object3D): Record<FiringHand, DualPistol> | undefined {
  return dualPistolModels.get(model);
}

function isExistingModel(key: FirearmKey): key is keyof typeof existingModels {
  return Object.hasOwn(existingModels, key);
}

export function buildFirearmModel(key: FirearmKey, viewmodel: boolean): THREE.Group {
  if (isExistingModel(key)) return existingModels[key](viewmodel);
  const [receiverLength, muzzleZ, stock, finish] = shapes[key];
  const { category } = FIREARM_CATALOG[key];
  const pistol = category === 'Pistols';
  const shotgun = category === 'Shotguns';
  const sight = category === 'Sniper rifles' || key === 'sg552';
  const ironSightHeight = key === 'famas' ? 0.18 : key === 'p90' ? 0.15 : IRON_SIGHT_HEIGHT;
  const bullpup = key === 'famas';
  const width = pistol ? 0.076 : key === 'm249' || key === 'p90' ? 0.14 : 0.102;
  const material = getWeaponMaterials();
  const furniture = finish === 'wood' ? wood : finish === 'olive' ? olive : material.polymer;
  const receiverMaterial = finish === 'silver' ? material.steel : material.blackSteel;
  const model = new THREE.Group();
  const receiver = new THREE.Group();
  receiver.name = 'firearmReceiver';
  receiver.add(
    at(
      rbox(width, pistol ? 0.075 : 0.12, receiverLength, receiverMaterial, 0.017),
      0,
      0.034,
      -receiverLength * 0.37,
    ),
  );
  receiver.add(
    at(
      rbox(width * 0.91, 0.031, receiverLength * 0.68, furniture, 0.011),
      0,
      pistol ? -0.015 : -0.035,
      -receiverLength * 0.34,
    ),
  );
  model.add(receiver);

  if (pistol) {
    // The fixed frame connects the grip and lower rail to the moving slide.
    const frame = at(rbox(width * 0.9, 0.065, 0.16, furniture, 0.012), 0, -0.023, -0.045);
    frame.name = 'pistolFrame';
    model.add(frame);
  }

  const grip = at(rbox(0.067, 0.145, 0.102, furniture, 0.021), 0, -0.112, 0.025);
  grip.rotation.x = -0.24;
  model.add(grip, triggerGuard(material.dark, 0.044, 0.009, -0.055, -0.094));
  if (stock > 0) {
    const stockGroup = new THREE.Group();
    stockGroup.name = 'attachment-base-stock';
    stockGroup.add(
      at(
        rbox(width * 0.8, bullpup ? 0.137 : 0.086, stock, furniture, 0.024),
        0,
        0.015,
        stock * 0.48,
      ),
    );
    stockGroup.add(at(rbox(width * 0.93, 0.128, 0.038, material.rubber, 0.012), 0, -0.014, stock));
    model.add(stockGroup);
  }
  if (!pistol) {
    const foreZ = -(receiverLength * 0.68 + muzzleZ * 0.57) * 0.5;
    model.add(
      at(
        rbox(width * 0.87, shotgun ? 0.069 : 0.083, muzzleZ * 0.29, furniture, 0.019),
        0,
        shotgun ? -0.037 : 0.01,
        foreZ,
      ),
    );
    if (shotgun) model.add(barrel(0.021, muzzleZ * 0.72, -0.046, -muzzleZ * 0.45));
  }
  const barrelRadius = key === 'tmp' ? 0.035 : shotgun ? 0.021 : 0.016;
  const baseBarrel = barrel(barrelRadius, muzzleZ * 0.8, 0.028, -muzzleZ * 0.59);
  baseBarrel.name = 'attachment-base-barrel';
  model.add(baseBarrel);
  const baseMuzzle = barrel(barrelRadius * 1.42, 0.075, 0.028, -muzzleZ + 0.025);
  baseMuzzle.name = 'attachment-base-muzzle';
  model.add(baseMuzzle);
  if (!sight) {
    // Both sight tips share one height. The rear gap leaves the front post visible in ADS.
    model.add(
      at(
        rbox(0.018, 0.042, 0.029, material.dark, 0.004),
        0,
        ironSightHeight - 0.021,
        -muzzleZ * 0.87,
      ),
    );
    for (const x of [-0.023, 0.023]) {
      model.add(
        at(rbox(0.016, 0.032, 0.037, material.dark, 0.004), x, ironSightHeight - 0.016, -0.035),
      );
    }
  }
  if (key === 'famas') {
    model.add(at(rbox(0.033, 0.026, 0.38, material.polymer, 0.008), 0, 0.149, -0.21));
    for (const z of [-0.06, -0.36])
      model.add(at(rbox(0.035, 0.072, 0.048, furniture, 0.01), 0, 0.111, z));
  }
  if (sight) {
    if (category === 'Sniper rifles') {
      model.add(at(rbox(0.04, 0.012, 0.5, material.blackSteel, 0.004), 0, 0.09, -0.3));
      const scope = buildSniperScope(model, material, SIGHT_HEIGHT, -0.3);
      if (viewmodel) {
        model.userData.scope = true;
        model.userData.scopeEyepiece = scope.eyepiece;
        model.userData.scopeFlare = scope.flare;
      }
    } else {
      // Same round open-tube optic as the M4A1.
      const rearZ = -0.05;
      const optic = buildRoundSight({
        y: SIGHT_HEIGHT,
        rearZ,
        blackSteel: material.blackSteel,
        reticle: viewmodel,
      });
      optic.name = 'attachment-base-scope';
      model.add(optic);
      const eyepiece = new THREE.Object3D();
      eyepiece.position.set(0, SIGHT_HEIGHT, rearZ);
      model.add(eyepiece);
      if (viewmodel) model.userData.scopeEyepiece = eyepiece;
    }
  }

  const magOptions = {
    w: pistol ? 0.055 : width * 0.57,
    h: pistol ? 0.118 : 0.177,
    d: 0.089,
    r: 0.018,
    mat: material.mag,
    baseMat: material.polymer,
  };
  if (key === 'm249') Object.assign(magOptions, { w: 0.19, h: 0.14, d: 0.21 });
  if (key === 'p90') Object.assign(magOptions, { w: 0.09, h: 0.032, d: 0.48 });
  const magazine = buildMag(magOptions);
  magazine.name = 'attachment-base-magazine';
  magazine.position.set(
    key === 'm249' ? 0.035 : 0,
    key === 'p90' ? 0.111 : -0.143,
    pistol ? 0.025 : bullpup ? 0.22 : -0.2,
  );
  magazine.rotation.x = key === 'galil' ? -0.2 : 0;
  if (!shotgun) model.add(magazine);

  let pair: { right: THREE.Group; left: THREE.Group } | undefined;
  if (key === 'elites') {
    const right = new THREE.Group();
    right.add(...model.children.slice());
    const left = right.clone();
    const sharedMagazine = left.children[right.children.indexOf(magazine)];
    sharedMagazine?.removeFromParent();
    const leftMagazine = buildMag(magOptions);
    leftMagazine.name = 'attachment-base-magazine';
    leftMagazine.position.copy(magazine.position);
    left.add(leftMagazine);
    left.position.set(DUAL_PISTOL_OFFSET, -0.018, 0);
    model.add(right, left);
    pair = { right, left };
  }
  const muzzle = placeMuzzle(pair?.right ?? model, 'rightMuzzle');
  const leftMuzzle = pair && placeMuzzle(pair.left, 'leftMuzzle');
  if (!viewmodel) return model;

  const spare = buildMag(magOptions);
  spare.position.copy(magazine.position);
  spare.visible = false;
  if (!shotgun) (pair?.right ?? model).add(spare);
  const { leftHand, rightHand } = addHands(model, {
    skinMat: material.skin,
    sleeveMat: material.sleeve,
    rightPos: new THREE.Vector3(0, -0.119, 0.023),
    rightRot: -0.29,
    leftPos: new THREE.Vector3(
      pair ? DUAL_PISTOL_OFFSET : -0.075,
      pair ? -0.137 : pistol ? -0.077 : -0.018,
      pair ? 0.023 : pistol ? -0.054 : -muzzleZ * 0.43,
    ),
    leftRot: pair ? -0.29 : 0,
  });
  const flash = buildFlash(muzzle);
  if (pair && leftMuzzle) {
    pair.right.add(rightHand);
    dualPistolModels.set(model, {
      right: { group: pair.right, muzzle, flash, recoil: 0 },
      left: { group: pair.left, muzzle: leftMuzzle, flash: buildFlash(leftMuzzle), recoil: 0 },
    });
  }
  model.userData = {
    ...model.userData,
    muzzle,
    flash,
    mag: shotgun ? undefined : magazine,
    newMag: shotgun ? undefined : spare,
    magBasePos: magazine.position.clone(),
    leftHand,
    leftHandBasePos: leftHand.position.clone(),
    rightHand,
    rightHandBasePos: rightHand.position.clone(),
    slide: pistol ? receiver : undefined,
    slideBasePos: receiver.position.clone(),
    slideTravel: 0.055,
    boltPoint: new THREE.Vector3(0.048, 0.035, -0.085),
    adsOffset: new THREE.Vector3(
      0,
      -(sight ? SIGHT_HEIGHT : ironSightHeight) - WEAPONS[key].presentation.restPosition.y,
      -0.06,
    ),
  };
  return model;

  function placeMuzzle(parent: THREE.Object3D, name: string): THREE.Object3D {
    const muzzle = new THREE.Object3D();
    muzzle.name = name;
    muzzle.position.set(0, 0.028, -muzzleZ);
    parent.add(muzzle);
    return muzzle;
  }

  function buildFlash(muzzle: THREE.Object3D): DualPistol['flash'] {
    const flash = ball(
      shotgun ? 0.17 : 0.11,
      new THREE.MeshBasicMaterial({ color: 0xffaa00, transparent: true, opacity: 0 }),
    );
    flash.visible = false;
    muzzle.add(flash);
    return flash;
  }

  function barrel(radius: number, length: number, y: number, z: number, open = false): THREE.Mesh {
    const mesh = open
      ? new THREE.Mesh(
          new THREE.CylinderGeometry(radius, radius, length, 18, 1, true),
          material.blackSteel,
        )
      : cyl(radius, length, material.blackSteel, 14);
    mesh.position.set(0, y, z);
    mesh.rotation.x = Math.PI / 2;
    return mesh;
  }
}

const worldModels = new Map<FirearmKey, THREE.Group>();

export function getWorldFirearmModel(key: FirearmKey): THREE.Group {
  let template = worldModels.get(key);
  if (!template) {
    template = buildFirearmModel(key, false);
    worldModels.set(key, template);
  }
  return template.clone();
}

export function displayHeldFirearm(
  mount: THREE.Object3D,
  key: FirearmKey,
  customization?: WeaponCustomization,
): void {
  const previous = mount.getObjectByName('heldFirearm');
  const buildKey = JSON.stringify(customization);
  if (previous?.userData.weapon === key && previous.userData.buildKey === buildKey) return;
  previous?.removeFromParent();
  for (const child of mount.children) {
    if (child instanceof THREE.Mesh) child.visible = false;
  }
  const model = getWorldFirearmModel(key);
  decorateWeapon(model, customization, key);
  model.name = 'heldFirearm';
  model.userData.weapon = key;
  model.userData.buildKey = buildKey;
  model.rotation.y = Math.PI;
  model.position.z = -0.1;
  const muzzle = mount.getObjectByName('muzzle');
  if (muzzle) {
    model.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(model);
    muzzle.position.set(0, 0, bounds.max.z);
  }
  mount.add(model);
}

const muzzleWorldPosition = new THREE.Vector3();

export function selectWorldPistolMuzzle(mount: THREE.Object3D, hand: FiringHand): void {
  const source = mount.getObjectByName(hand === 'right' ? 'rightMuzzle' : 'leftMuzzle');
  const muzzle = mount.getObjectByName('muzzle');
  if (source && muzzle)
    muzzle.position.copy(mount.worldToLocal(source.getWorldPosition(muzzleWorldPosition)));
}
