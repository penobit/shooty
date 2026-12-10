import * as THREE from 'three';
import { getQuality } from '../settings/quality.ts';

// Procedural PBR-ish texture generation (canvas + typed arrays, no external assets).
// Every surface map set is tileable. Geometry UVs are scaled to world size with
// worldUV() so the same texture density applies on every wall/floor piece.
// Surface map resolution comes from the quality preset (256 or 512), read at generation time.
// Pattern sizes and bump strengths are scaled by n/512 so the look stays the same at either size.

export interface SurfaceMaps {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
}

type RGB = [number, number, number];

function texSize(): number {
  return getQuality().texSize;
}

// ---------- legacy helpers (kept for compatibility) ----------

export function makeCheckerTexture(
  c1: string,
  c2: string,
  size: number,
  squares: number,
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  const s = size / squares;
  for (let y = 0; y < squares; y++)
    for (let x = 0; x < squares; x++) {
      g.fillStyle = (x + y) % 2 === 0 ? c1 : c2;
      g.fillRect(x * s, y * s, s, s);
    }
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter;
  return t;
}

export function makeBrickTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  g.fillStyle = '#2a3040';
  g.fillRect(0, 0, 128, 128);
  g.fillStyle = '#38405a';
  for (let row = 0; row < 4; row++) {
    const offset = (row % 2) * 32;
    for (let col = -1; col < 3; col++) {
      g.fillRect(col * 64 + offset + 2, row * 32 + 2, 60, 28);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// ---------- noise ----------

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}
function smooth(a: number, b: number, v: number): number {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
}

function makeRng(seed: number): () => number {
  let s = seed | 0 || 0x9e3779b9;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

// Tileable fractal value noise, returns Float32Array(n*n) normalised to 0..1.
// bx/by = base lattice cells across the texture (differing values stretch the noise).
export function fbm(
  n: number,
  bx: number,
  by: number,
  octaves: number,
  seed: number,
  persistence = 0.5,
): Float32Array {
  const rnd = makeRng(seed);
  const out = new Float32Array(n * n);
  let amp = 1,
    total = 0;
  for (let o = 0; o < octaves; o++) {
    const cx = bx << o,
      cy = by << o;
    const grid = new Float32Array(cx * cy);
    for (let i = 0; i < grid.length; i++) grid[i] = rnd();
    const sx = cx / n,
      sy = cy / n;
    for (let y = 0; y < n; y++) {
      const v = y * sy,
        y0 = Math.floor(v),
        fy = v - y0;
      const sfy = fy * fy * (3 - 2 * fy);
      const ra = (y0 % cy) * cx,
        rb = ((y0 + 1) % cy) * cx;
      for (let x = 0; x < n; x++) {
        const u = x * sx,
          x0 = Math.floor(u),
          fx = u - x0;
        const sfx = fx * fx * (3 - 2 * fx);
        const xa = x0 % cx,
          xb = (x0 + 1) % cx;
        const a = grid[ra + xa]!,
          b = grid[ra + xb]!;
        const c = grid[rb + xa]!,
          d = grid[rb + xb]!;
        const top = a + (b - a) * sfx,
          bot = c + (d - c) * sfx;
        out[y * n + x]! += amp * (top + (bot - top) * sfy);
      }
    }
    total += amp;
    amp *= persistence;
  }
  let min = Infinity,
    max = -Infinity;
  for (let i = 0; i < out.length; i++) {
    out[i]! /= total;
    if (out[i]! < min) min = out[i]!;
    if (out[i]! > max) max = out[i]!;
  }
  const range = max - min || 1;
  for (let i = 0; i < out.length; i++) out[i] = (out[i]! - min) / range;
  return out;
}

// ---------- canvas / map building ----------

function canvasOf(n: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = n;
  return c;
}

function toTexture(canvas: HTMLCanvasElement, srgb = false): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = getQuality().anisotropy;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Builds {map, roughnessMap, normalMap} from a height field.
// colorFn(i, h) -> [r,g,b] 0..255, roughFn(i, h) -> 0..1, bump scales the normal slope.
function buildMaps(
  n: number,
  height: Float32Array,
  colorFn: (i: number, h: number) => RGB,
  roughFn: (i: number, h: number) => number,
  bump = 30,
): SurfaceMaps {
  const cC = canvasOf(n),
    cR = canvasOf(n),
    cN = canvasOf(n);
  const dC = (cC.getContext('2d') as CanvasRenderingContext2D).createImageData(n, n);
  const dR = (cR.getContext('2d') as CanvasRenderingContext2D).createImageData(n, n);
  const dN = (cN.getContext('2d') as CanvasRenderingContext2D).createImageData(n, n);
  const pC = dC.data,
    pR = dR.data,
    pN = dN.data;

  for (let y = 0; y < n; y++) {
    const row = y * n;
    const yu = ((y - 1 + n) % n) * n,
      yd = ((y + 1) % n) * n;
    for (let x = 0; x < n; x++) {
      const i = row + x,
        p = i * 4;
      const h = height[i]!;

      const c = colorFn(i, h);
      pC[p] = c[0];
      pC[p + 1] = c[1];
      pC[p + 2] = c[2];
      pC[p + 3] = 255;

      const r = clamp01(roughFn(i, h)) * 255;
      pR[p] = pR[p + 1] = pR[p + 2] = r;
      pR[p + 3] = 255;

      const xl = row + ((x - 1 + n) % n),
        xr = row + ((x + 1) % n);
      const dx = (height[xr]! - height[xl]!) * bump;
      const dy = (height[yd + x]! - height[yu + x]!) * bump;
      // OpenGL convention: image rows run downward, so +Y normal = +dh/dy_image
      const nx = -dx,
        ny = dy,
        nz = 1;
      const inv = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);
      pN[p] = (nx * inv * 0.5 + 0.5) * 255;
      pN[p + 1] = (ny * inv * 0.5 + 0.5) * 255;
      pN[p + 2] = (nz * inv * 0.5 + 0.5) * 255;
      pN[p + 3] = 255;
    }
  }
  (cC.getContext('2d') as CanvasRenderingContext2D).putImageData(dC, 0, 0);
  (cR.getContext('2d') as CanvasRenderingContext2D).putImageData(dR, 0, 0);
  (cN.getContext('2d') as CanvasRenderingContext2D).putImageData(dN, 0, 0);

  return {
    map: toTexture(cC, true),
    roughnessMap: toTexture(cR),
    normalMap: toTexture(cN),
  };
}

// ---------- surface sets (256 or 512 px, tile sizes in metres) ----------

// Concrete floor. Tile = 6 m.
export function makeConcreteFloorMaps(): SurfaceMaps {
  const n = texSize();
  const base = fbm(n, 4, 4, 5, 11);
  const fine = fbm(n, 64, 64, 1, 12);
  const crackField = fbm(n, 3, 3, 3, 13);
  const stain = fbm(n, 2, 2, 4, 14);
  const crack = new Float32Array(n * n);
  const h = new Float32Array(n * n);
  for (let i = 0; i < n * n; i++) {
    crack[i] = clamp01(1 - Math.abs(crackField[i]! - 0.5) * 30);
    h[i] = base[i]! * 0.6 + fine[i]! * 0.4 - crack[i]! * 0.25;
  }
  const colorFn = (i: number, hh: number): RGB => {
    const m = smooth(0.55, 0.8, stain[i]!) * 0.45;
    const sr = 98 + (58 - 98) * m,
      sg = 97 + (52 - 97) * m,
      sb = 94 + (46 - 94) * m;
    const k = (0.8 + 0.35 * hh) * (1 - 0.4 * crack[i]!);
    return [sr * k, sg * k, sb * k];
  };
  const roughFn = (i: number): number => 0.84 + 0.12 * (fine[i]! - 0.5) + 0.1 * crack[i]!;
  return buildMaps(n, h, colorFn, roughFn, (30 * n) / 512);
}

// Formed concrete wall panels with seams, water streaks and bottom grime. Tile = 3 m.
export function makePanelWallMaps(): SurfaceMaps {
  const n = texSize(),
    half = n / 2,
    k = n / 512;
  const base = fbm(n, 4, 4, 5, 21);
  const fine = fbm(n, 64, 64, 1, 22);
  const drip = fbm(n, 16, 2, 3, 23);
  const seam = new Float32Array(n * n);
  const tone = new Float32Array(n * n);
  const h = new Float32Array(n * n);
  for (let y = 0; y < n; y++) {
    const py = y % half,
      dys = Math.min(py, half - py);
    const pid = Math.floor(y / half) * 2;
    for (let x = 0; x < n; x++) {
      const i = y * n + x;
      const px = x % half,
        dxs = Math.min(px, half - px);
      const d = Math.min(dxs, dys);
      seam[i] = clamp01(1 - d / (2.5 * k));
      const pidx = pid + Math.floor(x / half);
      tone[i] = (((pidx * 0.37) % 1) - 0.5) * 0.14;
      h[i] = base[i]! * 0.45 + fine[i]! * 0.25 + drip[i]! * 0.3 - seam[i]! * 0.6;
    }
  }
  const colorFn = (i: number): RGB => {
    const gy = ((i / n) | 0) / n;
    const dark = smooth(0.6, 0.9, drip[i]!) * 0.2;
    const grime = smooth(0.82, 1.0, gy) * 0.35;
    const k =
      (0.7 + 0.5 * base[i]!) * (1 - seam[i]! * 0.35) * (1 + tone[i]!) * (1 - dark) * (1 - grime);
    return [120 * k, 118 * k, 112 * k];
  };
  const roughFn = (i: number): number => 0.86 + 0.1 * (fine[i]! - 0.5) + seam[i]! * 0.08;
  return buildMaps(n, h, colorFn, roughFn, 22 * k);
}

// Weathered sandstone masonry: staggered blocks, recessed mortar and wind erosion. Tile = 3 m.
// Near-neutral warm tones so the map theme colour sets the final hue.
export function makeSandstoneWallMaps(): SurfaceMaps {
  const n = texSize(),
    k = n / 512;
  const rows = 6,
    cols = 3; // blocks of ~1 m x 0.5 m
  const rowH = n / rows,
    colW = n / cols;
  const base = fbm(n, 4, 4, 5, 51);
  const fine = fbm(n, 64, 64, 1, 52);
  const erosion = fbm(n, 8, 16, 3, 53);
  const mortar = new Float32Array(n * n);
  const tone = new Float32Array(n * n);
  const h = new Float32Array(n * n);
  for (let y = 0; y < n; y++) {
    const row = Math.floor(y / rowH);
    const py = y - row * rowH,
      dy = Math.min(py, rowH - py);
    const shift = (row % 2) * (colW / 2);
    for (let x = 0; x < n; x++) {
      const i = y * n + x;
      const sx = (x + shift) % n;
      const col = Math.floor(sx / colW);
      const px = sx - col * colW,
        dx = Math.min(px, colW - px);
      mortar[i] = clamp01(1 - Math.min(dx, dy) / (3.5 * k));
      tone[i] = ((((row * 7 + col * 3) * 0.37) % 1) - 0.5) * 0.16;
      h[i] = base[i]! * 0.35 + fine[i]! * 0.25 + erosion[i]! * 0.3 - mortar[i]! * 0.7;
    }
  }
  const colorFn = (i: number): RGB => {
    const worn = smooth(0.55, 0.85, erosion[i]!) * 0.12;
    const kk = (0.78 + 0.3 * base[i]!) * (1 - mortar[i]! * 0.28) * (1 + tone[i]!) * (1 - worn);
    return [196 * kk, 186 * kk, 170 * kk];
  };
  const roughFn = (i: number): number => 0.9 + 0.08 * (fine[i]! - 0.5) + mortar[i]! * 0.05;
  return buildMaps(n, h, colorFn, roughFn, 26 * k);
}

// Packed desert sand with soft wind ripples and scattered grit. Tile = 6 m.
export function makeSandFloorMaps(): SurfaceMaps {
  const n = texSize(),
    k = n / 512;
  const base = fbm(n, 4, 4, 5, 61);
  const fine = fbm(n, 128, 128, 1, 62);
  const warp = fbm(n, 3, 3, 3, 63);
  const h = new Float32Array(n * n);
  const ripple = new Float32Array(n * n);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const i = y * n + x;
      // 12 ripple crests across the tile, bent by low-frequency noise (stays tileable)
      const phase = ((x + y * 0.35) / n) * 12 + warp[i]! * 3;
      ripple[i] = 0.5 + 0.5 * Math.sin(phase * Math.PI * 2);
      h[i] = base[i]! * 0.45 + ripple[i]! * 0.25 + fine[i]! * 0.3;
    }
  }
  const colorFn = (i: number): RGB => {
    const kk = (0.86 + 0.2 * base[i]!) * (0.95 + 0.08 * ripple[i]!) * (0.94 + 0.1 * fine[i]!);
    return [200 * kk, 192 * kk, 178 * kk];
  };
  const roughFn = (i: number): number => 0.93 + 0.05 * (fine[i]! - 0.5);
  return buildMaps(n, h, colorFn, roughFn, 12 * k);
}

// Diamond/lozenge tread plate for metal platform and ramp top. Tile = 1 m.
export function makeDiamondPlateMaps(): SurfaceMaps {
  const n = texSize(),
    p = n / 8,
    k = n / 512; // 8 lozenges per metre at any resolution
  const fine = fbm(n, 32, 32, 2, 31);
  const raised = new Float32Array(n * n);
  const h = new Float32Array(n * n);
  const lozenge = (x: number, y: number, rot: boolean): number => {
    let lx = (((x % p) + p) % p) / p - 0.5;
    let ly = (((y % p) + p) % p) / p - 0.5;
    if (rot) {
      const t = lx;
      lx = ly;
      ly = t;
    }
    return 1 - (Math.abs(lx) / 0.36 + Math.abs(ly) / 0.2);
  };
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const i = y * n + x;
      const a = smooth(0, 0.12, lozenge(x, y, false));
      const b = smooth(0, 0.12, lozenge(x + p / 2, y + p / 2, true));
      raised[i] = Math.max(a, b);
      h[i] = raised[i]! + fine[i]! * 0.08;
    }
  }
  const colorFn = (i: number): RGB => {
    const k = (0.82 + 0.2 * raised[i]!) * (0.9 + 0.2 * fine[i]!);
    return [118 * k, 122 * k, 128 * k];
  };
  const roughFn = (i: number): number => 0.4 + 0.2 * fine[i]! - 0.05 * raised[i]!;
  return buildMaps(n, h, colorFn, roughFn, 2.5 * k);
}

// Yellow/black hazard stripes with chipped paint. Tile = 1 m.
export function makeHazardMaps(): SurfaceMaps {
  const n = 256,
    p = 64;
  const wear = fbm(n, 4, 4, 4, 41);
  const h = new Float32Array(n * n);
  for (let i = 0; i < n * n; i++) h[i] = wear[i]! * 0.1;
  const colorFn = (i: number): RGB => {
    const x = i % n,
      y = (i / n) | 0;
    const stripe = (x + y) % p < p / 2;
    const chip = smooth(0.7, 0.78, wear[i]!);
    let r = stripe ? 232 : 28,
      g = stripe ? 176 : 28,
      b = stripe ? 24 : 28;
    r += (150 - r) * chip;
    g += (148 - g) * chip;
    b += (140 - b) * chip;
    return [r, g, b];
  };
  const roughFn = (i: number): number => 0.5 + 0.4 * smooth(0.7, 0.78, wear[i]!);
  return buildMaps(n, h, colorFn, roughFn, 4);
}

// Soft oil/water stain as an RGBA texture for floor decals. Not tiled.
export function makeStainTexture(seed = 1): THREE.CanvasTexture {
  const n = 256;
  const c = canvasOf(n);
  const img = (c.getContext('2d') as CanvasRenderingContext2D).createImageData(n, n);
  const d = img.data;
  const f = fbm(n, 4, 4, 4, seed);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const i = y * n + x,
        p = i * 4;
      const dx = (x - n / 2) / (n / 2),
        dy = (y - n / 2) / (n / 2);
      const r = Math.sqrt(dx * dx + dy * dy);
      const edge = smooth(0, 1, clamp01((1 - r) / 0.6));
      const a = edge * (0.35 + 0.65 * f[i]!) * 0.85;
      d[p] = 22;
      d[p + 1] = 20;
      d[p + 2] = 18;
      d[p + 3] = a * 255;
    }
  }
  (c.getContext('2d') as CanvasRenderingContext2D).putImageData(img, 0, 0);
  const t = toTexture(c, true);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

// ---------- geometry helper ----------

// Scales a BoxGeometry/PlaneGeometry's UVs so the texture repeats at a fixed world size.
// tile: metres per texture tile; for a BoxGeometry it may be an array of 6 (px,nx,py,ny,pz,nz).
export function worldUV(
  geo: THREE.PlaneGeometry | THREE.BoxGeometry,
  tile: number | number[],
): THREE.PlaneGeometry | THREE.BoxGeometry {
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  const p = geo.parameters as { width: number; height: number; depth?: number };
  if (geo.type === 'PlaneGeometry') {
    const t = typeof tile === 'number' ? tile : tile[0]!;
    for (let i = 0; i < uv.count; i++)
      uv.setXY(i, (uv.getX(i) * p.width) / t, (uv.getY(i) * p.height) / t);
  } else {
    const { width: w, height: h, depth: d } = p as { width: number; height: number; depth: number };
    const faceSizes: [number, number][] = [
      [d, h],
      [d, h],
      [w, d],
      [w, d],
      [w, h],
      [w, h],
    ];
    for (let f = 0; f < 6; f++) {
      const t = typeof tile === 'number' ? tile : tile[f]!;
      const [su, sv] = faceSizes[f]!;
      for (let k = 0; k < 4; k++) {
        const i = f * 4 + k;
        uv.setXY(i, (uv.getX(i) * su) / t, (uv.getY(i) * sv) / t);
      }
    }
  }
  uv.needsUpdate = true;
  return geo;
}
