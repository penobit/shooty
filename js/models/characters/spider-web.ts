import * as THREE from 'three';

let cached: THREE.DataTexture | null = null;

/** Shared, tileable web pattern; colors multiply with each red suit material. */
export function getSpiderWebTexture(): THREE.DataTexture {
  if (cached) return cached;
  const size = 128;
  const pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x % 32;
      const v = y % 32;
      const curve = 4 * (1 - ((u - 16) / 16) ** 2);
      const line = u < 2 || Math.abs(v - curve) < 1.4 || v > 30;
      const color = line ? 45 : 255;
      const offset = (y * size + x) * 4;
      pixels[offset] = pixels[offset + 1] = pixels[offset + 2] = color;
      pixels[offset + 3] = 255;
    }
  }
  cached = new THREE.DataTexture(pixels, size, size, THREE.RGBAFormat);
  cached.colorSpace = THREE.SRGBColorSpace;
  cached.wrapS = cached.wrapT = THREE.RepeatWrapping;
  cached.needsUpdate = true;
  return cached;
}
