import * as THREE from 'three';
import { ball, box, cone, cyl, group, hex, mat, rng, shade, type Builder, type Parent } from './build';
import { plant, toadstool, tuft } from './flora';

/**
 * Woods, fields and water: what grows, and what people build out in the open.
 * Each builder draws around the origin of the group it receives; the stage places, turns and scales it.
 */

const WOOD = 0x8a5a36;
const WOOD_DARK = 0x6a452a;
const WOOD_LIGHT = 0xa5633a;
const STONE = 0x8d8a94;
const STONE_DARK = 0x6e6b76;
const IRON = 0x4a4a52;
const BARK = 0x6a4a32;
const BARK_DARK = 0x4a3a2e;
/** Fresh wood where a trunk was cut or broke. */
const CUT = 0xc9a070;
const MOSS = 0x5f8f3e;
const MOSS_LIGHT = 0x7fae4a;
const STRAW = 0xd8b45a;
const STRAW_DARK = 0xc19c46;
const STRAW_LIGHT = 0xe6c872;
/** Mushroom stems and gills. */
const STEM = 0xece4cf;
const EARTH = 0x4f3d2e;

/** A piece placed at the same spot always grows the same way. */
const seedOf = (prop: { at: [number, number] }): number => Math.round(prop.at[0] * 131 + prop.at[1] * 977);

/** A cylinder centred on (x, y, z), to be turned afterwards: roots, limbs, poles lying down. */
function rod(p: Parent, rTop: number, rBottom: number, len: number, color: number, x: number, y: number, z: number, sides = 5): THREE.Mesh {
  return cyl(p, rTop, rBottom, len, color, x, y - len / 2, z, sides);
}

/** A cone centred on (x, y, z), to be turned afterwards: splinters, tufts of straw. */
function spike(p: Parent, r: number, len: number, color: number, x: number, y: number, z: number, sides = 4): THREE.Mesh {
  return cone(p, r, len, color, x, y - len / 2, z, sides);
}

/** A broken branch: a short limb with pale wood at its end, growing from (x, y, z). */
function stub(p: Parent, r: number, len: number, x: number, y: number, z: number, rx: number, rz: number): void {
  const s = group(p, x, y, z);
  s.rotation.set(rx, 0, rz);
  cyl(s, r * 0.72, r, len, BARK, 0, 0, 0, 6);
  cyl(s, r * 0.55, r * 0.55, 0.02, CUT, 0, len, 0, 6);
}

/** A faceted rock: a six-sided block with a sloping cap, a little squashed so that no two look alike. */
function crag(p: Parent, r: number, h: number, color: number, x: number, z: number, yaw: number, lean: number, squash: number): THREE.Group {
  const c = group(p, x, 0, z);
  c.rotation.set(0, yaw, lean);
  c.scale.z = squash;
  cyl(c, r * 0.8, r, h * 0.6, color, 0, -0.06, 0, 6);
  cyl(c, r * 0.36, r * 0.8, h * 0.4 + 0.06, shade(color, 1.1), 0, h * 0.6 - 0.06, 0, 6);
  return c;
}

/**
 * One stretch of a frond: a flat diamond lying from (x, y) along `angle` in the x/y plane of its group, `len` long
 * and `width` across. Returns where the next one starts: they overlap, which gives the frond its toothed edge.
 */
function pinna(p: Parent, len: number, width: number, color: number, x: number, y: number, angle: number): [number, number] {
  const seg = group(p, x + (Math.cos(angle) * len) / 2, y + (Math.sin(angle) * len) / 2, 0);
  seg.rotation.z = angle;
  seg.scale.x = len / width;
  box(seg, width / Math.SQRT2, 0.025, width / Math.SQRT2, color, 0, -0.0125, 0).rotation.y = Math.PI / 4;
  return [x + Math.cos(angle) * len * 0.72, y + Math.sin(angle) * len * 0.72];
}

/** A lily pad: a thin disc with a notch cut out of it. `build` has no primitive for a cut disc. */
function lilypad(p: Parent, r: number, color: number, x: number, y: number, z: number, turn: number): void {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.02, 9, 1, false, turn, Math.PI * 1.74), mat(color));
  m.position.set(x, y + 0.01, z);
  m.receiveShadow = true;
  p.add(m);
}

/** A board that is wider at the top than at the foot, standing across z: the stern of a boat. */
function taperBoard(p: Parent, thick: number, h: number, wTop: number, wBottom: number, color: number, x: number, y: number, z: number): void {
  const b = group(p, x, y, z);
  b.scale.x = thick / wTop;
  cyl(b, wTop / Math.SQRT2, wBottom / Math.SQRT2, h, color, 0, 0, 0, 4).rotation.y = Math.PI / 4;
}

/** One mushroom with a faceted cap, `h` tall to the brim of the cap. */
function mushroom(p: Parent, h: number, r: number, cap: number, x: number, z: number, tiltX: number, tiltZ: number): THREE.Group {
  const m = group(p, x, 0, z);
  m.rotation.set(tiltX, 0, tiltZ);
  cyl(m, r * 0.26, r * 0.4, h, STEM, 0, -0.02, 0, 6);
  cyl(m, r * 0.92, r * 0.45, 0.04, shade(STEM, 0.86), 0, h - 0.05, 0, 7);
  cyl(m, r * 0.42, r, r * 0.5, cap, 0, h - 0.01, 0, 7);
  cyl(m, r * 0.08, r * 0.42, r * 0.22, shade(cap, 1.12), 0, h - 0.01 + r * 0.5, 0, 7);
  return m;
}

export const WILD_PIECES = {
  oak(g, parts, prop) {
    plant('oak', g, parts, rng(seedOf(prop)));
  },

  pine(g, parts, prop) {
    plant('pine', g, parts, rng(seedOf(prop)));
  },

  birch(g, parts, prop) {
    plant('birch', g, parts, rng(seedOf(prop)));
  },

  willow(g, parts, prop) {
    plant('willow', g, parts, rng(seedOf(prop)));
  },

  'dead-tree'(g, parts, prop) {
    plant('dead', g, parts, rng(seedOf(prop)));
  },

  stump(g) {
    cyl(g, 0.34, 0.44, 0.5, BARK, 0, 0, 0, 8);
    // The cut top and its rings.
    cyl(g, 0.3, 0.3, 0.03, CUT, 0, 0.49, 0, 8);
    cyl(g, 0.21, 0.21, 0.03, shade(CUT, 0.8), 0, 0.5, 0, 8);
    cyl(g, 0.13, 0.13, 0.03, CUT, 0, 0.51, 0, 8);
    cyl(g, 0.05, 0.05, 0.03, shade(CUT, 0.7), 0, 0.52, 0, 6);
    // The splinter the saw left standing.
    cone(g, 0.07, 0.2, BARK, -0.24, 0.48, -0.14, 4);
    for (const [a, len] of [[0.3, 0.62], [1.5, 0.52], [2.7, 0.64], [3.9, 0.5], [5.2, 0.58]] as const) {
      const root = group(g, 0, 0, 0);
      root.rotation.y = a;
      rod(root, 0.15, 0.06, len, BARK_DARK, 0.3 + len * 0.36, 0.14, 0, 5).rotation.z = 1.12;
    }
    const moss = ball(g, 0.2, MOSS, -0.3, 0.2, 0.28);
    moss.scale.set(1, 0.6, 0.6);
    toadstool(g, 0.52, 0.36, 1.5, 0xc9463a);
    toadstool(g, 0.66, 0.16, 1.05, 0xd9a23a);
    toadstool(g, 0.34, 0.56, 0.9, 0xc9463a);
  },

  'fallen-tree'(g) {
    // The trunk lies along x, its thick end and the roots at +x.
    rod(g, 0.25, 0.34, 2.5, BARK, -0.15, 0.36, 0, 8).rotation.z = Math.PI / 2;
    // Where it snapped: pale wood and splinters.
    rod(g, 0.2, 0.2, 0.02, CUT, -1.405, 0.36, 0, 8).rotation.z = Math.PI / 2;
    spike(g, 0.07, 0.3, CUT, -1.5, 0.44, 0.06).rotation.z = Math.PI / 2;
    spike(g, 0.06, 0.22, shade(CUT, 0.88), -1.47, 0.3, -0.08).rotation.z = Math.PI / 2;
    // The root plate, torn out of the ground and standing on edge.
    rod(g, 0.5, 0.58, 0.16, EARTH, 1.14, 0.5, 0, 7).rotation.z = Math.PI / 2 - 0.12;
    ball(g, 0.3, shade(EARTH, 0.85), 1.22, 0.46, 0).scale.x = 0.5;
    for (const [b, len, splay] of [[-1.9, 0.4, 0.7], [-1.0, 0.5, 0.35], [-0.2, 0.42, 0.8], [0.6, 0.52, 0.4], [1.35, 0.4, 0.75], [2.05, 0.44, 0.45]] as const) {
      const root = group(g, 1.2, 0.5, 0);
      root.rotation.x = b;
      rod(root, 0.035, 0.1, len, BARK, 0.06 + splay * 0.12, 0.22 + len / 2, 0, 5).rotation.z = -splay;
    }
    stub(g, 0.1, 0.5, -0.5, 0.5, 0.04, 0.15, 0.3);
    stub(g, 0.09, 0.42, 0.25, 0.4, 0.2, 1.1, -0.2);
    stub(g, 0.08, 0.6, -0.95, 0.42, -0.1, -0.8, 0.35);
    // Moss on the back of the trunk.
    ball(g, 0.26, MOSS, 0.4, 0.62, 0.04).scale.set(1.5, 0.4, 1);
    ball(g, 0.2, MOSS_LIGHT, -0.85, 0.57, -0.02).scale.set(1.4, 0.4, 1);
    ball(g, 0.16, MOSS_LIGHT, -0.05, 0.56, 0.2).scale.set(1.3, 0.5, 0.8);
    toadstool(g, -0.2, 0.5, 1.2, 0xd9a23a);
    toadstool(g, 0.7, 0.48, 0.9, 0xd9a23a);
  },

  boulder(g) {
    crag(g, 0.66, 1.4, STONE, -0.1, -0.12, 0.3, 0.06, 0.85);
    crag(g, 0.5, 0.92, STONE_DARK, 0.56, 0.3, 1.2, -0.1, 0.9);
    crag(g, 0.4, 0.6, 0x9a97a2, -0.56, 0.42, 2.2, 0.12, 0.8);
    ball(g, 0.2, STONE_DARK, 0.12, 0.1, 0.68).scale.y = 0.7;
    ball(g, 0.14, STONE, 0.84, 0.07, -0.26).scale.y = 0.7;
    // A cap of moss, and some more where the rain gathers.
    ball(g, 0.3, MOSS, -0.16, 1.3, -0.12).scale.y = 0.4;
    ball(g, 0.2, MOSS_LIGHT, 0.04, 1.14, 0.1).scale.y = 0.45;
    ball(g, 0.2, MOSS, 0.6, 0.88, 0.3).scale.y = 0.4;
    ball(g, 0.15, MOSS_LIGHT, -0.6, 0.57, 0.42).scale.y = 0.4;
    tuft(g, 0.5, 0.74, 1.3, MOSS);
    tuft(g, -0.84, -0.1, 1.1, MOSS_LIGHT);
  },

  flowers(g, _parts, prop) {
    const r = rng(seedOf(prop));
    const own = hex(prop.color, -1);
    const mix = [0xf2d24a, 0xe58fb0, 0xf4efe2];
    for (let i = 0; i < 12; i++) {
      const a = i * 2.4 + r() * 0.5;
      const d = 0.62 * Math.sqrt((i + 0.6) / 12);
      const x = Math.cos(a) * d;
      const z = Math.sin(a) * d;
      const s = 0.85 + r() * 0.4;
      const petals = own < 0 ? mix[i % 3]! : shade(own, [1, 1.14, 0.86][i % 3]!);
      const light = ((petals >> 16) & 255) * 0.3 + ((petals >> 8) & 255) * 0.59 + (petals & 255) * 0.11;
      const heart = light > 200 || light < 110 ? 0xf2c63a : 0xc9702a;
      // No two at quite the same height, so that overlapping heads never share a plane.
      const y = 0.012 + (i % 4) * 0.004;
      cyl(g, 0.09 * s, 0.04 * s, 0.05, petals, x, y, z, 6).castShadow = false;
      const eye = ball(g, 0.036 * s, heart, x, y + 0.055, z);
      eye.scale.y = 0.6;
      eye.castShadow = false;
    }
    for (let i = 0; i < 7; i++) {
      const a = i * 0.9 + r() * 0.6;
      const d = 0.2 + r() * 0.45;
      const blade = cone(g, 0.05, 0.09, i % 2 ? 0x4f8a45 : 0x5ea551, Math.cos(a) * d, 0, Math.sin(a) * d, 4);
      blade.castShadow = false;
    }
  },

  'tall-grass'(g, parts, prop) {
    const r = rng(seedOf(prop));
    const greens = [0x6f9e52, 0x5f8f3e, 0x86b44e, 0xa2bc5e];
    for (let c = 0; c < 3; c++) {
      const a = c * 2.1 + r() * 0.6;
      const clump = group(g, Math.cos(a) * 0.3, 0, Math.sin(a) * 0.3);
      clump.userData.sway = 0.05 + r() * 0.02;
      clump.userData.phase = prop.at[0] * 0.7 + prop.at[1] * 0.4 + c * 0.9;
      for (let i = 0; i < 7; i++) {
        const b = r() * 6.28;
        const d = Math.sqrt(r()) * 0.36;
        const h = 0.42 + r() * 0.42;
        const blade = cone(clump, 0.055, h, greens[(i + c) % 4]!, Math.cos(b) * d, 0, Math.sin(b) * d, 4);
        blade.rotation.set((r() - 0.5) * 0.3, r() * 3, (r() - 0.5) * 0.3);
        blade.castShadow = false;
      }
      parts.sway.push(clump);
    }
  },

  mushrooms(g, _parts, prop) {
    const r = rng(seedOf(prop));
    const caps = [0xc9463a, 0xd9a23a, 0x8a5a9a, 0xa8683c, 0xe2d6b8];
    const spots: Array<[number, number, number, number]> = [[0, 0, 0.4, 0.21], [0.36, 0.14, 0.3, 0.16], [-0.32, 0.22, 0.24, 0.14], [0.1, -0.36, 0.34, 0.18], [-0.26, -0.2, 0.16, 0.11]];
    spots.forEach(([x, z, h, cr], i) => {
      const m = mushroom(g, h, cr, caps[i]!, x, z, (r() - 0.5) * 0.3, (r() - 0.5) * 0.3);
      m.rotation.y = r() * 6;
    });
    // The red one is spotted.
    ball(g, 0.04, STEM, 0.1, 0.47, 0.1);
    ball(g, 0.035, STEM, -0.1, 0.47, 0.06);
    ball(g, 0.035, STEM, 0.03, 0.47, -0.13);
  },

  'giant-mushroom'(g, _parts, prop) {
    const cap = hex(prop.color, 0xb5524a);
    const gills = 0xa6dcc8;
    cyl(g, 0.32, 0.4, 0.22, shade(STEM, 0.86), 0, 0, 0, 8);
    cyl(g, 0.2, 0.3, 1.5, STEM, 0, 0.18, 0, 8);
    cyl(g, 0.3, 0.22, 0.07, shade(STEM, 0.9), 0, 1.12, 0, 8);
    // The gills show under the brim, and glow.
    cyl(g, 0.86, 0.7, 0.18, gills, 0, 1.5, 0, 9, true);
    cyl(g, 0.92, 0.88, 0.1, shade(cap, 0.82), 0, 1.66, 0, 9);
    cyl(g, 0.48, 0.92, 0.42, cap, 0, 1.76, 0, 9);
    cyl(g, 0.12, 0.48, 0.22, shade(cap, 1.1), 0, 2.18, 0, 9);
    for (const [a, t, s] of [[0.5, 0.3, 0.14], [1.7, 0.6, 0.11], [2.8, 0.25, 0.13], [3.9, 0.55, 0.12], [5.0, 0.3, 0.14], [5.9, 0.7, 0.1], [1.0, 0.85, 0.09]] as const) {
      const d = 0.92 - 0.44 * t;
      ball(g, s, STEM, Math.cos(a) * d, 1.78 + 0.42 * t, Math.sin(a) * d).scale.y = 0.6;
    }
    ball(g, 0.1, STEM, 0.05, 2.38, -0.03).scale.y = 0.5;
    // The smaller sibling at its foot.
    const kid = group(g, 0.72, 0, 0.5);
    kid.rotation.z = -0.14;
    cyl(kid, 0.08, 0.13, 0.5, STEM, 0, -0.02, 0, 6);
    cyl(kid, 0.3, 0.22, 0.07, gills, 0, 0.42, 0, 7, true);
    cyl(kid, 0.17, 0.34, 0.17, cap, 0, 0.49, 0, 7);
    cyl(kid, 0.04, 0.17, 0.09, shade(cap, 1.1), 0, 0.66, 0, 7);
    ball(kid, 0.055, STEM, 0.2, 0.6, 0.1).scale.y = 0.6;
    ball(kid, 0.05, STEM, -0.12, 0.62, 0.17).scale.y = 0.6;
  },

  fern(g, _parts, prop) {
    const r = rng(seedOf(prop));
    const tones = [0x3f7a3d, 0x4c8f45, 0x5ea551, 0x7ab85a] as const;
    // Each frond rises, arches over and droops at the tip.
    const arch = [[0.44, 0.2, 1.3], [0.42, 0.27, 0.95], [0.36, 0.23, 0.4], [0.28, 0.15, -0.3]] as const;
    for (let i = 0; i < 6; i++) {
      const frond = group(g, 0, 0, 0);
      frond.rotation.y = (i / 6) * 6.283 + r() * 0.4;
      const k = 0.85 + r() * 0.3;
      let at: [number, number] = [0, 0];
      arch.forEach(([len, width, angle], n) => {
        at = pinna(frond, len * k, width * k, tones[n]!, at[0], at[1], angle);
      });
    }
    // Young fronds, still upright, in the heart of the rosette.
    for (let i = 0; i < 3; i++) {
      const frond = group(g, 0, 0, 0);
      frond.rotation.y = i * 2.09 + 0.5 + r() * 0.3;
      const at = pinna(frond, 0.4, 0.14, tones[2], 0, 0, 1.4);
      pinna(frond, 0.3, 0.12, tones[3], at[0], at[1], 1.05);
    }
  },

  lilypads(g, _parts, prop) {
    const r = rng(seedOf(prop));
    const greens = [0x4f8f4a, 0x5ea551, 0x437f47];
    const pads: Array<[number, number, number]> = [[0, 0, 0.34], [0.58, 0.3, 0.25], [-0.52, 0.36, 0.22], [0.26, -0.54, 0.27], [-0.44, -0.36, 0.19]];
    pads.forEach(([x, z, s], i) => lilypad(g, s, greens[i % 3]!, x, 0.05 + (i % 3) * 0.005, z, r() * 6.28));
    // The flower, on the biggest pad.
    cyl(g, 0.13, 0.05, 0.05, 0xeeb8cc, -0.06, 0.07, 0.05, 6).castShadow = false;
    cyl(g, 0.08, 0.04, 0.05, 0xf8eef0, -0.06, 0.105, 0.05, 6).rotation.y = 0.5;
    ball(g, 0.035, 0xf2c63a, -0.06, 0.165, 0.05);
  },

  boardwalk(g) {
    const tones = [0xa5794a, 0x96693e, 0xb08552, 0x8a6038];
    // Two beams on short stilts, and the planks across them.
    box(g, 2.2, 0.04, 0.09, WOOD_DARK, 0, 0, -0.38);
    box(g, 2.2, 0.04, 0.09, WOOD_DARK, 0, 0, 0.38);
    for (const x of [-1, 0, 1]) {
      cyl(g, 0.06, 0.07, 0.1, BARK_DARK, x, 0, -0.56, 6);
      cyl(g, 0.06, 0.07, 0.1, BARK_DARK, x, 0, 0.56, 6);
    }
    for (let i = 0; i < 8; i++) {
      const askew = i === 5;
      const plank = box(g, 0.25, 0.04, askew ? 1.14 : 1.1 - (i % 3) * 0.02, tones[(i * 3 + (i >> 1)) % 4]!, -0.9625 + i * 0.275, askew ? 0.045 : 0.04, askew ? 0.03 : 0);
      if (askew) plank.rotation.y = 0.09;
    }
  },

  boat(g) {
    const paint = 0xa8483a;
    box(g, 1.5, 0.06, 0.62, WOOD_DARK, -0.1, 0.02, 0);
    cyl(g, 0.36, 0.36, 0.06, WOOD_DARK, 0.84, 0.02, 0, 3).rotation.y = Math.PI / 2;
    taperBoard(g, 0.06, 0.38, 0.86, 0.62, WOOD_DARK, -0.85, 0.04, 0);
    for (const s of [-1, 1]) {
      // The sides lean outward; the two bow boards meet at the stem.
      box(g, 1.5, 0.4, 0.06, WOOD, -0.1, 0.04, s * 0.36).rotation.x = s * 0.28;
      const bow = box(g, 0.76, 0.4, 0.06, WOOD, 0.975, 0.04, s * 0.18);
      bow.rotation.order = 'YXZ';
      bow.rotation.set(s * 0.28, s * 0.506, 0);
      box(g, 1.54, 0.05, 0.09, paint, -0.1, 0.41, s * 0.42);
      box(g, 0.8, 0.05, 0.09, paint, 1.0, 0.414 + s * 0.003, s * 0.225).rotation.y = s * 0.506;
      // An oar, shipped: the handle by the stern seat, the blade over the bow.
      const oar = group(g, -0.6, 0.35, s * 0.15);
      oar.rotation.set(0, s * -0.04, 0.1 + (s + 1) * 0.012);
      rod(oar, 0.024, 0.024, 1.55, STRAW_DARK, 0.775, 0, 0, 5).rotation.z = Math.PI / 2;
      box(oar, 0.4, 0.025, 0.13, STRAW_DARK, 1.72, -0.012, 0);
    }
    box(g, 0.08, 0.52, 0.08, WOOD_DARK, 1.3, 0.04, 0).rotation.z = -0.25;
    box(g, 0.2, 0.05, 0.74, WOOD_LIGHT, -0.15, 0.26, 0);
    box(g, 0.24, 0.05, 0.72, WOOD_LIGHT, -0.68, 0.26, 0);
  },

  fence(g) {
    // Posts 0.8 apart, so that sections set end to end keep the same rhythm.
    for (const x of [-0.8, 0, 0.8]) {
      box(g, 0.13, 0.95, 0.13, WOOD_DARK, x, 0, 0).rotation.y = x * 0.2;
      cone(g, 0.1, 0.1, WOOD_DARK, x, 0.95, 0, 4).rotation.y = Math.PI / 4 + x * 0.2;
    }
    box(g, 2.38, 0.1, 0.05, WOOD, 0, 0.66, 0.085).rotation.z = 0.012;
    box(g, 2.38, 0.1, 0.05, WOOD_LIGHT, 0, 0.3, 0.085).rotation.z = -0.014;
    tuft(g, -0.72, 0.14, 1.2, MOSS);
    tuft(g, 0.9, -0.12, 1.1, MOSS_LIGHT);
  },

  hedge(g, _parts, prop) {
    const r = rng(seedOf(prop));
    const leaves = [0x3f7a3d, 0x4c8f45, 0x5ea551] as const;
    box(g, 1.8, 0.12, 0.3, BARK_DARK, 0, 0, 0);
    box(g, 2, 0.62, 0.62, leaves[0], 0, 0.08, 0);
    box(g, 1.92, 0.2, 0.5, leaves[1], 0, 0.7, 0);
    // Clipped, but never quite flat: leafy bumps on the top and the sides.
    for (let i = 0; i < 5; i++) ball(g, 0.17 + r() * 0.05, leaves[1 + (i % 2)]!, -0.8 + i * 0.4 + (r() - 0.5) * 0.12, 0.84 + r() * 0.03, (r() - 0.5) * 0.2).scale.y = 0.5;
    for (let i = 0; i < 4; i++) {
      const side = i % 2 ? 1 : -1;
      ball(g, 0.2, leaves[1], -0.7 + i * 0.47 + r() * 0.1, 0.3 + r() * 0.25, side * 0.3).scale.z = 0.4;
    }
    const blooms = [0xf4efe2, 0xe58fb0, 0xf4efe2, 0xf2d24a];
    for (let i = 0; i < 8; i++) {
      const x = -0.85 + i * 0.24 + r() * 0.1;
      const spot = i % 3;
      if (spot === 0) ball(g, 0.065, blooms[i % 4]!, x, 0.93, (r() - 0.5) * 0.3);
      else ball(g, 0.065, blooms[i % 4]!, x, 0.25 + r() * 0.4, spot === 1 ? 0.33 : -0.33);
    }
  },

  haystack(g) {
    cyl(g, 0.92, 0.96, 0.03, STRAW_DARK, 0, 0, 0, 9).castShadow = false;
    cyl(g, 0.72, 0.82, 0.5, STRAW, 0, 0, 0, 9);
    cyl(g, 0.5, 0.75, 0.42, STRAW_DARK, 0, 0.5, 0, 9).rotation.y = 0.3;
    cyl(g, 0.16, 0.53, 0.3, STRAW_LIGHT, 0, 0.92, 0, 9);
    cone(g, 0.17, 0.14, STRAW, 0, 1.2, 0, 6);
    // Loose straws sticking out.
    for (const [a, y, d] of [[0.4, 0.5, 0.74], [2.2, 0.5, 0.74], [3.6, 0.92, 0.52], [5.1, 0.5, 0.74], [1.3, 0.92, 0.52]] as const) {
      const straw = box(g, 0.3, 0.03, 0.04, STRAW_LIGHT, Math.cos(a) * d, y - 0.02, Math.sin(a) * d);
      straw.rotation.set(0, -a, 0.5);
    }
    // The pitchfork, stuck in near the top.
    const fork = group(g, 0.4, 0.92, 0.34);
    fork.rotation.set(0.35, 0, -0.55);
    cyl(fork, 0.025, 0.025, 1.05, WOOD, 0, 0.04, 0, 5);
    cyl(fork, 0.035, 0.035, 0.1, IRON, 0, 0, 0, 5);
    box(fork, 0.3, 0.035, 0.035, IRON, 0, -0.025, 0);
    for (const x of [-0.13, 0, 0.13]) box(fork, 0.03, 0.3, 0.03, IRON, x, -0.32, 0);
  },

  wheat(g, parts, prop) {
    const r = rng(seedOf(prop));
    box(g, 1.6, 0.04, 1.6, 0x8f7a48, 0, 0, 0).castShadow = false;
    // Four stands, each swaying a little after the one before, like wind crossing the field.
    for (let q = 0; q < 4; q++) {
      const qx = q % 2 ? 0.4 : -0.4;
      const qz = q < 2 ? -0.4 : 0.4;
      const stand = group(g, qx, 0, qz);
      stand.userData.sway = 0.05;
      stand.userData.phase = (prop.at[0] + qx) * 0.9 + (prop.at[1] + qz) * 0.5;
      for (let i = 0; i < 6; i++) {
        const x = -0.26 + (i % 3) * 0.26 + (r() - 0.5) * 0.12;
        const z = (i < 3 ? -0.2 : 0.2) + (r() - 0.5) * 0.14;
        const h = 0.6 + r() * 0.16;
        cyl(stand, 0.028, 0.034, h, 0xb8a04a, x, 0, z, 4).castShadow = false;
        const head = cyl(stand, 0.04, 0.075, 0.28, i % 2 ? 0xe0b03a : 0xd4a02e, x + 0.03, h - 0.05, z, 5);
        head.rotation.z = -0.2 - r() * 0.25;
      }
      parts.sway.push(stand);
    }
  },

  scarecrow(g) {
    const shirt = 0x5f7f9a;
    const sack = 0xd6c49a;
    const hat = 0x5a4632;
    const dark = 0x2a2422;
    cyl(g, 0.05, 0.065, 1.75, WOOD_DARK, 0, 0, 0, 5);
    rod(g, 0.04, 0.04, 1.7, WOOD_DARK, 0, 1.2, 0, 5).rotation.z = Math.PI / 2 + 0.05;
    // The shirt, a rope round the middle, a patch.
    box(g, 0.52, 0.64, 0.3, shirt, 0, 0.72, 0);
    box(g, 0.56, 0.05, 0.34, 0x8a6a3c, 0, 0.84, 0);
    box(g, 0.15, 0.15, 0.02, 0xb8894a, 0.1, 1.0, 0.155).rotation.z = 0.2;
    for (const s of [-1, 1]) {
      box(g, 0.5, 0.2, 0.22, shade(shirt, 0.9), s * 0.48, 1.1 + s * 0.02, 0).rotation.z = s * 0.05;
      // Straw at the cuffs.
      spike(g, 0.09, 0.26, STRAW, s * 0.82, 1.2 + s * 0.035, 0).rotation.z = -s * (Math.PI / 2);
      spike(g, 0.07, 0.22, STRAW_LIGHT, s * 0.8, 1.13 + s * 0.035, 0.05).rotation.z = -s * (Math.PI / 2 + 0.5);
    }
    // Straw at the hem and the neck.
    for (const x of [-0.16, 0, 0.16]) cone(g, 0.1, 0.24, x ? STRAW : STRAW_LIGHT, x, 0.5, 0, 4).rotation.x = Math.PI;
    cyl(g, 0.17, 0.1, 0.08, STRAW, 0, 1.34, 0, 6);
    ball(g, 0.25, sack, 0, 1.62, 0).scale.y = 1.05;
    box(g, 0.055, 0.07, 0.02, dark, -0.09, 1.61, 0.235);
    box(g, 0.055, 0.07, 0.02, dark, 0.09, 1.61, 0.235);
    box(g, 0.17, 0.03, 0.02, dark, 0, 1.5, 0.225);
    // The floppy hat.
    const top = group(g, 0, 1.79, 0);
    top.rotation.set(0.1, 0, 0.13);
    cyl(top, 0.42, 0.46, 0.04, hat, 0, 0, 0, 8);
    cyl(top, 0.17, 0.25, 0.2, hat, 0, 0.04, 0, 7);
    cyl(top, 0.255, 0.26, 0.05, 0xa8483a, 0, 0.04, 0, 7);
    spike(top, 0.17, 0.32, shade(hat, 1.12), 0.08, 0.34, 0, 6).rotation.z = -0.7;
  },

  'standing-stone'(g, _parts, prop) {
    const glow = hex(prop.color, 0x9fd8ff);
    const turn = Math.PI / 6;
    // A six-sided slab, flattened front to back, with one face looking at +z. It leans.
    const slab = group(g, 0, -0.06, 0);
    slab.rotation.set(-0.05, 0, 0.07);
    slab.scale.z = 0.62;
    cyl(slab, 0.44, 0.52, 1, STONE_DARK, 0, 0, 0, 6).rotation.y = turn;
    cyl(slab, 0.36, 0.44, 0.95, STONE, 0, 1, 0, 6).rotation.y = turn;
    cyl(slab, 0.2, 0.36, 0.75, 0x9a97a2, 0, 1.95, 0, 6).rotation.y = turn;
    // The rune, carved on the middle block and following the slope of its face.
    const face = group(slab, 0, 1.475, 0.866 * 0.4 + 0.012);
    face.rotation.x = -Math.atan((0.866 * 0.08) / 0.95);
    box(face, 0.06, 0.64, 0.02, glow, -0.03, -0.32, 0, true);
    box(face, 0.06, 0.24, 0.02, glow, 0.05, 0.1, 0, true).rotation.z = 0.72;
    box(face, 0.06, 0.24, 0.02, glow, 0.05, -0.06, 0, true).rotation.z = -0.72;
    box(face, 0.07, 0.07, 0.02, glow, 0.1, -0.27, 0, true).rotation.z = Math.PI / 4;
    // Moss and rubble at the foot.
    ball(slab, 0.2, MOSS, -0.28, 0.2, 0.3).scale.y = 0.6;
    ball(g, 0.2, STONE_DARK, 0.5, 0.08, 0.16).scale.y = 0.6;
    ball(g, 0.14, STONE, -0.46, 0.06, 0.2).scale.y = 0.6;
    ball(g, 0.22, MOSS, -0.2, 0.03, -0.26).scale.y = 0.4;
    tuft(g, 0.3, 0.36, 1.2, MOSS_LIGHT);
  },

  hut(g) {
    const daub = 0xb89f78;
    const wattle = 0x7a5a38;
    const thatch = 0xc9a652;
    const turn = Math.PI / 10;
    // Ten-sided wall with one face at +z, for the doorway.
    cyl(g, 0.97, 1.03, 1.2, daub, 0, 0, 0, 10).rotation.y = turn;
    for (const y of [0.28, 0.6, 0.92]) cyl(g, 1.05 - y * 0.05, 1.05 - y * 0.05, 0.05, wattle, 0, y, 0, 10).rotation.y = turn;
    for (let k = 0; k < 10; k++) {
      const a = turn + (k * Math.PI) / 5;
      box(g, 0.07, 1.2, 0.07, WOOD_DARK, Math.sin(a) * 1.02, 0, Math.cos(a) * 1.02).rotation.y = a;
    }
    box(g, 0.5, 0.95, 0.12, 0x1a1412, 0, 0, 0.96);
    box(g, 0.74, 0.1, 0.14, WOOD_DARK, 0, 0.95, 0.96);
    box(g, 0.7, 0.04, 0.3, STONE, 0, 0, 1.16);
    // The thatch, in two layers, tied at the top.
    cyl(g, 1.36, 1.3, 0.08, shade(thatch, 0.72), 0, 1.04, 0, 10);
    cyl(g, 0.7, 1.38, 0.75, STRAW_DARK, 0, 1.1, 0, 10);
    cyl(g, 0.12, 0.78, 0.82, thatch, 0, 1.78, 0, 10).rotation.y = turn;
    cyl(g, 0.1, 0.15, 0.14, wattle, 0, 2.56, 0, 6);
    cone(g, 0.09, 0.2, STRAW_LIGHT, 0, 2.68, 0, 5);
  },
} satisfies Record<string, Builder>;
