import * as THREE from 'three';
import type { WeaponCustomization } from '../../weapons/customization.ts';
import type { FirearmKey } from '../../weapons/catalog.ts';
import { getWeaponMaterials } from './weapon-materials.ts';
import { SKINS, isSkinKey } from '../../skins/definitions.ts';
import { at, rbox } from '../shared/shapes.ts';
import { buildRoundSight } from './parts.ts';

/** Mounts are in each model's own coordinate system, not a shared approximate origin. */
interface Mounts {
  optic: [number, number];
  grip?: [number, number];
  stock?: [number, number, number];
  muzzle?: [number, number];
}
const MOUNTS: Record<FirearmKey, Mounts> = {
  ar: { optic: [0.125, -0.3], grip: [-0.04, -0.61] },
  ak47: { optic: [0.11, -0.19], grip: [-0.055, -0.57], muzzle: [0.035, -1.09] },
  aug: { optic: [0.11, -0.12], grip: [-0.07, -0.45] },
  mp5: { optic: [0.058, -0.31], grip: [-0.065, -0.58], stock: [-0.09, -0.01, 0.3] },
  pistol: { optic: [0.095, -0.28] },
  sniper: { optic: [0.1, -0.32], grip: [-0.058, -0.69] },
  glock: { optic: [0.073, -0.13] },
  usp: { optic: [0.073, -0.14] },
  p228: { optic: [0.073, -0.12] },
  elites: { optic: [0.073, -0.14] },
  fiveseven: { optic: [0.073, -0.15] },
  m3: { optic: [0.096, -0.2], grip: [-0.075, -0.56] },
  xm1014: { optic: [0.096, -0.21], grip: [-0.075, -0.55] },
  mac10: { optic: [0.096, -0.17], grip: [-0.038, -0.31] },
  tmp: { optic: [0.096, -0.14], grip: [-0.038, -0.31], stock: [-0.01, 0.015, 0.2] },
  ump45: { optic: [0.096, -0.2], grip: [-0.04, -0.4] },
  p90: { optic: [0.13, -0.22], grip: [-0.04, -0.42] },
  galil: { optic: [0.096, -0.24], grip: [-0.04, -0.54] },
  famas: { optic: [0.165, -0.21], grip: [-0.04, -0.51] },
  sg552: { optic: [0.096, -0.2], grip: [-0.04, -0.49] },
  scout: { optic: [0.096, -0.3], grip: [-0.04, -0.63] },
  sg550: { optic: [0.096, -0.3], grip: [-0.04, -0.63] },
  g3sg1: { optic: [0.096, -0.3], grip: [-0.04, -0.65] },
  m249: { optic: [0.096, -0.25], grip: [-0.04, -0.62] },
};

function named(model: THREE.Object3D, name: string): THREE.Object3D[] {
  const found: THREE.Object3D[] = [];
  model.traverse((part) => {
    if (part.name === name) found.push(part);
  });
  return found;
}

/** Modify fitted, named components; no generic geometry is placed at a global position. */
export function decorateWeapon(
  model: THREE.Group,
  build?: WeaponCustomization,
  key?: FirearmKey,
  viewmodel = false,
): void {
  if (!build) return;
  const materials = getWeaponMaterials();
  const colors = { desert: 0xb69b67, woodland: 0x58683f, urban: 0x737e83 } as const;
  if (build.camo !== 'default') {
    const color = isSkinKey(build.camo) ? SKINS[build.camo].color : colors[build.camo];
    model.traverse((part) => {
      if (!(part instanceof THREE.Mesh)) return;
      const tint = (material: THREE.Material): THREE.Material => {
        if (
          material === materials.skin ||
          material === materials.sleeve ||
          !(material instanceof THREE.MeshStandardMaterial)
        )
          return material;
        const copy = material.clone();
        if (isSkinKey(build.camo)) copy.color.setHex(color);
        else copy.color.lerp(new THREE.Color(color), 0.65);
        return copy;
      };
      part.material = Array.isArray(part.material) ? part.material.map(tint) : tint(part.material);
    });
  }
  if (!key) return;
  const mount = MOUNTS[key];
  if (build.magazine !== 'default') {
    for (const magazine of [
      ...named(model, 'attachment-base-magazine'),
      ...named(model, 'akMagazine').filter((part) => part.visible),
    ]) {
      // Stretch around the top of the original magazine, preserving its fit and reload animation.
      const measure = magazine.clone();
      measure.position.set(0, 0, 0);
      measure.rotation.set(0, 0, 0);
      measure.scale.set(1, 1, 1);
      const bounds = new THREE.Box3().setFromObject(measure);
      const height = bounds.max.y - bounds.min.y;
      if (key === 'p90') magazine.scale.z *= build.magazine === 'extended' ? 1.18 : 0.88;
      else {
        const factor = build.magazine === 'extended' ? 1.4 : 0.8;
        magazine.scale.y *= factor;
        magazine.position.y -= (height * (factor - 1)) / 2;
      }
    }
  }
  if (build.barrel !== 'default') {
    const barrels = named(model, 'attachment-base-barrel');
    const factor = build.barrel === 'long' ? 1.35 : 0.75;
    for (const barrel of barrels) {
      const length =
        barrel instanceof THREE.Mesh && barrel.geometry instanceof THREE.CylinderGeometry
          ? barrel.geometry.parameters.height
          : 0;
      barrel.scale.y *= factor;
      barrel.position.z -= (length * (factor - 1)) / 2;
      for (const muzzle of named(model, 'attachment-base-muzzle'))
        muzzle.position.z -= length * (factor - 1);
    }
    if (!barrels.length && mount.muzzle) {
      const tube = new THREE.Mesh(
        new THREE.CylinderGeometry(0.016, 0.016, 0.12, 16),
        materials.blackSteel,
      );
      tube.rotation.x = Math.PI / 2;
      tube.position.set(0, mount.muzzle[0], mount.muzzle[1] - 0.06);
      tube.name = 'custom-barrel';
      model.add(tube);
    }
  }
  if (build.scope !== 'default') {
    for (const scope of named(model, 'attachment-base-scope')) scope.visible = false;
    const [railY, z] = mount.optic;
    const optic = buildRoundSight({
      y: railY + 0.045,
      rearZ: z + 0.025,
      blackSteel: materials.blackSteel,
      reticle: viewmodel,
    });
    optic.name = 'custom-scope';
    if (build.scope === 'magnified') {
      const tube = new THREE.Mesh(
        new THREE.CylinderGeometry(0.029, 0.029, 0.16, 24, 1, true),
        materials.blackSteel,
      );
      tube.name = 'optic-magnifier-tube';
      tube.rotation.x = Math.PI / 2;
      tube.position.set(0, railY + 0.045, z - 0.075);
      optic.add(tube);
    }
    model.add(optic);
    if (viewmodel) {
      model.userData.customOpticY = railY + 0.045;
      // The old eyepiece belongs to the hidden optic; keep this sight at the normal ADS distance.
      model.userData.scopeEyepiece = undefined;
      model.userData.scopeFlare = undefined;
    }
  }
  if (build.stock !== 'default') {
    const stocks = named(model, 'attachment-base-stock');
    for (const stock of stocks) {
      if (build.stock === 'none') {
        stock.visible = false;
        continue;
      }
      // Move only the butt end: scaling around z=0 pulled AK and generated stocks
      // away from their receivers, revealing a gap at the stock wrist.
      const measure = stock.clone();
      const bounds = new THREE.Box3().setFromObject(measure);
      const anchor = bounds.min.z;
      const factor = build.stock === 'heavy' ? 1.12 : 0.84;
      stock.scale.z *= factor;
      stock.position.z += anchor * (1 - factor);
    }
    if (build.stock !== 'none' && !stocks.length && mount.stock) {
      const [z, y, length] = mount.stock;
      const stock = new THREE.Group();
      stock.name = 'custom-stock';
      stock.add(at(rbox(0.035, 0.035, length, materials.blackSteel, 0.01), 0, y, z + length / 2));
      stock.add(
        at(
          rbox(0.065, 0.11, length * 0.45, materials.polymer, 0.018),
          0,
          y - 0.015,
          z + length * 0.77,
        ),
      );
      model.add(stock);
    }
  }
  if (build.grip !== 'default' && mount.grip) {
    for (const grip of named(model, 'attachment-base-grip')) grip.visible = false;
    const [y, z] = mount.grip;
    const grip = new THREE.Group();
    grip.name = 'custom-grip';
    grip.position.set(0, y, z);
    const body = rbox(0.045, build.grip === 'vertical' ? 0.12 : 0.075, 0.06, materials.grip, 0.015);
    body.position.y = build.grip === 'vertical' ? -0.06 : -0.035;
    body.rotation.x = build.grip === 'angled' ? -0.45 : 0;
    grip.add(body);
    model.add(grip);
  }
}
