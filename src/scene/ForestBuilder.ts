import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Procedural stylised forest that frames the stadium.
 *
 * Replaces the old "pile of spheres" trees baked into stadium.glb with:
 *  - several species: puffy broadleaf (2 shapes), round lollipop tree, tall conifer, slim poplar,
 *    a few autumn-coloured maples
 *  - undergrowth: bushes and flower patches
 *  - organic crowns (displaced blobs, vertex-colour gradients from shaded base to sunlit top)
 *  - soft contact shadows on the ground, gentle wind sway in the vertex shader
 *  - everything is instanced (one draw call per species) with per-instance size / rotation / tint
 */

export interface Forest {
  group: THREE.Group;
  update: (elapsedSec: number) => void;
}

/* ------------------------------ small helpers ------------------------------ */

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function smooth(e0: number, e1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

/** Cheap smooth 3D value-ish noise from summed sines (deterministic, no tables). */
function noise3(x: number, y: number, z: number, seed: number): number {
  return (
    Math.sin(x * 1.7 + seed) * Math.cos(y * 1.3 - seed * 0.7) +
    Math.sin(z * 2.1 + seed * 1.3) * Math.cos(x * 1.1 + y * 0.9) * 0.8 +
    Math.sin((x + y + z) * 2.9 + seed * 2.1) * 0.4
  ) / 2.2;
}

type ColorStops = { shade: THREE.Color; mid: THREE.Color; light: THREE.Color };

function stops(shade: string, mid: string, light: string): ColorStops {
  return { shade: new THREE.Color(shade), mid: new THREE.Color(mid), light: new THREE.Color(light) };
}

const GREENS = {
  fresh: stops('#2f8f2c', '#62bb30', '#a6e046'),
  leaf: stops('#2a7f2a', '#4fae33', '#8fd646'),
  deep: stops('#1d6a2b', '#3a9a34', '#79c744'),
  conifer: stops('#17603f', '#23844f', '#52b36a'),
  autumn: stops('#c2571a', '#ec9a22', '#ffd24a'),
  bush: stops('#2f8a3a', '#55b73c', '#9be057'),
};

const TRUNK = stops('#5a3a22', '#7a5230', '#a07445');

/** Paints vertex colours: shaded at the bottom, sunlit on top, with speckled variation. */
function paintFoliage(
  geo: THREE.BufferGeometry,
  palette: ColorStops,
  yMin: number,
  yMax: number,
  seed: number
): void {
  const pos = geo.getAttribute('position');
  const nor = geo.getAttribute('normal');
  const col = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const t = smooth(yMin, yMax, y);
    // brighter on faces looking up / toward the sun (+x, +z), darker underneath
    const sun = Math.max(0, nor.getY(i) * 0.7 + nor.getX(i) * 0.25 + nor.getZ(i) * 0.25);
    const k = Math.min(1, Math.max(0, t * 0.55 + sun * 0.55));
    if (k < 0.5) c.copy(palette.shade).lerp(palette.mid, k * 2);
    else c.copy(palette.mid).lerp(palette.light, (k - 0.5) * 2);
    const speck = noise3(pos.getX(i) * 3.1, y * 3.1, pos.getZ(i) * 3.1, seed) * 0.07;
    c.offsetHSL(speck * 0.25, 0, speck);
    col[i * 3] = c.r;
    col[i * 3 + 1] = c.g;
    col[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
}

function paintTrunk(geo: THREE.BufferGeometry): void {
  const pos = geo.getAttribute('position');
  const col = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const t = smooth(0, 5, pos.getY(i));
    c.copy(TRUNK.shade).lerp(TRUNK.mid, t).lerp(TRUNK.light, Math.max(0, pos.getX(i) * 0.25 + 0.05));
    col[i * 3] = c.r;
    col[i * 3 + 1] = c.g;
    col[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
}

/** A puffy organic blob (displaced icosphere) positioned at (x,y,z). */
function blob(
  x: number,
  y: number,
  z: number,
  rx: number,
  ry: number,
  rz: number,
  seed: number,
  lumpy = 0.16
): THREE.BufferGeometry {
  let g: THREE.BufferGeometry = new THREE.IcosahedronGeometry(1, 3);
  g.deleteAttribute('normal');
  g.deleteAttribute('uv');
  g = mergeVertices(g); // weld so computeVertexNormals() gives smooth shading
  const p = g.getAttribute('position');
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    const n = noise3(v.x * 2.2, v.y * 2.2, v.z * 2.2, seed) * lumpy + noise3(v.x * 5.5, v.y * 5.5, v.z * 5.5, seed + 3) * lumpy * 0.35;
    const r = 1 + n;
    p.setXYZ(i, x + v.x * rx * r, y + v.y * ry * r, z + v.z * rz * r);
  }
  g.computeVertexNormals();
  return g.toNonIndexed();
}

function trunk(h: number, rBottom: number, rTop: number, bend: number, seed: number): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(rTop, rBottom, h, 9, 6, false);
  g.translate(0, h / 2, 0);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const t = p.getY(i) / h;
    const flare = 1 + Math.max(0, 0.45 - t) * 1.1; // root flare
    p.setX(i, p.getX(i) * flare + Math.sin(t * 2.4 + seed) * bend * t);
    p.setZ(i, p.getZ(i) * flare + Math.cos(t * 2.1 + seed) * bend * 0.5 * t);
  }
  g.computeVertexNormals();
  const ng = g.toNonIndexed();
  paintTrunk(ng);
  return ng;
}

function finish(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  // every part must expose exactly the same attributes (position / normal / color) to be merged
  const clean = parts.map((g) => {
    const n = g.index ? g.toNonIndexed() : g;
    n.deleteAttribute('uv');
    return n;
  });
  const merged = mergeGeometries(clean)!;
  merged.computeBoundingSphere();
  return merged;
}

/* ------------------------------ species geometries ------------------------------ */

function broadleafA(palette: ColorStops, seed: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [trunk(4.4, 0.62, 0.36, 0.5, seed)];
  const crown = [
    blob(0, 6.9, 0, 3.2, 2.7, 3.1, seed + 1),
    blob(-2.4, 5.9, 0.4, 2.4, 2.0, 2.3, seed + 2),
    blob(2.5, 6.0, -0.5, 2.5, 2.1, 2.4, seed + 3),
    blob(0.2, 6.0, 2.5, 2.3, 2.0, 2.2, seed + 4),
    blob(-0.4, 6.1, -2.6, 2.3, 1.9, 2.2, seed + 5),
    blob(-0.9, 8.8, 0.3, 2.3, 1.8, 2.3, seed + 6),
    blob(1.3, 8.4, -0.8, 1.9, 1.6, 1.9, seed + 7),
  ];
  crown.forEach((g) => paintFoliage(g, palette, 4.0, 10.6, seed));
  return finish([...parts, ...crown]);
}

function broadleafB(palette: ColorStops, seed: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [trunk(5.6, 0.7, 0.34, 0.9, seed)];
  const crown = [
    blob(0, 8.4, 0, 3.6, 3.0, 3.4, seed + 1),
    blob(-3.1, 7.2, 0.6, 2.6, 2.3, 2.5, seed + 2),
    blob(3.0, 7.6, -0.4, 2.7, 2.3, 2.5, seed + 3),
    blob(0.4, 7.4, 3.1, 2.5, 2.2, 2.4, seed + 4),
    blob(-0.2, 7.6, -3.0, 2.5, 2.2, 2.4, seed + 5),
    blob(-1.2, 10.4, 0.2, 2.6, 2.0, 2.5, seed + 6),
    blob(1.6, 10.0, -0.6, 2.1, 1.8, 2.1, seed + 7),
    blob(0.2, 11.6, 0.1, 1.6, 1.3, 1.6, seed + 8),
  ];
  crown.forEach((g) => paintFoliage(g, palette, 5.2, 12.8, seed));
  return finish([...parts, ...crown]);
}

function roundTree(palette: ColorStops, seed: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [trunk(3.4, 0.5, 0.3, 0.2, seed)];
  const crown = [
    blob(0, 6.1, 0, 3.4, 3.2, 3.4, seed + 1, 0.1),
    blob(1.6, 7.3, 0.9, 1.5, 1.3, 1.5, seed + 2, 0.12),
    blob(-1.8, 7.0, -0.7, 1.4, 1.2, 1.4, seed + 3, 0.12),
  ];
  crown.forEach((g) => paintFoliage(g, palette, 3.0, 9.6, seed));
  return finish([...parts, ...crown]);
}

function conifer(palette: ColorStops, seed: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [trunk(2.2, 0.5, 0.34, 0.05, seed)];
  const tiers = [
    { y: 2.6, r: 3.1, h: 3.4 },
    { y: 4.8, r: 2.6, h: 3.2 },
    { y: 6.9, r: 2.05, h: 3.0 },
    { y: 8.8, r: 1.5, h: 2.8 },
    { y: 10.4, r: 0.95, h: 2.5 },
  ];
  tiers.forEach((t, i) => {
    const g = new THREE.ConeGeometry(t.r, t.h, 14, 3, false);
    g.translate(0, t.y + t.h / 2, 0);
    const p = g.getAttribute('position');
    for (let k = 0; k < p.count; k++) {
      const a = Math.atan2(p.getZ(k), p.getX(k));
      const wob = 1 + Math.sin(a * 5 + i * 1.7 + seed) * 0.06;
      p.setX(k, p.getX(k) * wob);
      p.setZ(k, p.getZ(k) * wob);
    }
    g.computeVertexNormals();
    const ng = g.toNonIndexed();
    paintFoliage(ng, palette, 2.4, 13, seed + i);
    parts.push(ng);
  });
  return finish(parts);
}

function poplar(palette: ColorStops, seed: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [trunk(3.0, 0.4, 0.25, 0.1, seed)];
  const crown = [
    blob(0, 5.6, 0, 1.9, 2.6, 1.9, seed + 1, 0.12),
    blob(0.1, 8.2, 0.1, 1.8, 2.7, 1.8, seed + 2, 0.12),
    blob(-0.1, 10.8, 0, 1.45, 2.4, 1.45, seed + 3, 0.12),
    blob(0, 12.8, 0, 0.9, 1.5, 0.9, seed + 4, 0.1),
  ];
  crown.forEach((g) => paintFoliage(g, palette, 3.0, 14, seed));
  return finish([...parts, ...crown]);
}

function bush(palette: ColorStops, seed: number): THREE.BufferGeometry {
  const parts = [
    blob(0, 0.9, 0, 1.4, 1.05, 1.4, seed + 1, 0.14),
    blob(-1.2, 0.7, 0.4, 1.0, 0.8, 1.0, seed + 2, 0.14),
    blob(1.2, 0.75, -0.2, 1.05, 0.85, 1.05, seed + 3, 0.14),
    blob(0.2, 0.7, 1.2, 0.95, 0.75, 0.95, seed + 4, 0.14),
  ];
  parts.forEach((g) => paintFoliage(g, palette, 0.0, 2.1, seed));
  return finish(parts);
}

function flower(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const petals = new THREE.Color('#ffffff');
  const center = new THREE.Color('#ffd23a');
  const stem = new THREE.Color('#3e9a35');
  const tint = (g: THREE.BufferGeometry, c: THREE.Color) => {
    const n = g.getAttribute('position').count;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      arr[i * 3] = c.r;
      arr[i * 3 + 1] = c.g;
      arr[i * 3 + 2] = c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    return g;
  };
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const g = new THREE.SphereGeometry(0.2, 6, 5);
    g.scale(1, 0.45, 1);
    g.translate(Math.cos(a) * 0.24, 0.5, Math.sin(a) * 0.24);
    parts.push(tint(g.toNonIndexed(), petals));
  }
  const c = new THREE.SphereGeometry(0.17, 6, 5);
  c.translate(0, 0.54, 0);
  parts.push(tint(c.toNonIndexed(), center));
  const s = new THREE.CylinderGeometry(0.04, 0.05, 0.5, 5);
  s.translate(0, 0.25, 0);
  parts.push(tint(s.toNonIndexed(), stem));
  return finish(parts);
}

/* ------------------------------ placement ------------------------------ */

interface Spot {
  x: number;
  z: number;
  scale: number;
}

/** Original ring of trees peeking over / around the stands (stadium.glb used Blender y = -z). */
const RING_SPOTS: Spot[] = [
  { x: -28.5, z: -28, scale: 1.38 },
  { x: 28.5, z: -28, scale: 1.38 },
  { x: -33.5, z: -24.5, scale: 1.25 },
  { x: -27, z: -35, scale: 1.42 },
  { x: -21, z: -38, scale: 1.25 },
  { x: -10.5, z: -39, scale: 1.35 },
  { x: 10.5, z: -39, scale: 1.35 },
  { x: 21, z: -38, scale: 1.25 },
  { x: 27, z: -35, scale: 1.42 },
  { x: 33.5, z: -24.5, scale: 1.25 },
  { x: -35.5, z: -16.5, scale: 1.3 },
  { x: -36.5, z: -5.5, scale: 1.25 },
  { x: -35.5, z: 6.5, scale: 1.2 },
  { x: -34, z: 17, scale: 1.15 },
  { x: 35.5, z: -16.5, scale: 1.3 },
  { x: 36.5, z: -5.5, scale: 1.25 },
  { x: 35.5, z: 6.5, scale: 1.2 },
  { x: 34, z: 17, scale: 1.15 },
];

/** Is a point inside the stadium footprint (pitch, boards, stands)? Trees must stay out. */
function insideStadium(x: number, z: number, margin = 0): boolean {
  const ax = Math.abs(x);
  // keep the camera side open so trees never cover the player's end of the pitch
  if (ax < 46 && z > 20 - margin) return true;
  // pitch + boards + side stands
  if (ax < 41 + margin && z > -30 - margin && z < 27 + margin) return true;
  // behind-goal stands + roof
  if (ax < 30 + margin && z <= -27 - margin && z > -47 - margin) return true;
  return false;
}

function scatter(rng: () => number, count: number, min: number, spots: Spot[], area: { x0: number; x1: number; z0: number; z1: number }, scaleRange: [number, number], avoidStadium = true): Spot[] {
  const out: Spot[] = [];
  let tries = 0;
  while (out.length < count && tries < count * 60) {
    tries++;
    const x = area.x0 + rng() * (area.x1 - area.x0);
    const z = area.z0 + rng() * (area.z1 - area.z0);
    if (avoidStadium && insideStadium(x, z, 1.5)) continue;
    let ok = true;
    for (const s of spots) {
      if (Math.hypot(s.x - x, s.z - z) < min) {
        ok = false;
        break;
      }
    }
    if (!ok) continue;
    for (const s of out) {
      if (Math.hypot(s.x - x, s.z - z) < min) {
        ok = false;
        break;
      }
    }
    if (!ok) continue;
    out.push({ x, z, scale: scaleRange[0] + rng() * (scaleRange[1] - scaleRange[0]) });
  }
  return out;
}

/* ------------------------------ instancing + shader ------------------------------ */

const sharedUniforms = { uTime: { value: 0 } };

function foliageMaterial(sway: number): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0 });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = sharedUniforms.uTime;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
          float ph = instanceMatrix[3].x * 0.31 + instanceMatrix[3].z * 0.23;
          float h = max(position.y - 2.0, 0.0) / 10.0;
          transformed.x += sin(uTime * 1.25 + ph) * ${sway.toFixed(3)} * h * h * 10.0;
          transformed.z += cos(uTime * 1.05 + ph * 1.3) * ${(sway * 0.7).toFixed(3)} * h * h * 10.0;
        #endif`
      );
  };
  mat.customProgramCacheKey = () => `forest-sway-${sway}`;
  return mat;
}

function makeInstanced(
  geo: THREE.BufferGeometry,
  spots: Spot[],
  rng: () => number,
  opts: { sway: number; tint: number; yawJitter?: number; scaleY?: [number, number] }
): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geo, foliageMaterial(opts.sway), spots.length);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const s = new THREE.Vector3();
  const c = new THREE.Color();
  spots.forEach((sp, i) => {
    e.set(0, rng() * Math.PI * 2, 0);
    q.setFromEuler(e);
    const sy = opts.scaleY ? opts.scaleY[0] + rng() * (opts.scaleY[1] - opts.scaleY[0]) : 1;
    s.set(sp.scale, sp.scale * sy, sp.scale);
    m.compose(new THREE.Vector3(sp.x, 0, sp.z), q, s);
    mesh.setMatrixAt(i, m);
    const t = 1 + (rng() - 0.5) * opts.tint;
    c.setRGB(t, t * (0.97 + rng() * 0.06), t * (0.96 + rng() * 0.08));
    mesh.setColorAt(i, c);
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.frustumCulled = false;
  return mesh;
}

function contactShadows(spots: Spot[], radius: (s: Spot) => number): THREE.InstancedMesh {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 62);
  grad.addColorStop(0, 'rgba(8, 40, 10, 0.55)');
  grad.addColorStop(0.6, 'rgba(8, 40, 10, 0.28)');
  grad.addColorStop(1, 'rgba(8, 40, 10, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  const geo = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, fog: true });
  const mesh = new THREE.InstancedMesh(geo, mat, spots.length);
  const m = new THREE.Matrix4();
  spots.forEach((sp, i) => {
    const r = radius(sp);
    m.compose(new THREE.Vector3(sp.x + 0.6, 0.04, sp.z + 0.5), new THREE.Quaternion(), new THREE.Vector3(r, 1, r));
    mesh.setMatrixAt(i, m);
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  return mesh;
}

/* ------------------------------ public ------------------------------ */

export function buildForest(): Forest {
  const group = new THREE.Group();
  group.name = 'Forest';
  const rng = mulberry32(20240607);

  // --- tree spots: the original ring + new outer layers ---
  const ring = RING_SPOTS.map((s) => ({ ...s, scale: s.scale * (0.95 + rng() * 0.2) }));
  const outer = scatter(rng, 46, 8.5, ring, { x0: -78, x1: 78, z0: -84, z1: 46 }, [1.0, 1.6]);
  const inner = scatter(rng, 20, 7, [...ring, ...outer], { x0: -52, x1: 52, z0: -60, z1: 30 }, [0.9, 1.3]);
  const all = [...ring, ...inner, ...outer];

  // assign species by hash so neighbours differ
  const buckets: Record<string, Spot[]> = { A: [], B: [], R: [], C: [], P: [], M: [] };
  all.forEach((s, i) => {
    const r = rng();
    const far = Math.hypot(s.x, s.z + 10) > 52;
    if (r < 0.2) buckets.A.push(s);
    else if (r < 0.38) buckets.B.push(s);
    else if (r < 0.54) buckets.R.push(s);
    else if (r < (far ? 0.84 : 0.76)) buckets.C.push(s);
    else if (r < 0.92) buckets.P.push(s);
    else buckets.M.push(s);
    void i;
  });

  const meshes: THREE.InstancedMesh[] = [];
  const add = (geo: THREE.BufferGeometry, spots: Spot[], sway: number, tint: number, scaleY?: [number, number]) => {
    if (spots.length === 0) return;
    meshes.push(makeInstanced(geo, spots, rng, { sway, tint, scaleY }));
  };
  // two palettes per broadleaf so the forest isn't one flat green
  const half = (arr: Spot[]) => [arr.filter((_, i) => i % 2 === 0), arr.filter((_, i) => i % 2 === 1)];
  const [a1, a2] = half(buckets.A);
  const [b1, b2] = half(buckets.B);
  add(broadleafA(GREENS.fresh, 1.1), a1, 0.05, 0.16, [0.95, 1.2]);
  add(broadleafA(GREENS.deep, 4.4), a2, 0.05, 0.16, [0.95, 1.2]);
  add(broadleafB(GREENS.leaf, 2.2), b1, 0.045, 0.16, [0.95, 1.15]);
  add(broadleafB(GREENS.fresh, 7.7), b2, 0.045, 0.16, [0.95, 1.15]);
  add(roundTree(GREENS.fresh, 3.3), buckets.R, 0.04, 0.2);
  add(conifer(GREENS.conifer, 5.5), buckets.C, 0.03, 0.18, [0.95, 1.3]);
  add(poplar(GREENS.deep, 6.6), buckets.P, 0.04, 0.16, [0.95, 1.2]);
  add(roundTree(GREENS.autumn, 9.9), buckets.M, 0.04, 0.12);

  // --- undergrowth: bushes tucked around the trees and along the stadium edge ---
  const bushSpots: Spot[] = [];
  all.forEach((s) => {
    if (rng() < 0.45) {
      const a = rng() * Math.PI * 2;
      const d = 3.2 + rng() * 2.4;
      const bx = s.x + Math.cos(a) * d;
      const bz = s.z + Math.sin(a) * d;
      if (!insideStadium(bx, bz, 0.5)) bushSpots.push({ x: bx, z: bz, scale: 0.8 + rng() * 0.8 });
    }
  });
  scatter(rng, 24, 4, [], { x0: -50, x1: 50, z0: -58, z1: 34 }, [0.7, 1.2]).forEach((s) => bushSpots.push(s));
  const bushFresh = bushSpots.filter((_, i) => i % 2 === 0);
  const bushLeaf = bushSpots.filter((_, i) => i % 2 === 1);
  meshes.push(makeInstanced(bush(GREENS.bush, 11.1), bushFresh, rng, { sway: 0.02, tint: 0.18 }));
  meshes.push(makeInstanced(bush(GREENS.leaf, 13.3), bushLeaf, rng, { sway: 0.02, tint: 0.18 }));

  // --- flower patches on the open lawn ---
  const flowerSpots: Spot[] = [];
  for (let p = 0; p < 26; p++) {
    const cx = -60 + rng() * 120;
    const cz = -66 + rng() * 108;
    if (insideStadium(cx, cz, 2)) continue;
    const n = 5 + Math.floor(rng() * 7);
    for (let k = 0; k < n; k++) {
      const fx = cx + (rng() - 0.5) * 4.6;
      const fz = cz + (rng() - 0.5) * 4.6;
      if (!insideStadium(fx, fz, 1)) flowerSpots.push({ x: fx, z: fz, scale: 0.8 + rng() * 0.6 });
    }
  }
  const flowerMesh = makeInstanced(flower(), flowerSpots, rng, { sway: 0.015, tint: 0.0 });
  // per-instance colours for the petals' neighbours: tint flowers pink / yellow / white / sky
  const tints = ['#ffffff', '#ffd1e8', '#fff2a8', '#cfe8ff'].map((c) => new THREE.Color(c));
  flowerSpots.forEach((_, i) => flowerMesh.setColorAt(i, tints[Math.floor(rng() * tints.length)]));
  if (flowerMesh.instanceColor) flowerMesh.instanceColor.needsUpdate = true;
  meshes.push(flowerMesh);

  meshes.forEach((m) => group.add(m));

  // --- soft contact shadows under every tree and bush ---
  group.add(contactShadows(all, (s) => 4.4 * s.scale));
  group.add(contactShadows(bushSpots, (s) => 2.6 * s.scale));

  return {
    group,
    update: (elapsed: number) => {
      sharedUniforms.uTime.value = elapsed;
    },
  };
}
