import * as THREE from 'three';

/**
 * Low-poly building blocks. Everything in a diorama is made of boxes, cylinders,
 * cones and faceted spheres with flat shading, as in the prototype.
 */

export type Parent = THREE.Object3D;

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
}

export function emptyParts(): SceneParts {
  return { fires: [], lights: [], taps: [], floaters: [] };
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
