// The menu stage set: a dark hangar / lab bay behind the operators. Reflective floor with
// painted bay lines, back wall with ribbed panels, pillars with accent light strips, glowing
// tanks, containers and crate stacks, ceiling light bars with faint light shafts, drifting
// dust and haze. Everything is procedural, low-poly and tinted by one accent colour.
import * as THREE from 'three';

export interface StageEnvironment {
  readonly group: THREE.Group;
  /** Ammo crate beside the showcase operator (hidden in the lobby). */
  readonly crate: THREE.Object3D;
  /** Re-tints accent strips, tanks and the reflection environment. */
  setAccent(color: THREE.Color): void;
  update(dt: number, time: number): void;
  dispose(): void;
}

function gradientTexture(
  width: number,
  height: number,
  paint: (ctx: CanvasRenderingContext2D) => void,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) paint(ctx);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Radial white-to-transparent (or custom stops) sprite texture. */
export function radialTexture(stops: readonly [number, string][], size = 128): THREE.CanvasTexture {
  return gradientTexture(size, size, (ctx) => {
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    for (const [at, color] of stops) g.addColorStop(at, color);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  });
}

/** Vertical fade: transparent at the top, bright at the bottom (light shafts). */
export function shaftTexture(): THREE.CanvasTexture {
  return gradientTexture(4, 128, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 0, 128);
    g.addColorStop(0, 'rgba(255,255,255,0.9)');
    g.addColorStop(0.5, 'rgba(255,255,255,0.25)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 4, 128);
  });
}

export function buildEnvironment(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
): StageEnvironment {
  const group = new THREE.Group();
  const disposables: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(d: T): T => {
    disposables.push(d);
    return d;
  };
  const accentMats: THREE.MeshBasicMaterial[] = [];
  const box = (w: number, h: number, d: number): THREE.BoxGeometry =>
    keep(new THREE.BoxGeometry(w, h, d));
  const mesh = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    x: number,
    y: number,
    z: number,
    parent: THREE.Object3D = group,
  ): THREE.Mesh => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  };

  // ---- materials ----
  const floorMat = keep(
    new THREE.MeshStandardMaterial({ color: 0x0c0f13, roughness: 0.3, metalness: 0.6 }),
  );
  const wallMat = keep(
    new THREE.MeshStandardMaterial({ color: 0x10141a, roughness: 0.7, metalness: 0.35 }),
  );
  const ribMat = keep(
    new THREE.MeshStandardMaterial({ color: 0x171c23, roughness: 0.55, metalness: 0.5 }),
  );
  const pillarMat = keep(
    new THREE.MeshStandardMaterial({ color: 0x1a1f26, roughness: 0.5, metalness: 0.55 }),
  );
  const containerMat = keep(
    new THREE.MeshStandardMaterial({ color: 0x242b31, roughness: 0.6, metalness: 0.45 }),
  );
  const crateMat = keep(
    new THREE.MeshStandardMaterial({ color: 0x3a3d2e, roughness: 0.75, metalness: 0.2 }),
  );
  const crateEdgeMat = keep(
    new THREE.MeshStandardMaterial({ color: 0x1b1d17, roughness: 0.6, metalness: 0.5 }),
  );
  const lineMat = keep(
    new THREE.MeshBasicMaterial({ color: 0x5c5434, transparent: true, opacity: 0.55 }),
  );
  const ceilingLightMat = keep(new THREE.MeshBasicMaterial({ color: 0xdfe9ff }));
  const accent = (): THREE.MeshBasicMaterial => {
    const m = keep(new THREE.MeshBasicMaterial({ color: 0xffffff }));
    accentMats.push(m);
    return m;
  };

  // ---- floor + bay markings ----
  const floor = mesh(keep(new THREE.PlaneGeometry(80, 80)), floorMat, 0, 0, -10);
  floor.rotation.x = -Math.PI / 2;
  const lineGeo = keep(new THREE.PlaneGeometry(1, 1));
  const line = (x: number, z: number, w: number, d: number): void => {
    const m = mesh(lineGeo, lineMat, x, 0.004, z);
    m.rotation.x = -Math.PI / 2;
    m.scale.set(w, d, 1);
  };
  line(-5.2, -4, 0.09, 14); // bay sides
  line(5.2, -4, 0.09, 14);
  line(0, 1.6, 10.4, 0.09); // bay front edge
  line(0, -9, 10.4, 0.09);
  for (let i = 0; i < 6; i++) line(-4.6 + i * 0.32, 1.9, 0.12, 0.5); // hazard ticks
  for (let i = 0; i < 6; i++) line(3.0 + i * 0.32, 1.9, 0.12, 0.5);

  // ---- back wall with ribs and a lit window band ----
  mesh(box(60, 14, 0.4), wallMat, 0, 7, -16);
  const ribGeo = box(0.35, 14, 0.5);
  for (let x = -24; x <= 24; x += 3) mesh(ribGeo, ribMat, x, 7, -15.6);
  const bandMat = accent();
  mesh(box(60, 0.12, 0.1), bandMat, 0, 3.2, -15.3);
  mesh(box(60, 0.05, 0.1), bandMat, 0, 0.35, -15.3);
  // side walls
  const side = box(0.4, 14, 40);
  mesh(side, wallMat, -18, 7, -2);
  mesh(side, wallMat, 18, 7, -2);
  // ceiling
  mesh(box(60, 0.3, 40), wallMat, 0, 8.2, -4);

  // ---- pillars with accent strips ----
  const pillarGeo = box(0.9, 8, 0.9);
  const stripGeo = box(0.07, 6.5, 0.07);
  const pillarStrip = accent();
  for (const x of [-6.8, 6.8, -13, 13]) {
    for (const z of [-5.5, -12]) {
      mesh(pillarGeo, pillarMat, x, 4, z);
      mesh(stripGeo, pillarStrip, x + (x < 0 ? 0.46 : -0.46), 3.6, z + 0.46);
    }
  }

  // ---- glowing tanks (lab look) ----
  const tankGeo = keep(new THREE.CylinderGeometry(1.05, 1.05, 3.6, 32, 1, true));
  const coreGeo = keep(new THREE.CylinderGeometry(0.5, 0.5, 3.4, 20));
  const capGeo = keep(new THREE.CylinderGeometry(1.2, 1.2, 0.45, 32));
  const tankGlass = keep(
    new THREE.MeshStandardMaterial({
      color: 0x0a0d10,
      roughness: 0.15,
      metalness: 0.1,
      transparent: true,
      opacity: 0.55,
      emissive: 0xffffff,
      emissiveIntensity: 0.35,
    }),
  );
  const tankCore = accent();
  const tanks: [number, number][] = [
    [-9.5, -9.5],
    [10.2, -10.5],
  ];
  for (const [x, z] of tanks) {
    mesh(coreGeo, tankCore, x, 2.05, z).scale.set(1, 1, 1);
    mesh(tankGeo, tankGlass, x, 2.05, z);
    mesh(capGeo, pillarMat, x, 0.22, z);
    mesh(capGeo, pillarMat, x, 3.95, z);
  }

  // ---- containers + crate stacks ----
  const containerGeo = box(2.5, 2.7, 6.2);
  mesh(containerGeo, containerMat, -12.5, 1.35, -3).rotation.y = 0.12;
  mesh(containerGeo, containerMat, -12.2, 4.05, -3.4).rotation.y = 0.05;
  mesh(containerGeo, containerMat, 12.8, 1.35, -5.5).rotation.y = -0.2;
  const crateGeo = box(1, 0.8, 1);
  const crateTrimGeo = box(1.04, 0.08, 1.04);
  const crate = (
    x: number,
    y: number,
    z: number,
    ry: number,
    parent: THREE.Object3D = group,
  ): THREE.Group => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = ry;
    mesh(crateGeo, crateMat, 0, 0.4, 0, g);
    mesh(crateTrimGeo, crateEdgeMat, 0, 0.12, 0, g);
    mesh(crateTrimGeo, crateEdgeMat, 0, 0.68, 0, g);
    parent.add(g);
    return g;
  };
  crate(-7.4, 0, -2.2, 0.3);
  crate(-8.3, 0, -2.6, -0.1);
  crate(-7.9, 0.8, -2.4, 0.15);
  crate(7.6, 0, -3.2, -0.25);
  crate(8.5, 0, -2.4, 0.4);

  // showcase ammo crate (low, long), positioned by the stage
  const ammo = new THREE.Group();
  mesh(box(1.1, 0.42, 0.55), crateMat, 0, 0.21, 0, ammo);
  mesh(box(1.14, 0.05, 0.59), crateEdgeMat, 0, 0.42, 0, ammo);
  mesh(box(0.2, 0.06, 0.04), crateEdgeMat, -0.3, 0.3, 0.3, ammo);
  mesh(box(0.2, 0.06, 0.04), crateEdgeMat, 0.3, 0.3, 0.3, ammo);
  ammo.position.set(-0.95, 0, -0.45); // behind the operator's left, clear of the legs
  ammo.rotation.y = 0.35;
  ammo.visible = false;
  group.add(ammo);

  // ---- ceiling light bars + faint shafts ----
  const barGeo = box(0.22, 0.06, 22);
  const shaftTex = keep(shaftTexture());
  const shaftGeo = keep(new THREE.CylinderGeometry(0.4, 2.6, 7.6, 24, 1, true));
  const shaftMat = keep(
    new THREE.MeshBasicMaterial({
      map: shaftTex,
      color: 0xcfe0ff,
      transparent: true,
      opacity: 0.045,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      fog: false,
    }),
  );
  for (const x of [-7, -2.4, 2.4, 7]) {
    mesh(barGeo, ceilingLightMat, x, 8.0, -5);
  }
  for (const [x, z] of [
    [-2.4, -6],
    [2.4, -8.5],
    [-7, -10],
    [7, -7],
  ] as const) {
    mesh(shaftGeo, shaftMat, x, 4.2, z).renderOrder = 2;
  }

  // ---- dust motes ----
  const dustCount = 360;
  const dustPos = new Float32Array(dustCount * 3);
  for (let i = 0; i < dustCount; i++) {
    dustPos[i * 3] = (Math.random() - 0.5) * 16;
    dustPos[i * 3 + 1] = Math.random() * 6;
    dustPos[i * 3 + 2] = -Math.random() * 12 + 2;
  }
  const dustGeo = keep(new THREE.BufferGeometry());
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dustTex = keep(
    radialTexture(
      [
        [0, 'rgba(255,255,255,1)'],
        [1, 'rgba(255,255,255,0)'],
      ],
      32,
    ),
  );
  const dustMat = keep(
    new THREE.PointsMaterial({
      size: 0.035,
      map: dustTex,
      color: 0xbfcbd8,
      transparent: true,
      opacity: 0.4,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  const dust = new THREE.Points(dustGeo, dustMat);
  group.add(dust);

  // ---- reflection environment (rebuilt when the accent changes) ----
  const pmrem = new THREE.PMREMGenerator(renderer);
  let envTarget: THREE.WebGLRenderTarget | null = null;
  const buildEnvMap = (color: THREE.Color): void => {
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(0x030405);
    const geos: THREE.BufferGeometry[] = [];
    const mats: THREE.Material[] = [];
    const panel = (w: number, h: number, c: THREE.Color, x: number, y: number, z: number): void => {
      const g = new THREE.PlaneGeometry(w, h);
      const m = new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide });
      geos.push(g);
      mats.push(m);
      const p = new THREE.Mesh(g, m);
      p.position.set(x, y, z);
      p.lookAt(0, 1, 0);
      envScene.add(p);
    };
    const white = new THREE.Color(0xdfe9ff).multiplyScalar(1.6);
    for (const x of [-3, 0, 3]) panel(0.6, 10, white, x, 6, 0); // ceiling bars
    const tint = color.clone().multiplyScalar(1.4);
    panel(2, 6, tint, -8, 2, -4);
    panel(2, 6, tint, 8, 2, -6);
    panel(14, 0.6, tint, 0, 3, -10);
    envTarget?.dispose();
    envTarget = pmrem.fromScene(envScene, 0.02);
    scene.environment = envTarget.texture;
    for (const g of geos) g.dispose();
    for (const m of mats) m.dispose();
  };

  return {
    group,
    crate: ammo,
    setAccent(color: THREE.Color): void {
      for (const m of accentMats) m.color.copy(color);
      tankGlass.emissive.copy(color);
      lineMat.color.set(0x5c5434).lerp(color, 0.15);
      try {
        buildEnvMap(color);
      } catch {
        scene.environment = null;
      }
    },
    update(dt: number, time: number): void {
      const p = dustGeo.getAttribute('position');
      if (p instanceof THREE.BufferAttribute) {
        const arr = p.array;
        for (let i = 0; i < dustCount; i++) {
          let y = (arr[i * 3 + 1] ?? 0) + dt * 0.05;
          if (y > 6) y -= 6;
          arr[i * 3 + 1] = y;
          arr[i * 3] = (arr[i * 3] ?? 0) + Math.sin(time * 0.3 + i) * dt * 0.02;
        }
        p.needsUpdate = true;
      }
      tankGlass.emissiveIntensity = 0.32 + 0.05 * Math.sin(time * 1.3);
      shaftMat.opacity = 0.04 + 0.008 * Math.sin(time * 0.7);
    },
    dispose(): void {
      envTarget?.dispose();
      envTarget = null;
      pmrem.dispose();
      scene.environment = null;
      for (const d of disposables) d.dispose();
      disposables.length = 0;
      group.removeFromParent();
    },
  };
}
