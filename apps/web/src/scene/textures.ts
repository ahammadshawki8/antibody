import * as THREE from "three";

/**
 * Surface detail maps, generated once in the browser from a seeded RNG.
 * Nothing is downloaded: each map is a small power-of-two DataTexture (256 to 512 px)
 * with mipmaps and anisotropic filtering, so it stays sharp at grazing angles and costs
 * one texture fetch per pixel.
 */

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Tileable value noise on a periodic lattice. */
function periodicNoise(size: number, cells: number, rand: () => number) {
  const lattice = new Float32Array(cells * cells).map(() => rand());
  const out = new Float32Array(size * size);
  const smooth = (t: number) => t * t * (3 - 2 * t);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const fx = (x / size) * cells;
      const fy = (y / size) * cells;
      const x0 = Math.floor(fx);
      const y0 = Math.floor(fy);
      const tx = smooth(fx - x0);
      const ty = smooth(fy - y0);
      const at = (i: number, j: number) => lattice[((j % cells) * cells + (i % cells)) | 0]!;
      const a = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * tx;
      const b = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * tx;
      out[y * size + x] = a + (b - a) * ty;
    }
  }
  return out;
}

/** Height field to a tangent-space normal map (wrapping Sobel). */
function heightToNormal(h: Float32Array, size: number, strength: number) {
  const data = new Uint8Array(size * size * 4);
  const at = (x: number, y: number) => h[((y + size) % size) * size + ((x + size) % size)]!;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (at(x + 1, y - 1) + 2 * at(x + 1, y) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x - 1, y) - at(x - 1, y + 1)) * strength;
      const dy = (at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x, y - 1) - at(x + 1, y - 1)) * strength;
      const len = Math.hypot(dx, dy, 1);
      const i = (y * size + x) * 4;
      data[i] = ((-dx / len) * 0.5 + 0.5) * 255;
      data[i + 1] = ((-dy / len) * 0.5 + 0.5) * 255;
      data[i + 2] = ((1 / len) * 0.5 + 0.5) * 255;
      data[i + 3] = 255;
    }
  }
  return data;
}

function toTexture(data: Uint8Array, size: number) {
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 8;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Draw an anti-aliased line into a height field, wrapping at the edges. */
function scratch(h: Float32Array, size: number, x0: number, y0: number, x1: number, y1: number, depth: number) {
  const steps = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2);
  for (let s = 0; s <= steps; s++) {
    const t = s / steps;
    const x = x0 + (x1 - x0) * t;
    const y = y0 + (y1 - y0) * t;
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const fx = x - xi;
    const fy = y - yi;
    const put = (i: number, j: number, w: number) => {
      const k = ((j + size * 4) % size) * size + ((i + size * 4) % size);
      h[k] = Math.min(h[k]!, -depth * w);
    };
    put(xi, yi, (1 - fx) * (1 - fy));
    put(xi + 1, yi, fx * (1 - fy));
    put(xi, yi + 1, (1 - fx) * fy);
    put(xi + 1, yi + 1, fx * fy);
  }
}

let glassNormal: THREE.DataTexture | null = null;
/** Polished crystal: hairline scratches in a few dominant directions, plus faint polishing swirl. */
export function glassNormalMap() {
  if (glassNormal) return glassNormal;
  const size = 512;
  const rand = rng(7);
  const h = periodicNoise(size, 16, rand).map((v) => v * 0.15);
  const dirs = [0.35, 1.9, 2.6];
  for (let i = 0; i < 700; i++) {
    const a = dirs[i % 3]! + (rand() - 0.5) * 0.5;
    const len = 3 + rand() * rand() * rand() * 90;
    const x = rand() * size;
    const y = rand() * size;
    scratch(h, size, x, y, x + Math.cos(a) * len, y + Math.sin(a) * len, 0.15 + rand() * 0.45);
  }
  glassNormal = toTexture(heightToNormal(h, size, 1.2), size);
  glassNormal.repeat.set(2, 2);
  return glassNormal;
}

let glassRough: THREE.DataTexture | null = null;
/** Roughness variation: soft handling smudges so reflections break up across a facet. */
export function glassRoughnessMap() {
  if (glassRough) return glassRough;
  const size = 256;
  const rand = rng(11);
  const a = periodicNoise(size, 6, rand);
  const b = periodicNoise(size, 14, rand);
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const smudge = Math.max(0, a[i]! * 0.7 + b[i]! * 0.3 - 0.45) * 2.2;
    const v = Math.min(1, 0.12 + smudge * 0.88);
    // roughnessMap reads the green channel
    data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = v * 255;
    data[i * 4 + 3] = 255;
  }
  glassRough = toTexture(data, size);
  return glassRough;
}

let brushed: THREE.DataTexture | null = null;
/** Machined metal: concentric lathe brushing around the UV centre (for plinth caps). */
export function brushedNormalMap() {
  if (brushed) return brushed;
  const size = 512;
  const rand = rng(23);
  const rings = new Float32Array(1024).map(() => rand());
  const fine = periodicNoise(size, 64, rand);
  const h = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x / size - 0.5;
      const dy = y / size - 0.5;
      const r = Math.hypot(dx, dy) * 2;
      const ri = r * 700;
      const k = Math.floor(ri);
      const f = ri - k;
      const ring = rings[k % 1024]! * (1 - f) + rings[(k + 1) % 1024]! * f;
      h[y * size + x] = ring * 0.6 + fine[y * size + x]! * 0.1;
    }
  }
  brushed = toTexture(heightToNormal(h, size, 0.9), size);
  brushed.wrapS = brushed.wrapT = THREE.ClampToEdgeWrapping;
  return brushed;
}
