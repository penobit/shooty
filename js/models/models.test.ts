import * as THREE from 'three';
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('../core/scene.ts', () => ({
  camera: new THREE.PerspectiveCamera(),
  scene: new THREE.Scene(),
}));
vi.mock('../audio/audio.ts', () => ({
  playTone: vi.fn(),
  playNoise: vi.fn(),
  playGunshot: vi.fn(),
}));

beforeAll(() => {
  vi.stubGlobal('document', {
    createElement: () => ({
      width: 0,
      height: 0,
      getContext: () => ({
        createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
        putImageData: () => {},
        clearRect: () => {},
        beginPath: () => {},
        arc: () => {},
        moveTo: () => {},
        lineTo: () => {},
        fill: () => {},
        stroke: () => {},
        createRadialGradient: () => ({ addColorStop: () => {} }),
      }),
    }),
  });
});

describe('model construction and lifecycle', () => {
  it('keeps stock joints connected for every stock variant', async () => {
    const { buildFirearmModel } = await import('./weapons/firearms.ts');
    const { decorateWeapon } = await import('./weapons/customization.ts');
    const { DEFAULT_CUSTOMIZATION } = await import('../weapons/customization.ts');
    const { FIREARM_KEYS } = await import('../weapons/catalog.ts');
    for (const key of FIREARM_KEYS) {
      for (const variant of ['default', 'heavy', 'light'] as const) {
        const model = buildFirearmModel(key, false);
        const receiver = model.getObjectByName('firearmReceiver');
        const baseline = model.getObjectByName('attachment-base-stock');
        const initial = baseline && new THREE.Box3().setFromObject(baseline).min.z;
        decorateWeapon(model, { ...DEFAULT_CUSTOMIZATION, stock: variant }, key);
        const stock = model.getObjectByName('attachment-base-stock');
        if (stock && initial !== undefined) {
          const bounds = new THREE.Box3().setFromObject(stock);
          expect(bounds.min.z, `${key} ${variant}: stock wrist`).toBeCloseTo(initial, 5);
          if (receiver)
            expect(bounds.min.z, `${key}: receiver joint`).toBeLessThan(
              new THREE.Box3().setFromObject(receiver).max.z,
            );
        }
        if (key === 'ar') {
          const buffer = model.getObjectByName('arStockBuffer')!;
          const body = model.getObjectByName('arLowerReceiver')!;
          const bufferBounds = new THREE.Box3().setFromObject(buffer);
          expect(bufferBounds.min.z).toBeLessThan(new THREE.Box3().setFromObject(body).max.z);
          expect(bufferBounds.max.z).toBeGreaterThan(new THREE.Box3().setFromObject(stock!).min.z);
        }
        if (key === 'mp5' && variant !== 'default') {
          const cap = new THREE.Box3().setFromObject(model.getObjectByName('mp5RearCap')!);
          const fitted = new THREE.Box3().setFromObject(model.getObjectByName('custom-stock')!);
          expect(cap.intersectsBox(fitted), `mp5 ${variant}: rear cap`).toBe(true);
        }
        if (key === 'tmp' && variant !== 'default') {
          const body = new THREE.Box3().setFromObject(receiver!);
          const fitted = new THREE.Box3().setFromObject(model.getObjectByName('custom-stock')!);
          expect(body.intersectsBox(fitted), `tmp ${variant}: receiver`).toBe(true);
        }
      }
    }
  });
  it('adds a reticle and aligns customized optics in the first-person model only', async () => {
    const { buildFirearmModel } = await import('./weapons/firearms.ts');
    const { decorateWeapon } = await import('./weapons/customization.ts');
    const { DEFAULT_CUSTOMIZATION } = await import('../weapons/customization.ts');
    for (const scope of ['reflex', 'magnified'] as const) {
      const build = { ...DEFAULT_CUSTOMIZATION, scope };
      const model = buildFirearmModel('mp5', true);
      decorateWeapon(model, build, 'mp5', true);
      const optic = model.getObjectByName('custom-scope');
      const reticle = optic?.getObjectByName('optic-reticle');
      expect(reticle, scope).toBeDefined();
      if (scope === 'magnified') {
        const tube = optic?.getObjectByName(
          'optic-magnifier-tube',
        ) as THREE.Mesh<THREE.CylinderGeometry>;
        expect(tube.geometry.parameters.openEnded).toBe(true);
      }
      expect(model.userData.customOpticY).toBeCloseTo(reticle!.position.y);
      const world = buildFirearmModel('mp5', false);
      decorateWeapon(world, build, 'mp5');
      expect(world.getObjectByName('optic-reticle')).toBeUndefined();
    }
  });
  it('fits customized parts to each weapon instead of adding offset placeholder boxes', async () => {
    const { buildFirearmModel } = await import('./weapons/firearms.ts');
    const { decorateWeapon } = await import('./weapons/customization.ts');
    const { DEFAULT_CUSTOMIZATION } = await import('../weapons/customization.ts');
    const { FIREARM_KEYS } = await import('../weapons/catalog.ts');
    const build = {
      ...DEFAULT_CUSTOMIZATION,
      magazine: 'extended',
      scope: 'reflex',
      barrel: 'long',
      grip: 'vertical',
      stock: 'heavy',
    } as const;
    for (const key of FIREARM_KEYS) {
      const weapon = buildFirearmModel(key, false);
      const magazine = weapon.getObjectByName('attachment-base-magazine');
      const oldPosition = magazine?.position.clone();
      decorateWeapon(weapon, build, key);
      expect(weapon.getObjectByName('custom-scope'), key).toBeDefined();
      expect(weapon.getObjectByName('custom-magazine'), key).toBeUndefined();
      if (magazine && oldPosition && key !== 'p90') {
        expect(magazine.scale.y, key).toBeGreaterThan(1);
        expect(magazine.position.y, key).toBeLessThan(oldPosition.y);
      }
    }
  });
  it('builds Pouria Vali with his distinctive robe and white facial hair', async () => {
    const { buildEnemyModel, disposeEnemyModel } = await import('./characters/enemy.ts');
    const { isSkinKey } = await import('../skins/definitions.ts');
    expect(isSkinKey('pouria-vali')).toBe(true);
    expect(readFileSync('assets/menu/characters/pouria-vali.svg', 'utf8')).toContain('<svg');
    const model = buildEnemyModel('pouria-vali');
    for (const name of [
      'pouriaHair',
      'pouriaHairline',
      'pouriaBeard',
      'pouriaMoustache',
      'pouriaEyebrow',
      'pouriaRobe',
      'pouriaUndershirt',
      'pouriaLapel',
    ]) {
      expect(model.getObjectByName(name), name).toBeDefined();
    }
    expect(model.userData.head).toBeInstanceOf(THREE.Group);
    const robe = model.getObjectByName('pouriaRobe') as THREE.Mesh<THREE.CylinderGeometry>;
    const belt = model.getObjectByName('utilityBelt') as THREE.Mesh;
    expect(robe.geometry.parameters.radiusTop).toBeGreaterThanOrEqual(0.3);
    expect(robe.geometry.parameters.radiusBottom).toBeGreaterThan(
      robe.geometry.parameters.radiusTop,
    );
    expect(belt.scale.x).toBeGreaterThanOrEqual(1.8);
    expect(robe.position.y + robe.geometry.parameters.height / 2).toBeGreaterThan(belt.position.y);
    const shirt = model.getObjectByName('pouriaUndershirt') as THREE.Mesh;
    expect(shirt.geometry).toBeInstanceOf(THREE.ShapeGeometry);
    expect(shirt.position.z).toBeCloseTo(0.205);
    expect(robe.scale.z).toBeGreaterThanOrEqual(0.68);
    expect(belt.scale.z).toBeGreaterThanOrEqual(1.15);
    for (const [leg, knee, foot] of [
      [model.userData.legL, model.userData.kneeL, model.userData.footL],
      [model.userData.legR, model.userData.kneeR, model.userData.footR],
    ] as THREE.Group[][]) {
      expect(
        [...leg!.children, ...knee!.children]
          .filter((part) => part instanceof THREE.Mesh)
          .every((part) => !part.visible),
      ).toBe(true);
      expect(foot!.children.every((part) => part.visible)).toBe(true);
    }
    disposeEnemyModel(model);
  });
  it('creates a centered ballistic plate and two articulated hands', async () => {
    const { plateShape, makePlateGeometry } = await import('./armor-plate.ts');
    const { buildWeaponPalm, addHands } = await import('./hands.ts');
    const mat = new THREE.MeshBasicMaterial();
    expect(plateShape(1, 2).getPoints().length).toBeGreaterThan(5);
    const plate = makePlateGeometry(0.5, 0.7, 0.03);
    plate.computeBoundingBox();
    expect(plate.boundingBox!.min.z).toBeLessThan(0);
    expect(plate.boundingBox!.max.z).toBeGreaterThan(0);
    expect(buildWeaponPalm(mat).material).toBe(mat);
    const model = new THREE.Group();
    const hands = addHands(model, {
      skinMat: mat,
      sleeveMat: mat,
      rightPos: new THREE.Vector3(1, 2, 3),
      rightRot: 0.2,
      leftPos: new THREE.Vector3(-1, 2, 3),
      leftRot: -0.2,
    });
    expect(model.children).toEqual([hands.rightHand, hands.leftHand]);
    expect(hands.rightHand.position.toArray()).toEqual([1, 2, 3]);
    expect(
      hands.leftHand.children.filter((child) => child.name === 'batmanGauntletFin'),
    ).toHaveLength(3);
    expect(
      hands.leftHand.children.filter((child) => child.name !== 'batmanGauntletFin'),
    ).toHaveLength(2);
  });

  it('builds weapon parts with independent magazine materials', async () => {
    const { box, flashHider, buildMag, triggerGuard } = await import('./weapons/parts.ts');
    const mat = new THREE.MeshStandardMaterial();
    expect(box(1, 2, 3, mat).geometry).toBeInstanceOf(THREE.BoxGeometry);
    expect(flashHider(0.1, 0.2, mat, mat, 5).children).toHaveLength(6);
    const mag = buildMag({ w: 0.1, h: 0.2, d: 0.3, r: 0.01, mat, baseMat: mat });
    expect(mag.children).toHaveLength(2);
    expect((mag.children[0] as THREE.Mesh).material).not.toBe(mat);
    expect(triggerGuard(mat, 0.1, 0.01, -0.1, 0.2).position.z).toBe(0.2);
  });

  it('caches weapon textures and shares enemy textures across independent materials', async () => {
    const { getWeaponMaterials } = await import('./weapons/weapon-materials.ts');
    const { createEnemyMaterials } = await import('./shared/materials.ts');
    const weapons = getWeaponMaterials();
    expect(getWeaponMaterials()).toBe(weapons);
    expect(weapons.steel.bumpMap).toBeInstanceOf(THREE.CanvasTexture);
    const first = createEnemyMaterials();
    const second = createEnemyMaterials();
    expect(first.uniform).not.toBe(second.uniform);
    expect(first.uniform.map).toBe(second.uniform.map);
  });

  it('builds all firearm silhouettes in view and world forms', async () => {
    const { FIREARM_CATALOG } = await import('../weapons/catalog.ts');
    const {
      buildFirearmModel,
      getWorldFirearmModel,
      getDualPistols,
      displayHeldFirearm,
      selectWorldPistolMuzzle,
    } = await import('./weapons/firearms.ts');
    for (const key of Object.keys(FIREARM_CATALOG) as Array<keyof typeof FIREARM_CATALOG>) {
      const view = buildFirearmModel(key, true);
      const world = buildFirearmModel(key, false);
      expect(view.children.length, key).toBeGreaterThan(0);
      expect(world.children.length, key).toBeGreaterThan(0);
      const clone = getWorldFirearmModel(key);
      expect(clone).not.toBe(getWorldFirearmModel(key));
    }
    const dual = buildFirearmModel('elites', true);
    expect(getDualPistols(dual)).toBeDefined();
    expect(getDualPistols(new THREE.Group())).toBeUndefined();
    const mount = new THREE.Group();
    const muzzle = new THREE.Object3D();
    muzzle.name = 'muzzle';
    mount.add(muzzle);
    const legacy = new THREE.Mesh();
    mount.add(legacy);
    displayHeldFirearm(mount, 'glock');
    expect(legacy.visible).toBe(false);
    expect(mount.getObjectByName('heldFirearm')?.userData.weapon).toBe('glock');
    displayHeldFirearm(mount, 'glock');
    displayHeldFirearm(mount, 'ak47');
    expect(mount.getObjectByName('heldFirearm')?.userData.weapon).toBe('ak47');
    displayHeldFirearm(new THREE.Group(), 'usp');
    const locatorMount = new THREE.Group();
    const target = new THREE.Object3D();
    target.name = 'muzzle';
    locatorMount.add(target);
    const right = new THREE.Object3D();
    right.name = 'rightMuzzle';
    right.position.set(1, 2, 3);
    locatorMount.add(right);
    locatorMount.updateMatrixWorld(true);
    selectWorldPistolMuzzle(locatorMount, 'right');
    expect(target.position.toArray()).toEqual([1, 2, 3]);
    selectWorldPistolMuzzle(locatorMount, 'left');
  });

  it('constructs each named weapon and poses the knife hands', async () => {
    const builders = await Promise.all([
      import('./weapons/assault/m4a1.ts'),
      import('./weapons/pistols/deset-eagle.ts'),
      import('./weapons/smg/mp5.ts'),
      import('./weapons/snipe/awp.ts'),
      import('./weapons/knife.ts'),
    ]);
    for (const vm of [true, false]) {
      expect(builders[0].buildAR(vm).children.length).toBeGreaterThan(0);
      expect(builders[1].buildPistol(vm).children.length).toBeGreaterThan(0);
      expect(builders[2].buildMP5(vm).children.length).toBeGreaterThan(0);
      expect(builders[3].buildSniper(vm).children.length).toBeGreaterThan(0);
      expect(builders[4].buildKnife(vm).children.length).toBeGreaterThan(0);
    }
    const knife = builders[4].buildKnifeViewmodel();
    knife.poseHands(new THREE.Group(), 0, 0);
    knife.poseHands(new THREE.Group(), 0.5, 1);
    expect(knife.model.children.length).toBeGreaterThan(3);
  });

  it('builds, flashes, and disposes an enemy rig', async () => {
    const { buildEnemyModel, getEnemyRenderResources, setEnemyHitFlash, disposeEnemyModel } =
      await import('./characters/enemy.ts');
    const enemy = buildEnemyModel();
    const resources = getEnemyRenderResources(enemy);
    expect(resources.geometries.size).toBeGreaterThan(0);
    expect(enemy.userData.head).toBeInstanceOf(THREE.Group);
    const visualOnly: THREE.Mesh[] = [];
    enemy.traverse((object) => {
      if (object instanceof THREE.Mesh && object.raycast !== THREE.Mesh.prototype.raycast)
        visualOnly.push(object);
    });
    expect(visualOnly.length).toBeGreaterThan(0);
    const intersections: THREE.Intersection[] = [];
    visualOnly[0]!.raycast(new THREE.Raycaster(), intersections);
    expect(intersections).toHaveLength(0);
    setEnemyHitFlash(enemy, 0.8);
    expect(resources.hitMaterials[0]!.emissive.r).toBeCloseTo(0.4);
    const dispose = vi.spyOn(resources.materials[0]!, 'dispose');
    disposeEnemyModel(enemy);
    expect(dispose).toHaveBeenCalled();
    disposeEnemyModel(enemy);
  });

  it('builds every character with the same animated rig and cosmetic team markers', async () => {
    const { buildEnemyModel, disposeEnemyModel } = await import('./characters/enemy.ts');
    const { SKIN_KEYS } = await import('../skins/definitions.ts');
    for (const skin of SKIN_KEYS) {
      const model = buildEnemyModel(skin);
      for (const key of ['hips', 'upper', 'head', 'handL', 'handR', 'gun', 'muzzle']) {
        expect(model.userData[key]).toBeInstanceOf(THREE.Object3D);
      }
      if (skin !== 'soldier') expect(model.userData.teamMarkers).toHaveLength(1);
      disposeEnemyModel(model);
    }
  });

  it('keeps the neck-snap hands on the animated victim through the grab', async () => {
    const { buildEnemyModel, disposeEnemyModel } = await import('./characters/enemy.ts');
    const { applyExecutionPose, applyNeckSnapGrip } =
      await import('../systems/execution-presentation.ts');
    const victim = buildEnemyModel();
    victim.position.set(6, 1, -3);
    const yaw = 0.75;
    victim.rotation.y = yaw + Math.PI;
    for (const skin of ['soldier', 'pouria-vali'] as const) {
      const attacker = buildEnemyModel(skin);
      attacker.position
        .copy(victim.position)
        .add(new THREE.Vector3(Math.sin(yaw) * 0.43, 0, Math.cos(yaw) * 0.43));
      attacker.rotation.y = victim.rotation.y;
      for (const progress of [0.36, 0.54, 0.63]) {
        applyExecutionPose(
          victim.userData as import('../systems/enemy-ai.ts').EnemyUserData,
          'neck-snap',
          'victim',
          progress,
        );
        const rig = attacker.userData as import('../systems/enemy-ai.ts').EnemyUserData;
        applyExecutionPose(rig, 'neck-snap', 'attacker', progress);
        applyNeckSnapGrip(rig, progress, victim.position, yaw);
        const head = victim.userData.head as THREE.Group;
        for (const [side, hand] of [
          [1, rig.handL],
          [-1, rig.handR],
        ] as const) {
          const contact = head.localToWorld(new THREE.Vector3(side * 0.11, 0.14, -0.015));
          expect(hand.getWorldPosition(new THREE.Vector3()).distanceTo(contact)).toBeLessThan(
            0.025,
          );
        }
      }
      disposeEnemyModel(attacker);
    }
    disposeEnemyModel(victim);
  });

  it('holds the victim and draws the blade across the front of the rig', async () => {
    const { buildEnemyModel, disposeEnemyModel } = await import('./characters/enemy.ts');
    const { applyExecutionPose, applySlitThroatGrip } =
      await import('../systems/execution-presentation.ts');
    const victim = buildEnemyModel();
    const attacker = buildEnemyModel('pouria-vali');
    attacker.position.z = 0.35;
    victim.rotation.y = attacker.rotation.y = Math.PI;
    const leftContact = new THREE.Vector3(0.1, 0.16, -0.02);
    for (const [progress, bladeX] of [
      [0.48, 0.075],
      [0.64, -0.075],
    ] as const) {
      applyExecutionPose(
        victim.userData as import('../systems/enemy-ai.ts').EnemyUserData,
        'knife',
        'victim',
        progress,
      );
      const rig = attacker.userData as import('../systems/enemy-ai.ts').EnemyUserData;
      applyExecutionPose(rig, 'knife', 'attacker', progress);
      applySlitThroatGrip(rig, progress, victim.position, 0);
      const head = victim.userData.head as THREE.Group;
      expect(
        rig.handL
          .getWorldPosition(new THREE.Vector3())
          .distanceTo(head.localToWorld(leftContact.clone())),
      ).toBeLessThan(0.025);
      const blade = new THREE.Vector3(0, 0, 0.22)
        .applyQuaternion(rig.handR.getWorldQuaternion(new THREE.Quaternion()))
        .add(rig.handR.getWorldPosition(new THREE.Vector3()));
      expect(
        blade.distanceTo(head.localToWorld(new THREE.Vector3(bladeX, 0.055, 0.065))),
      ).toBeLessThan(0.035);
    }
    disposeEnemyModel(victim);
    disposeEnemyModel(attacker);
  });

  it('places the pistol in the hand with the muzzle aimed at the grounded avatar', async () => {
    const { buildEnemyModel, disposeEnemyModel } = await import('./characters/enemy.ts');
    const { displayHeldFirearm } = await import('./weapons/firearms.ts');
    const {
      applyExecutionPose,
      applyExecutionPistol,
      executionVictimPosition,
      executionHeadPoint,
      EXECUTION_PISTOL_SHOT,
    } = await import('../systems/execution-presentation.ts');
    const attacker = buildEnemyModel();
    const rig = attacker.userData as import('../systems/enemy-ai.ts').EnemyUserData;
    const progress = EXECUTION_PISTOL_SHOT;
    const victimPosition = executionVictimPosition('kick-pistol', progress, new THREE.Vector3(), 0);
    const target = executionHeadPoint(
      'kick-pistol',
      progress,
      victimPosition,
      0,
      new THREE.Vector3(0, 0.16, 0),
    );
    attacker.position.set(target.x - 0.55, 0, target.z + 0.28);
    attacker.rotation.y = Math.atan2(-0.55, 0.28) + Math.PI;
    displayHeldFirearm(rig.gun, 'pistol');
    applyExecutionPose(rig, 'kick-pistol', 'attacker', progress);
    applyExecutionPistol(rig, progress, victimPosition, 0);
    const origin = rig.muzzle.getWorldPosition(new THREE.Vector3());
    const direction = rig.muzzle.getWorldDirection(new THREE.Vector3());
    const toTarget = target.clone().sub(origin);
    expect(direction.dot(toTarget)).toBeGreaterThan(0);
    expect(toTarget.cross(direction).length()).toBeLessThan(0.025);
    expect(
      rig.gripR
        .getWorldPosition(new THREE.Vector3())
        .distanceTo(rig.handR.getWorldPosition(new THREE.Vector3())),
    ).toBeLessThan(0.01);
    disposeEnemyModel(attacker);
  });

  it('only gives the default soldier helmet straps over the ears', async () => {
    const { buildEnemyModel, disposeEnemyModel } = await import('./characters/enemy.ts');
    const { SKIN_KEYS, DEFAULT_SKIN } = await import('../skins/definitions.ts');
    for (const skin of SKIN_KEYS) {
      const model = buildEnemyModel(skin);
      const head = model.userData.head as THREE.Group;
      const straps = head.children.filter((child) => child.name === 'helmetStrap');
      expect(straps).toHaveLength(skin === DEFAULT_SKIN ? 2 : 0);
      const helmet = head.getObjectByName('soldierHelmet') as THREE.Mesh;
      expect(helmet.userData.zone).toBe('head');
      expect((helmet.material as THREE.Material).colorWrite).toBe(skin === DEFAULT_SKIN);
      const face = head.getObjectByName('soldierFace') as THREE.Mesh;
      expect(face.userData.zone).toBe('head');
      expect((face.material as THREE.Material).colorWrite).toBe(skin === DEFAULT_SKIN);
      for (const strap of straps) expect(strap.userData.zone).toBe('head');
      disposeEnemyModel(model);
    }
  });

  it('places Kitty’s and Batman’s ears against their heads', async () => {
    const { buildEnemyModel, disposeEnemyModel } = await import('./characters/enemy.ts');
    const kitty = buildEnemyModel('hello-kitty');
    const batman = buildEnemyModel('batman');
    const kittyHead = kitty.userData.head as THREE.Group;
    const ears = kittyHead.children.filter((child) => child.name === 'kittyEar');
    expect(ears).toHaveLength(2);
    for (const ear of ears) {
      // Base center is inside the ellipsoidal head, so there is no visible gap.
      const base = ear.position.clone().add(new THREE.Vector3(0, -0.075, 0));
      const x = base.x / (0.15 * 1.15);
      const y = (base.y - 0.18) / 0.15;
      const z = (base.z - 0.045) / (0.15 * 0.9);
      expect(x * x + y * y + z * z).toBeLessThan(1);
    }
    const batEars = (batman.userData.head as THREE.Group).children.filter(
      (child) => child.name === 'batmanEar',
    ) as THREE.Mesh<THREE.ConeGeometry>[];
    expect(batEars).toHaveLength(2);
    for (const ear of batEars) {
      expect(ear.geometry.parameters.radius).toBeLessThan(0.045);
      expect(ear.geometry.parameters.height).toBeLessThan(0.15);
      expect(ear.geometry.parameters.height).toBeGreaterThan(0.1);
      expect(Math.abs(ear.position.x)).toBeLessThan(0.075);
      const base = ear.position
        .clone()
        .add(new THREE.Vector3(0, -ear.geometry.parameters.height / 2, 0));
      const x = base.x / (0.13 * 0.85);
      const y = (base.y - 0.18) / 0.13;
      const z = (base.z - 0.045) / (0.13 * 0.9);
      expect(x * x + y * y + z * z).toBeLessThan(1);
    }
    disposeEnemyModel(kitty);
    disposeEnemyModel(batman);
  });

  it('builds Kitty’s ribbon with two outlined loops and a center knot', async () => {
    const { buildEnemyModel, disposeEnemyModel } = await import('./characters/enemy.ts');
    const kitty = buildEnemyModel('hello-kitty');
    const head = kitty.userData.head as THREE.Group;
    const ribbon = head.getObjectByName('kittyRibbon');
    expect(ribbon?.parent).toBe(head);
    expect(ribbon?.position.z).toBeCloseTo(0.165);
    expect(ribbon?.rotation.z).toBeGreaterThan(0);
    expect(ribbon?.children.filter((child) => child.name === 'ribbonLoop')).toHaveLength(2);
    expect(ribbon?.children).toHaveLength(6);
    for (const child of ribbon?.children ?? []) {
      const hits: THREE.Intersection[] = [];
      (child as THREE.Mesh).raycast(new THREE.Raycaster(), hits);
      expect(hits).toHaveLength(0);
    }
    disposeEnemyModel(kitty);
  });

  it('adds cosmetic bangs to the Kitty variant without changing the original', async () => {
    const { buildEnemyModel, disposeEnemyModel } = await import('./characters/enemy.ts');
    const original = buildEnemyModel('hello-kitty');
    const variant = buildEnemyModel('hello-kitty-bangs');
    const head = variant.userData.head as THREE.Group;
    const bangs = head.children.filter((child) => child.name === 'kittyBangs');
    expect(bangs).toHaveLength(5);
    expect(((bangs[0] as THREE.Mesh).material as THREE.MeshStandardMaterial).color.getHex()).toBe(
      0x171717,
    );
    expect((original.userData.head as THREE.Group).getObjectByName('kittyBangs')).toBeUndefined();
    expect(head.children.filter((child) => child.name === 'kittyEar')).toHaveLength(2);
    expect(head.getObjectByName('kittyRibbon')).toBeDefined();
    for (const lock of bangs) {
      const hits: THREE.Intersection[] = [];
      (lock as THREE.Mesh).raycast(new THREE.Raycaster(), hits);
      expect(hits).toHaveLength(0);
    }
    disposeEnemyModel(original);
    disposeEnemyModel(variant);
  });

  it('gives Spider-Man a webbed red suit with blue legs and red boots', async () => {
    const { buildEnemyModel, disposeEnemyModel } = await import('./characters/enemy.ts');
    const model = buildEnemyModel('spider-man');
    const head = model.userData.head as THREE.Group;
    const mask = head.children.find(
      (part) => part instanceof THREE.Mesh && part.raycast !== THREE.Mesh.prototype.raycast,
    ) as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
    expect(mask.material.color.getHex()).toBe(0xc92230);
    expect(mask.material.map).toBeInstanceOf(THREE.DataTexture);
    const leg = model.userData.legL as THREE.Group;
    const thigh = leg.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
    expect(thigh.material.color.getHex()).toBe(0x2454a8);
    const boot = model.getObjectByName('spiderBoot') as THREE.Mesh<
      THREE.BufferGeometry,
      THREE.MeshStandardMaterial
    >;
    expect(boot.material.color.getHex()).toBe(0xc92230);
    expect(boot.material.map).toBe(mask.material.map);
    expect(model.getObjectByName('spiderEmblem')).toBeDefined();
    disposeEnemyModel(model);
  });

  it('builds Rick’s cyan hair as a fan around the crown and sides', async () => {
    const { buildEnemyModel, disposeEnemyModel, getEnemyRenderResources } =
      await import('./characters/enemy.ts');
    const model = buildEnemyModel('rick');
    const head = model.userData.head as THREE.Group;
    const cap = head.getObjectByName('rickHair') as THREE.Mesh<
      THREE.BufferGeometry,
      THREE.MeshStandardMaterial
    >;
    const spikes = head.children.filter((child) => child.name === 'rickHairSpike');
    expect(cap.material.color.getHex()).toBe(0x5bcbd5);
    expect(spikes).toHaveLength(9);
    expect(spikes.some((spike) => spike.position.x < -0.1)).toBe(true);
    expect(spikes.some((spike) => spike.position.x > 0.1)).toBe(true);
    expect(spikes.some((spike) => spike.position.y > 0.3)).toBe(true);
    expect(getEnemyRenderResources(model).materials).toContain(cap.material);
    const hits: THREE.Intersection[] = [];
    cap.raycast(new THREE.Raycaster(), hits);
    expect(hits).toHaveLength(0);
    const dispose = vi.spyOn(cap.material, 'dispose');
    disposeEnemyModel(model);
    expect(dispose).toHaveBeenCalledOnce();
  });

  it('keeps Batman’s gold on the belt and adds dark fins to both forearms', async () => {
    const { buildEnemyModel, disposeEnemyModel } = await import('./characters/enemy.ts');
    const model = buildEnemyModel('batman');
    const belt = model.getObjectByName('utilityBelt') as THREE.Mesh<
      THREE.BufferGeometry,
      THREE.MeshStandardMaterial
    >;
    expect(belt.material.color.getHex()).toBe(0xd5a62c);
    for (const part of [model.userData.upper as THREE.Group, model.userData.head as THREE.Group]) {
      part.traverse((child) => {
        if (
          !(child instanceof THREE.Mesh) ||
          !(child.material instanceof THREE.MeshStandardMaterial)
        )
          return;
        expect(child.material.color.getHex()).not.toBe(0xd5a62c);
      });
    }
    for (const key of ['elbowL', 'elbowR']) {
      const arm = model.userData[key] as THREE.Group;
      const fins = arm.children.filter((child) => child.name === 'batmanGauntletFin');
      expect(fins).toHaveLength(3);
      expect(
        fins.every((fin) => (fin as THREE.Mesh).raycast !== THREE.Mesh.prototype.raycast),
      ).toBe(true);
    }
    disposeEnemyModel(model);
  });

  it('gives Morty blue jeans while keeping his shirt yellow', async () => {
    const { buildEnemyModel, disposeEnemyModel, getEnemyRenderResources, setEnemyHitFlash } =
      await import('./characters/enemy.ts');
    const morty = buildEnemyModel('morty');
    const hips = morty.userData.hips as THREE.Group;
    const upper = morty.userData.upper as THREE.Group;
    const pelvis = hips.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
    const shirt = upper.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
    const thigh = (morty.userData.legL as THREE.Group).children[0] as THREE.Mesh<
      THREE.BufferGeometry,
      THREE.MeshStandardMaterial
    >;
    expect(pelvis.material.color.getHex()).toBe(0x315e9d);
    expect(thigh.material).toBe(pelvis.material);
    expect(shirt.material.color.getHex()).toBe(0xf3d34f);
    expect(getEnemyRenderResources(morty).materials).toContain(pelvis.material);
    setEnemyHitFlash(morty, 1);
    expect(pelvis.material.emissive.r).toBeCloseTo(0.5);
    const dispose = vi.spyOn(pelvis.material, 'dispose');
    disposeEnemyModel(morty);
    expect(dispose).toHaveBeenCalledOnce();
  });

  it('animates armor, slide legs, and the active weapon mount', async () => {
    const { camera } = await import('../core/scene.ts');
    const { player } = await import('../entities/player.ts');
    const armor = await import('./armor-viewmodel.ts');
    armor.updateArmorViewmodel(0);
    armor.updateArmorViewmodel(0.5);
    const degenerateDirection = vi
      .spyOn(THREE.Vector3.prototype, 'lengthSq')
      .mockReturnValueOnce(0);
    armor.updateArmorViewmodel(0.5);
    degenerateDirection.mockRestore();
    armor.updateArmorViewmodel(0.8);
    armor.updateArmorViewmodel(1, false);
    armor.hideArmorViewmodel();
    const legs = await import('./slide-legs.ts');
    player.sliding = true;
    expect(legs.updateSlideLegs(0.2)).toBeGreaterThan(0);
    player.sliding = false;
    legs.updateSlideLegs(0.01);
    legs.hideSlideLegs();
    expect(legs.updateSlideLegs(0.2)).toBe(0);
    expect(camera.children.length).toBeGreaterThan(0);
    const vm = await import('./weapons/viewmodel.ts');
    vm.updateWeaponHand(0.1);
    vm.setActiveWeaponModel('knife');
    const missingCache = vi.spyOn(Map.prototype, 'get').mockReturnValueOnce(undefined);
    vm.setActiveWeaponModel('knife');
    missingCache.mockRestore();
    vm.poseKnifeHands(0.1, 0.3);
    vm.setActiveWeaponModel('elites');
    vm.setActiveWeaponModel('elites');
    expect(vm.gunGroup.userData.key).toBe('elites');
    vm.toggleWeaponHand();
    vm.updateWeaponHand(0.05);
    vm.updateWeaponHand(0.2);
    vm.updateWeaponHand(0.2);
    vm.finishWeaponHandSwitch();
    expect(vm.gunGroup.parent).toBeDefined();
    expect(vm.getWeaponRestPosition('knife')).toBeInstanceOf(THREE.Vector3);
  });

  it('uses the selected operator legs in first person and poses them during a slide', async () => {
    const { camera } = await import('../core/scene.ts');
    const { player } = await import('../entities/player.ts');
    const { getProfile, updateProfile } = await import('../storage/store.ts');
    const { updateSlideLegs, hideSlideLegs } = await import('./slide-legs.ts');
    const previousSkin = getProfile().skin;
    updateProfile({ skin: 'spider-man' });
    player.sliding = false;
    updateSlideLegs(0.2);
    const legs = camera.getObjectByName('firstPersonLegs') as THREE.Group;
    expect(legs.visible).toBe(true);
    const model = legs.children[0] as THREE.Group;
    expect(model.getObjectByName('spiderBoot')).toBeDefined();
    const upper = model.userData.upper as THREE.Group;
    const hips = model.userData.hips as THREE.Group;
    expect(upper.visible).toBe(false);
    expect(upper.children.some((child) => child.visible && child.userData.zone === 'torso')).toBe(
      true,
    );
    expect(hips.children.some((child) => child.visible && child.userData.zone === 'torso')).toBe(
      true,
    );
    expect((model.userData.head as THREE.Group).visible).toBe(false);
    expect((model.userData.armL as THREE.Group).visible).toBe(false);
    expect((model.userData.armR as THREE.Group).visible).toBe(false);
    camera.rotation.set(-1.2, 0.7, 0, 'YXZ');
    updateSlideLegs(0);
    expect(upper.visible).toBe(true);
    camera.updateMatrixWorld(true);
    const offset = legs
      .getWorldPosition(new THREE.Vector3())
      .sub(camera.getWorldPosition(new THREE.Vector3()));
    expect(offset.dot(new THREE.Vector3(-Math.sin(0.7), 0, -Math.cos(0.7)))).toBeCloseTo(-0.3);
    expect(offset.y).toBeCloseTo(-player.stanceHeight);
    camera.rotation.set(0, 0, 0);
    updateSlideLegs(0);
    expect(upper.visible).toBe(false);
    const hip = model.userData.legL as THREE.Group;
    player.sliding = true;
    expect(updateSlideLegs(0.2)).toBeGreaterThan(0.9);
    expect(hip.rotation.x).toBeLessThan(-1);
    expect(upper.position.y).toBe(hips.position.y);
    updateProfile({ skin: 'soldier' });
    updateSlideLegs(0.01);
    expect(legs.children[0]).not.toBe(model);
    expect(legs.getObjectByName('spiderBoot')).toBeUndefined();
    hideSlideLegs();
    expect(legs.visible).toBe(false);
    player.sliding = false;
    updateProfile({ skin: previousSkin });
  });
});
