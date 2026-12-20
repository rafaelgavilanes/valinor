import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Low-poly building blocks. Everything in a diorama is made of boxes, cylinders,
 * cones and faceted spheres with flat shading, as in the prototype.
 */

export type Parent = THREE.Object3D;

/** Draws one piece of scenery around the origin of the group it receives. */
export type Builder = (g: Parent, parts: SceneParts, prop: import('@aurinor/shared').SceneProp) => void;

const materials = new Map<string, THREE.Material>();

/** Shared material per colour. `glow` ignores lighting: flames, lamps, eyes. */
export function mat(color: number, glow = false): THREE.Material {
  const key = `${color}|${glow ? 1 : 0}`;
  let m = materials.get(key);
  if (!m) {
    m = glow
      ? new THREE.MeshBasicMaterial({ color })
      : new THREE.MeshStandardMaterial({ color, roughness: 0.92, metalness: 0, flatShading: true });
    materials.set(key, m);
  }
  return m;
}

function add(parent: Parent, geo: THREE.BufferGeometry, color: number, x: number, y: number, z: number, glow: boolean): THREE.Mesh {
  const mesh = new THREE.Mesh(geo, mat(color, glow));
  mesh.position.set(x, y, z);
  if (!glow) {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
  }
  parent.add(mesh);
  return mesh;
}

/** A box standing on height `y`. */
export function box(p: Parent, w: number, h: number, d: number, color: number, x: number, y: number, z: number, glow = false): THREE.Mesh {
  return add(p, new THREE.BoxGeometry(w, h, d), color, x, y + h / 2, z, glow);
}

export function cyl(p: Parent, rTop: number, rBottom: number, h: number, color: number, x: number, y: number, z: number, sides = 10, glow = false): THREE.Mesh {
  return add(p, new THREE.CylinderGeometry(rTop, rBottom, h, sides), color, x, y + h / 2, z, glow);
}

export function cone(p: Parent, r: number, h: number, color: number, x: number, y: number, z: number, sides = 6, glow = false): THREE.Mesh {
  return add(p, new THREE.ConeGeometry(r, h, sides), color, x, y + h / 2, z, glow);
}

/** A faceted sphere centred on `y`. */
export function ball(p: Parent, r: number, color: number, x: number, y: number, z: number, glow = false): THREE.Mesh {
  return add(p, new THREE.IcosahedronGeometry(r, 1), color, x, y, z, glow);
}

/** A triangular roof lying along x. */
export function roof(p: Parent, length: number, r: number, color: number, x: number, y: number, z: number): THREE.Mesh {
  const geo = new THREE.CylinderGeometry(r, r, length, 3);
  geo.rotateZ(Math.PI / 2);
  geo.rotateX(-Math.PI / 2);
  return add(p, geo, color, x, y + r / 2, z, false);
}

export function group(p: Parent, x = 0, y = 0, z = 0): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  p.add(g);
  return g;
}

export function shade(color: number, factor: number): number {
  const c = new THREE.Color(color);
  c.multiplyScalar(factor);
  return c.getHex();
}

/** "#rrggbb" from data to a number, or the fallback. */
export function hex(value: string | undefined, fallback: number): number {
  return value && /^#[0-9a-fA-F]{6}$/.test(value) ? parseInt(value.slice(1), 16) : fallback;
}

/** Small deterministic generator, so that a room always looks the same. */
export function rng(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h | 0;
}

/** Things a scene registers so that the stage can animate and pick them. */
export interface SceneParts {
  /** Flame groups that flicker. */
  fires: THREE.Object3D[];
  /** Lights that flicker with the flames. */
  lights: THREE.PointLight[];
  /** Objects that answer to a tap; `userData.cmd` holds the command. */
  taps: THREE.Object3D[];
  /** Things that bob gently: exit arrows, wisps. */
  floaters: THREE.Object3D[];
  /** Things the wind moves: crowns of trees, reeds, flags. `userData.sway` is how far, in radians (default 0.03). */
  sway: THREE.Object3D[];
  /** Glints on water: they stretch and fade in turns. */
  shimmer: THREE.Object3D[];
}

export function emptyParts(): SceneParts {
  return { fires: [], lights: [], taps: [], floaters: [], sway: [], shimmer: [] };
}

/** Still or slow water lying on the floor: a sheet with a few glints that come and go. */
export function water(p: Parent, parts: SceneParts, w: number, d: number, x: number, z: number, color = 0x3f7f96, y = 0.02): THREE.Mesh {
  const sheet = new THREE.Mesh(new THREE.BoxGeometry(w, 0.04, d), waterMat(color));
  sheet.position.set(x, y, z);
  sheet.receiveShadow = true;
  p.add(sheet);
  const r = rng(Math.round(x * 31 + z * 17 + w * 7));
  const glints = Math.max(2, Math.min(7, Math.round((w * d) / 3)));
  for (let i = 0; i < glints; i++) {
    const g = box(p, 0.35 + r() * 0.5, 0.012, 0.05, 0xd9f2f4, x + (r() - 0.5) * (w - 0.8), y + 0.025, z + (r() - 0.5) * (d - 0.4), true);
    g.userData.phase = r() * 6.28;
    parts.shimmer.push(g);
  }
  return sheet;
}

/** A round pool: the same water, as a disc. */
export function pool(p: Parent, parts: SceneParts, radius: number, x: number, z: number, color = 0x3f7f96, y = 0.02): THREE.Mesh {
  const sheet = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 0.04, 14), waterMat(color));
  sheet.position.set(x, y, z);
  sheet.receiveShadow = true;
  p.add(sheet);
  const r = rng(Math.round(x * 31 + z * 17 + radius * 7));
  for (let i = 0; i < 3; i++) {
    const a = r() * 6.28;
    const g = box(p, 0.3 + r() * 0.3, 0.012, 0.05, 0xd9f2f4, x + Math.cos(a) * radius * 0.5 * r(), y + 0.025, z + Math.sin(a) * radius * 0.5 * r(), true);
    g.userData.phase = r() * 6.28;
    parts.shimmer.push(g);
  }
  return sheet;
}

const waters = new Map<number, THREE.Material>();
function waterMat(color: number): THREE.Material {
  let m = waters.get(color);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness: 0.25, metalness: 0.05, transparent: true, opacity: 0.86, flatShading: true });
    waters.set(color, m);
  }
  return m;
}

// ---------------------------------------------------------------- fusing

const litPaint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0, flatShading: true });
const glowPaint = new THREE.MeshBasicMaterial({ vertexColors: true });

/**
 * A finished scenery is hundreds of little boxes, and a phone pays for each one it draws. This melts them into
 * a handful of meshes painted by vertex: everything that stands still becomes one, and each thing that moves or
 * answers to a tap (`live`) becomes one of its own, inside its group, so that it still moves and is still found
 * under a finger. While at it, every block gets a little darker toward its foot, which reads as soft contact
 * shadow, and no two blocks get exactly the same tone.
 */
export function fuse(root: THREE.Object3D, live: THREE.Object3D[]): void {
  root.updateMatrixWorld(true);
  const owners = new Set(live);
  const buckets = new Map<THREE.Object3D, THREE.Mesh[]>();
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || !o.visible || o.userData.pad || o.userData.keep) return;
    const m = o.material as THREE.Material & { color?: THREE.Color };
    if (Array.isArray(o.material) || m.transparent || !m.color) return;
    let owner: THREE.Object3D = root;
    for (let up: THREE.Object3D | null = o; up && up !== root; up = up.parent) {
      if (owners.has(up)) {
        owner = up;
        break;
      }
    }
    const list = buckets.get(owner);
    if (list) list.push(o);
    else buckets.set(owner, [o]);
  });
  const inverse = new THREE.Matrix4();
  const local = new THREE.Matrix4();
  const tone = new THREE.Color();
  for (const [owner, meshes] of buckets) {
    if (owner !== root && meshes.length < 2) continue;
    inverse.copy(owner.matrixWorld).invert();
    const groups = new Map<string, THREE.BufferGeometry[]>();
    for (const mesh of meshes) {
      const glow = mesh.material instanceof THREE.MeshBasicMaterial;
      const geo = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
      geo.deleteAttribute('uv');
      geo.applyMatrix4(local.multiplyMatrices(inverse, mesh.matrixWorld));
      const pos = geo.getAttribute('position');
      const colors = new Float32Array(pos.count * 3);
      tone.copy((mesh.material as THREE.MeshStandardMaterial).color);
      if (!glow) {
        // No two blocks alike: a small step lighter or darker, always the same for the same block.
        const at = local.elements;
        const jitter = 0.965 + 0.07 * (Math.abs(Math.sin(at[12]! * 12.9898 + at[14]! * 78.233 + at[13]! * 37.719) * 43758.5453) % 1);
        tone.multiplyScalar(jitter);
      }
      let low = Infinity;
      let high = -Infinity;
      for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i);
        if (y < low) low = y;
        if (y > high) high = y;
      }
      const span = Math.max(0.5, high - low);
      for (let i = 0; i < pos.count; i++) {
        const k = glow ? 1 : 0.8 + 0.2 * Math.min(1, (pos.getY(i) - low) / span);
        colors[i * 3] = tone.r * k;
        colors[i * 3 + 1] = tone.g * k;
        colors[i * 3 + 2] = tone.b * k;
      }
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      const key = `${glow ? 'g' : 'l'}${mesh.castShadow ? 'c' : ''}${mesh.receiveShadow ? 'r' : ''}`;
      const list = groups.get(key);
      if (list) list.push(geo);
      else groups.set(key, [geo]);
      mesh.parent?.remove(mesh);
      mesh.geometry.dispose();
    }
    for (const [key, list] of groups) {
      const merged = mergeGeometries(list, false);
      for (const g of list) g.dispose();
      if (!merged) continue;
      const mesh = new THREE.Mesh(merged, key[0] === 'g' ? glowPaint : litPaint);
      mesh.castShadow = key.includes('c');
      mesh.receiveShadow = key.includes('r');
      owner.add(mesh);
    }
  }
}

/** Point lights are expensive on phones: a scene gets a few, the rest of the flames only glow. */
const MAX_LIGHTS = 3;

export function flame(p: Parent, parts: SceneParts, x: number, y: number, z: number, size: number, light = 0): void {
  const f = group(p, x, y, z);
  cone(f, 0.22 * size, 0.7 * size, 0xff7a1c, 0, 0, 0, 5, true);
  cone(f, 0.15 * size, 0.5 * size, 0xffc23a, 0.12 * size, 0, 0.08 * size, 5, true);
  cone(f, 0.13 * size, 0.42 * size, 0xffe27a, -0.13 * size, 0, 0.06 * size, 5, true);
  parts.fires.push(f);
  if (light > 0 && parts.lights.length < MAX_LIGHTS) {
    const l = new THREE.PointLight(0xff8a3c, light, 11, 1.6);
    l.position.set(x, y + 0.6, z + 0.5);
    l.userData.base = light;
    p.add(l);
    parts.lights.push(l);
  }
}

/** A soft glow of lume: pale gold light without a flame. */
export function lumeLight(p: Parent, parts: SceneParts, x: number, y: number, z: number, light: number): void {
  if (parts.lights.length >= MAX_LIGHTS) return;
  const l = new THREE.PointLight(0xffe2a0, light, 9, 1.6);
  l.position.set(x, y, z);
  l.userData.base = light;
  p.add(l);
  parts.lights.push(l);
}
