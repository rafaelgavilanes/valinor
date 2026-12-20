import { ExtrudeGeometry, Mesh, Shape, Vector3 } from 'three';
import { ball, box, cone, cyl, flame, group, hex, lumeLight, mat, rng, shade, type Builder, type Parent } from './build';

/**
 * Caves, ruins, graves and the camps of those who live in them.
 * Each builder draws around the origin of the group it receives; the stage places, turns and scales it.
 */

const WOOD = 0x8a5a36;
const WOOD_DARK = 0x6a452a;
const STONE = 0x8d8a94;
const STONE_DARK = 0x6e6b76;
const MARBLE = 0xbfb7a6;
const BONE = 0xe8e2d0;
const EARTH = 0x6b4a32;
const GRASS = 0x5ea551;
const SILK = 0xe4e1d6;
const IRON = 0x4a4a52;
const STEEL = 0xc9ccd4;
const GOLD = 0xd9b04a;
const ROCK = 0x5f5b68;
const ROCK_DARK = 0x4d4a56;
const HIDE = 0xdcc9a0;

type Point = readonly [number, number, number];

const ALONG_X = new Vector3(1, 0, 0);

/** A thin square bar from one point to another: threads, twigs, chains, handles. */
function rod(p: Parent, thick: number, color: number, a: Point, b: Point, glow = false): Mesh {
  const way = new Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const bar = box(p, way.length(), thick, thick, color, 0, 0, 0, glow);
  bar.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
  bar.quaternion.setFromUnitVectors(ALONG_X, way.normalize());
  return bar;
}

/** A skull looking toward +z: cranium, jaw and two dark sockets. */
function skull(p: Parent, x: number, y: number, z: number, size: number): void {
  const r = 0.15 * size;
  ball(p, r, BONE, x, y, z);
  box(p, r * 1.1, r * 0.7, r * 1.0, 0xd6cfba, x, y - r * 1.35, z + r * 0.3);
  box(p, r * 0.45, r * 0.42, r * 0.3, 0x241d1a, x - r * 0.42, y - r * 0.3, z + r * 0.86);
  box(p, r * 0.45, r * 0.42, r * 0.3, 0x241d1a, x + r * 0.42, y - r * 0.3, z + r * 0.86);
}

/** A flat-topped block with any outline: `outline` is a list of [x, z] corners, `h` its height, standing on `y`. */
function prism(p: Parent, outline: ReadonlyArray<readonly [number, number]>, h: number, color: number, x: number, y: number, z: number): Mesh {
  const shape = new Shape();
  outline.forEach(([px, pz], i) => (i === 0 ? shape.moveTo(px, -pz) : shape.lineTo(px, -pz)));
  shape.closePath();
  const geo = new ExtrudeGeometry(shape, { depth: h, bevelEnabled: false });
  geo.rotateX(-Math.PI / 2);
  const mesh = new Mesh(geo, mat(color));
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  p.add(mesh);
  return mesh;
}

export const DEEP_PIECES = {
  tombstone(g, parts) {
    box(g, 0.84, 0.1, 0.36, STONE_DARK, 0, 0, 0);
    const slab = group(g, 0, 0.06, 0);
    slab.rotation.z = 0.09;
    slab.rotation.x = -0.08;
    box(slab, 0.62, 0.66, 0.16, STONE, 0, 0, 0);
    const top = cyl(slab, 0.31, 0.31, 0.15, STONE, 0, 0, 0, 12);
    top.rotation.x = Math.PI / 2;
    top.position.y = 0.66;
    box(slab, 0.08, 0.3, 0.02, STONE_DARK, 0, 0.5, 0.082);
    box(slab, 0.24, 0.08, 0.02, STONE_DARK, 0, 0.64, 0.082);
    box(slab, 0.4, 0.05, 0.02, STONE_DARK, 0, 0.3, 0.082);
    box(slab, 0.3, 0.05, 0.02, STONE_DARK, 0, 0.2, 0.082);
    ball(g, 0.12, 0x6f8a4a, -0.26, 0.1, 0.12).scale.y = 0.5;
    const tuft = group(g, 0.3, 0, 0.24);
    cone(tuft, 0.07, 0.42, GRASS, 0, 0, 0, 4);
    cone(tuft, 0.06, 0.3, 0x4c8f45, 0.12, 0, 0.04, 4).rotation.z = -0.3;
    cone(tuft, 0.06, 0.34, 0x6fb35a, -0.1, 0, 0.06, 4).rotation.z = 0.3;
    cone(tuft, 0.05, 0.24, GRASS, 0.02, 0, 0.14, 4).rotation.x = 0.3;
    tuft.userData.sway = 0.06;
    tuft.userData.phase = 1.3;
    parts.sway.push(tuft);
  },

  grave(g) {
    const mound = ball(g, 1, EARTH, 0, 0.02, 0.05);
    mound.scale.set(0.42, 0.26, 0.92);
    const top = ball(g, 1, 0x7a5638, 0.03, 0.1, 0.1);
    top.scale.set(0.3, 0.2, 0.7);
    const tones = [STONE, STONE_DARK, 0x9a97a1];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + 0.26;
      const stone = ball(g, 0.11 + (i % 3) * 0.015, tones[i % 3]!, Math.sin(a) * 0.5, 0.05, 0.05 + Math.cos(a) * 1.0);
      stone.scale.y = 0.7;
    }
    const cross = group(g, 0, 0, -1.02);
    cross.rotation.z = -0.07;
    box(cross, 0.1, 0.85, 0.08, WOOD_DARK, 0, 0, 0);
    box(cross, 0.5, 0.1, 0.08, WOOD, 0, 0.52, 0.01);
    box(cross, 0.14, 0.03, 0.1, 0xc9b98a, 0, 0.5, 0.01).rotation.z = 0.5;
    cone(g, 0.04, 0.2, GRASS, 0.3, 0.02, 0.9, 4);
    ball(g, 0.06, 0xe9e1cb, 0.3, 0.24, 0.9);
    cone(g, 0.04, 0.14, GRASS, 0.2, 0.02, 1.0, 4);
    ball(g, 0.05, 0xd9b04a, 0.2, 0.18, 1.0);
  },

  obelisk(g, _parts, prop) {
    const glyph = hex(prop.color, 0xf2dc9a);
    box(g, 1.0, 0.22, 1.0, STONE_DARK, 0, 0, 0);
    box(g, 0.78, 0.18, 0.78, STONE, 0, 0.22, 0);
    // A four-sided shaft: a "cylinder" of four sides turned to face the axes.
    const shaft = cyl(g, 0.2, 0.36, 2.3, 0x9a97a1, 0, 0.4, 0, 4);
    shaft.rotation.y = Math.PI / 4;
    const tip = cone(g, 0.2, 0.3, STONE_DARK, 0, 2.7, 0, 4);
    tip.rotation.y = Math.PI / 4;
    /** How wide the shaft is (corner to axis) at a height. */
    const wide = (y: number): number => 0.36 - ((y - 0.4) * 0.16) / 2.3;
    const band = cyl(g, wide(1.6) + 0.012, wide(1.3) + 0.012, 0.3, shade(glyph, 0.9), 0, 1.3, 0, 4, true);
    band.rotation.y = Math.PI / 4;
    for (const y of [1.24, 1.59]) {
      const edge = cyl(g, wide(y + 0.07) + 0.03, wide(y) + 0.03, 0.07, STONE_DARK, 0, y, 0, 4);
      edge.rotation.y = Math.PI / 4;
    }
    // Carved signs: dark notches on the glowing band, on all four faces.
    for (let side = 0; side < 4; side++) {
      const face = group(g, 0, 1.36, 0);
      face.rotation.y = (side * Math.PI) / 2;
      box(face, 0.05, 0.16, 0.03, STONE_DARK, -0.11, 0, 0.212);
      box(face, 0.1, 0.05, 0.03, STONE_DARK, 0.02, 0.1, 0.212);
      box(face, 0.05, 0.1, 0.03, STONE_DARK, 0.12, 0, 0.212);
    }
  },

  'broken-pillar'(g) {
    const joint = 0x8f8a80;
    box(g, 0.86, 0.16, 0.86, 0xa8a195, -0.3, 0, -0.2);
    cyl(g, 0.36, 0.4, 0.14, MARBLE, -0.3, 0.16, -0.2, 10);
    cyl(g, 0.28, 0.3, 0.42, MARBLE, -0.3, 0.3, -0.2, 10);
    cyl(g, 0.3, 0.3, 0.04, joint, -0.3, 0.72, -0.2, 10);
    cyl(g, 0.28, 0.28, 0.36, 0xcfc8b8, -0.3, 0.76, -0.2, 10);
    // The break: a chipped stub and a splinter standing above it.
    cyl(g, 0.12, 0.27, 0.2, MARBLE, -0.36, 1.12, -0.24, 7);
    cone(g, 0.1, 0.32, 0xcfc8b8, -0.46, 1.14, -0.3, 4);
    // The fallen drum lies beside it, with its capital.
    const fallen = group(g, 0.55, 0.28, 0.3);
    fallen.rotation.y = 0.45;
    const lie = (r: number, len: number, color: number, x: number): void => {
      const part = cyl(fallen, r, r, len, color, x, 0, 0, 10);
      part.rotation.z = Math.PI / 2;
      part.position.y = 0;
    };
    lie(0.28, 0.6, MARBLE, 0);
    lie(0.3, 0.04, joint, -0.1);
    lie(0.34, 0.1, 0xa8a195, 0.34);
    lie(0.2, 0.02, joint, 0.395);
    box(g, 0.24, 0.16, 0.2, 0xa8a195, -0.1, 0, 0.7).rotation.y = 0.5;
    box(g, 0.14, 0.1, 0.16, MARBLE, -0.75, 0, 0.5).rotation.y = 1.1;
  },

  rubble(g) {
    const blocks: Array<[number, number, number, number, number, number, number, number]> = [
      // w, h, d, x, y, z, turn, tone
      [0.7, 0.4, 0.55, -0.25, 0, -0.15, 0.3, 0],
      [0.55, 0.34, 0.5, 0.4, 0, -0.25, -0.4, 1],
      [0.5, 0.3, 0.45, 0.2, 0, 0.35, 0.9, 2],
      [0.34, 0.22, 0.3, -0.5, 0, 0.4, 0.2, 1],
      [0.5, 0.3, 0.4, 0.05, 0.34, -0.15, -0.7, 2],
      [0.3, 0.2, 0.26, 0.72, 0, 0.3, 0.6, 0],
      [0.3, 0.22, 0.3, -0.1, 0.62, -0.18, 0.4, 0],
      [0.2, 0.14, 0.2, -0.15, 0, 0.72, 1.2, 2],
      [0.18, 0.12, 0.16, 0.5, 0, 0.7, 0.3, 1],
    ];
    const tones = [STONE, STONE_DARK, 0x9a97a1];
    for (const [w, h, d, x, y, z, turn, tone] of blocks) {
      const block = box(g, w, h, d, tones[tone]!, x, y === 0 ? -0.03 : y, z);
      block.rotation.y = turn;
      block.rotation.z = (turn - 0.3) * 0.18;
    }
    // One block still shows that it was dressed stone once.
    const slab = box(g, 0.75, 0.12, 0.3, 0xa8a5ae, -0.55, 0.22, -0.35);
    slab.rotation.set(0.1, 0.5, 0.5);
    ball(g, 0.1, STONE_DARK, 0.75, 0.06, -0.55).scale.y = 0.6;
  },

  web(g) {
    const cy = 1.2;
    const reach = 0.9;
    const z = 0;
    // The two anchor threads, floor to ceiling, and the frame between them.
    rod(g, 0.035, SILK, [-0.92, 0, z], [-1.0, 2.5, z]);
    rod(g, 0.035, SILK, [0.92, 0, z], [1.0, 2.5, z]);
    rod(g, 0.028, SILK, [-0.93, cy + reach, z], [0.93, cy + reach, z]);
    rod(g, 0.028, SILK, [-0.93, cy - reach, z], [0.93, cy - reach, z]);
    // Radial threads, from one side of the frame to the other through the centre.
    rod(g, 0.024, SILK, [-0.93, cy, z], [0.93, cy, z]);
    rod(g, 0.025, SILK, [0, cy - reach, z], [0, cy + reach, z]);
    rod(g, 0.026, SILK, [-0.93, cy - reach, z], [0.93, cy + reach, z]);
    rod(g, 0.027, SILK, [-0.93, cy + reach, z], [0.93, cy - reach, z]);
    // Ring threads: eight-sided rings that sag a little toward the centre between the radial ones.
    const spokes: Array<[number, number]> = [];
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      const far = i % 2 === 0 ? reach : reach * 1.0;
      spokes.push([Math.cos(a) * far, Math.sin(a) * far]);
    }
    for (const f of [0.3, 0.58, 0.86]) {
      for (let i = 0; i < 8; i++) {
        const [ax, ay] = spokes[i]!;
        const [bx, by] = spokes[(i + 1) % 8]!;
        rod(g, 0.022, SILK, [ax * f, cy + ay * f, z], [bx * f, cy + by * f, z]);
      }
    }
    // Its maker waits near the middle.
    ball(g, 0.1, 0x2a2430, 0.16, cy + 0.2, 0.06).scale.set(1, 1.2, 0.7);
    ball(g, 0.06, 0x3a3340, 0.16, cy + 0.06, 0.06);
  },

  cocoon(g, parts) {
    const hang = group(g, 0, 0, 0);
    const body = ball(hang, 1, SILK, 0, 0.82, 0);
    body.scale.set(0.3, 0.56, 0.28);
    ball(hang, 0.2, SILK, 0, 1.36, 0);
    for (const [y, r, tilt] of [[0.6, 0.27, 0.25], [0.86, 0.31, -0.3], [1.12, 0.26, 0.22]] as const) {
      const wrap = cyl(hang, r, r, 0.06, 0xb5b0a0, 0, y, 0, 8);
      wrap.rotation.z = tilt;
    }
    // Something of the victim still shows.
    box(hang, 0.12, 0.1, 0.22, 0x4a3524, 0.06, 0.24, 0.1).rotation.x = 0.5;
    hang.userData.sway = 0.025;
    hang.userData.phase = 2.1;
    parts.sway.push(hang);
    // The threads that hold it off the ground.
    for (const [x, zz] of [[0.6, 0.3], [-0.55, 0.35], [0.4, -0.5], [-0.45, -0.4], [0.05, 0.65]] as const) {
      rod(g, 0.03, 0xc4bfb0, [x, 0, zz], [x * 0.25, 0.5, zz * 0.25]);
    }
  },

  nest(g) {
    cyl(g, 0.78, 0.66, 0.24, 0x5a3f28, 0, 0, 0, 9);
    cyl(g, 0.7, 0.8, 0.14, WOOD_DARK, 0, 0.2, 0, 9);
    cyl(g, 0.52, 0.52, 0.03, 0x3d2a1b, 0, 0.325, 0, 9);
    // Twigs and bones woven into the rim.
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + 0.2;
      const b = a + 1.15;
      const lift = 0.2 + (i % 3) * 0.07;
      const color = i % 4 === 1 ? BONE : i % 2 === 0 ? WOOD : 0x4f3723;
      rod(g, i % 4 === 1 ? 0.06 : 0.05, color, [Math.cos(a) * 0.78, lift, Math.sin(a) * 0.78], [Math.cos(b) * 0.82, lift + 0.16, Math.sin(b) * 0.82]);
    }
    ball(g, 0.12, BONE, 0.62, 0.42, 0.5);
    box(g, 0.1, 0.07, 0.08, BONE, 0.64, 0.3, 0.58);
    // Three eggs.
    const eggs: Array<[number, number, number, number]> = [[-0.14, -0.1, 0.19, 0xe9e3c8], [0.2, 0.02, 0.17, 0xd9d3b4], [-0.02, 0.24, 0.18, 0xe9e3c8]];
    for (const [x, zz, r, color] of eggs) ball(g, r, color, x, 0.34 + r * 0.9, zz).scale.y = 1.3;
    ball(g, 0.035, 0x8a7a5a, 0.24, 0.52, 0.14);
    ball(g, 0.035, 0x8a7a5a, -0.2, 0.56, 0.0);
  },

  crystal(g, parts, prop) {
    const color = hex(prop.color, 0x5fd8e8);
    ball(g, 0.4, ROCK, -0.05, 0.08, 0).scale.y = 0.5;
    ball(g, 0.26, ROCK_DARK, 0.4, 0.06, 0.22).scale.y = 0.5;
    ball(g, 0.2, ROCK, -0.42, 0.05, 0.26).scale.y = 0.5;
    const shards: Array<[number, number, number, number, number, number, number]> = [
      // x, z, height, radius, lean sideways, lean forward, tone
      [0, -0.06, 1.15, 0.17, 0.05, 0, 1],
      [0.26, 0.1, 0.8, 0.13, -0.42, 0.1, 0.8],
      [-0.26, 0.08, 0.7, 0.12, 0.45, 0.15, 1.15],
      [0.06, 0.3, 0.5, 0.1, -0.1, 0.55, 0.9],
      [-0.1, -0.3, 0.62, 0.1, 0.2, -0.45, 0.72],
      [0.42, -0.16, 0.4, 0.08, -0.7, -0.2, 1.1],
    ];
    for (const [x, z, h, r, side, forward, tone] of shards) {
      const shard = group(g, x, 0.06, z);
      shard.rotation.z = side;
      shard.rotation.x = forward;
      cyl(shard, r * 0.85, r, h * 0.72, shade(color, tone), 0, 0, 0, 5, true);
      cone(shard, r * 0.85, h * 0.28, shade(color, tone * 1.3), 0, h * 0.72, 0, 5, true);
    }
    lumeLight(g, parts, 0, 0.9, 0.3, 2);
  },

  'ore-vein'(g, _parts, prop) {
    const ore = hex(prop.color, GOLD);
    cyl(g, 0.34, 0.62, 1.0, ROCK, -0.1, 0, -0.1, 6);
    cyl(g, 0.22, 0.42, 0.62, ROCK_DARK, 0.44, 0, 0.1, 5);
    cyl(g, 0.18, 0.36, 0.4, 0x6c6875, -0.5, 0, 0.28, 5);
    ball(g, 0.15, ROCK_DARK, -0.15, 0.06, 0.62).scale.y = 0.6;
    const nuggets: Array<[number, number, number, number]> = [
      [-0.1, 0.56, 0.32, 0.1],
      [0.2, 0.36, 0.3, 0.08],
      [0.27, 0.72, -0.02, 0.09],
      [-0.02, 0.99, -0.06, 0.1],
      [-0.3, 0.8, 0.14, 0.07],
      [0.5, 0.6, 0.16, 0.09],
      [0.7, 0.26, 0.22, 0.07],
      [-0.5, 0.39, 0.34, 0.08],
    ];
    nuggets.forEach(([x, y, z, r], i) => {
      box(g, r * 1.6, r * 1.6, r * 1.6, shade(ore, i % 2 ? 1.15 : 0.95), x, y - r * 0.8, z).rotation.set(0.6, 0.5 + i, 0.3);
    });
    // The pickaxe somebody left leaning on it.
    const top: Point = [0.12, 0.88, 0.36];
    rod(g, 0.055, WOOD, [0.3, 0.02, 0.92], top);
    rod(g, 0.07, IRON, top, [-0.2, 0.8, 0.42]);
    rod(g, 0.07, IRON, top, [0.44, 0.8, 0.42]);
    box(g, 0.12, 0.1, 0.1, IRON, top[0], top[1] - 0.05, top[2]);
  },

  minecart(g) {
    for (const x of [-0.36, 0.36]) {
      for (const z of [-0.4, 0.4]) {
        const wheel = cyl(g, 0.17, 0.17, 0.08, IRON, x, 0, z, 8);
        wheel.rotation.x = Math.PI / 2;
        wheel.position.y = 0.17;
        const hub = cyl(g, 0.06, 0.06, 0.11, 0x77777f, x, 0, z, 6);
        hub.rotation.x = Math.PI / 2;
        hub.position.y = 0.17;
      }
      rod(g, 0.06, IRON, [x, 0.17, -0.4], [x, 0.17, 0.4]);
    }
    box(g, 1.06, 0.08, 0.56, WOOD_DARK, 0, 0.26, 0);
    box(g, 1.16, 0.5, 0.7, WOOD, 0, 0.34, 0);
    box(g, 1.22, 0.08, 0.76, IRON, 0, 0.8, 0);
    box(g, 0.08, 0.47, 0.74, IRON, -0.34, 0.34, 0);
    box(g, 0.08, 0.47, 0.74, IRON, 0.34, 0.34, 0);
    box(g, 0.14, 0.06, 0.1, IRON, 0.65, 0.3, 0);
    // The load.
    box(g, 1.06, 0.05, 0.6, 0x3d3a44, 0, 0.86, 0);
    ball(g, 0.22, ROCK, -0.25, 0.92, -0.05);
    ball(g, 0.2, ROCK_DARK, 0.15, 0.94, 0.1);
    ball(g, 0.17, 0x6c6875, 0.36, 0.9, -0.12);
    ball(g, 0.15, ROCK, -0.05, 0.9, 0.2);
    box(g, 0.14, 0.14, 0.14, GOLD, -0.12, 1.0, 0.02).rotation.set(0.5, 0.6, 0.2);
    box(g, 0.11, 0.11, 0.11, shade(GOLD, 1.15), 0.3, 0.98, 0.14).rotation.set(0.3, 0.2, 0.6);
    box(g, 0.1, 0.1, 0.1, GOLD, -0.38, 0.95, 0.18).rotation.set(0.6, 1.1, 0.2);
  },

  rails(g) {
    for (let i = 0; i < 6; i++) {
      box(g, 0.2, 0.045, 1.1, i % 2 ? WOOD_DARK : 0x5a3f28, -1 + i * 0.4, 0, 0).castShadow = false;
    }
    for (const z of [-0.4, 0.4]) {
      box(g, 2.4, 0.05, 0.07, 0x6b6b75, 0, 0.045, z).castShadow = false;
    }
  },

  'support-beam'(g, parts) {
    for (const x of [-0.9, 0.9]) {
      box(g, 0.2, 2.4, 0.2, WOOD, x, 0, 0);
      box(g, 0.3, 0.14, 0.3, STONE_DARK, x, 0, 0).rotation.y = 0.3;
      // A brace up to the lintel.
      rod(g, 0.11, WOOD_DARK, [x * 0.93, 1.85, 0], [x * 0.45, 2.42, 0]);
    }
    box(g, 2.2, 0.2, 0.26, WOOD_DARK, 0, 2.4, 0);
    box(g, 0.22, 0.03, 0.28, 0x4f3723, -0.9, 2.6, 0);
    box(g, 0.22, 0.03, 0.28, 0x4f3723, 0.9, 2.6, 0);
    // The lantern hangs from the lintel and swings a little.
    const lantern = group(g, 0.28, 2.4, 0.04);
    box(lantern, 0.03, 0.26, 0.03, IRON, 0, -0.26, 0);
    box(lantern, 0.2, 0.04, 0.2, IRON, 0, -0.3, 0);
    box(lantern, 0.14, 0.2, 0.14, 0xffd98a, 0, -0.5, 0, true);
    box(lantern, 0.2, 0.04, 0.2, IRON, 0, -0.54, 0);
    lantern.userData.sway = 0.05;
    lantern.userData.phase = 0.7;
    parts.sway.push(lantern);
  },

  pit(g) {
    // The hole itself: two unlit discs, the darker one nearer the viewer, so that it reads as depth.
    cyl(g, 0.9, 0.9, 0.02, 0x3a3040, 0, 0.01, 0, 14, true);
    cyl(g, 0.7, 0.7, 0.02, 0x060508, 0.1, 0.016, 0.1, 12, true);
    const tones = [STONE, STONE_DARK, ROCK, 0x9a97a1];
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      const r = 0.13 + ((i * 5) % 4) * 0.02;
      const stone = ball(g, r, tones[i % 4]!, Math.cos(a) * 0.98, 0.03, Math.sin(a) * 0.98);
      stone.scale.set(1, 0.42, 1);
      stone.rotation.y = i;
    }
  },

  spikes(g) {
    box(g, 1.24, 0.05, 1.24, STONE_DARK, 0, 0, 0);
    box(g, 1.08, 0.07, 1.08, 0x34343b, 0, 0, 0);
    for (let i = 0; i < 9; i++) {
      const x = ((i % 3) - 1) * 0.36;
      const z = (Math.floor(i / 3) - 1) * 0.36;
      const h = 0.46 + ((i * 7) % 3) * 0.05;
      cyl(g, 0.1, 0.1, 0.02, 0x17171b, x, 0.07, z, 6);
      cone(g, 0.075, h, 0xb4b7c0, x, 0.08, z, 4);
      if (i === 2 || i === 7) cone(g, 0.03, 0.16, 0x7a2e2e, x, 0.08 + h - 0.15, z, 4);
    }
  },

  drum(g) {
    // The stand: four splayed legs and a ring.
    for (let i = 0; i < 4; i++) {
      const a = Math.PI / 4 + (i * Math.PI) / 2;
      rod(g, 0.09, WOOD_DARK, [Math.cos(a) * 0.6, 0.03, Math.sin(a) * 0.6], [Math.cos(a) * 0.3, 0.5, Math.sin(a) * 0.3]);
    }
    cyl(g, 0.4, 0.42, 0.07, WOOD_DARK, 0, 0.4, 0, 10);
    // The drum: a painted shell, a hoop and a hide laced down to the foot.
    cyl(g, 0.54, 0.43, 0.52, 0x8a3a2e, 0, 0.46, 0, 12);
    cyl(g, 0.57, 0.56, 0.07, WOOD_DARK, 0, 0.94, 0, 12);
    cyl(g, 0.52, 0.52, 0.03, HIDE, 0, 1.0, 0, 12);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const b = a + (Math.PI * 2) / 12;
      const top = i % 2 === 0;
      rod(
        g,
        0.03,
        HIDE,
        [Math.cos(a) * (top ? 0.555 : 0.46), top ? 0.94 : 0.52, Math.sin(a) * (top ? 0.555 : 0.46)],
        [Math.cos(b) * (top ? 0.46 : 0.555), top ? 0.52 : 0.94, Math.sin(b) * (top ? 0.46 : 0.555)],
      );
    }
    // Two sticks left on the hide.
    rod(g, 0.045, 0xc9a070, [-0.34, 1.06, 0.2], [0.3, 1.06, -0.12]);
    ball(g, 0.075, 0x6a452a, 0.32, 1.07, -0.13);
    rod(g, 0.045, 0xc9a070, [-0.1, 1.07, -0.3], [0.16, 1.07, 0.34]);
    ball(g, 0.075, 0x6a452a, 0.17, 1.08, 0.36);
  },

  'spit-roast'(g, parts) {
    cyl(g, 0.5, 0.5, 0.05, 0x2a2422, 0, 0, 0, 8);
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + 0.4;
      ball(g, 0.13 + (i % 2) * 0.03, i % 2 ? STONE_DARK : ROCK, Math.cos(a) * 0.52, 0.08, Math.sin(a) * 0.52).scale.y = 0.7;
    }
    rod(g, 0.1, WOOD_DARK, [-0.3, 0.1, -0.12], [0.3, 0.14, 0.12]);
    rod(g, 0.1, 0x4f3723, [-0.12, 0.12, 0.28], [0.1, 0.16, -0.28]);
    flame(g, parts, 0, 0.1, 0, 0.75, 4);
    // Two forked posts carry the spit.
    for (const x of [-0.74, 0.74]) {
      cyl(g, 0.05, 0.065, 0.82, WOOD_DARK, x, 0, 0, 6);
      rod(g, 0.07, WOOD_DARK, [x, 0.78, 0], [x, 1.0, 0.13]);
      rod(g, 0.07, WOOD_DARK, [x, 0.78, 0], [x, 1.0, -0.13]);
    }
    rod(g, 0.045, IRON, [-0.92, 0.88, 0], [0.96, 0.88, 0]);
    rod(g, 0.045, IRON, [0.94, 0.9, 0], [0.94, 0.66, 0.06]);
    // The roast: a whole small boar, browned on top.
    const roast = ball(g, 0.2, 0xa8572e, -0.02, 0.88, 0);
    roast.scale.set(1.9, 1, 1.1);
    const crust = ball(g, 0.17, 0xc47a3c, -0.02, 0.93, 0);
    crust.scale.set(1.8, 0.9, 1);
    ball(g, 0.13, 0x9a4e2a, 0.4, 0.88, 0);
    for (const [x, z] of [[-0.3, 0.1], [-0.3, -0.1], [0.2, 0.1], [0.2, -0.1]] as const) {
      box(g, 0.07, 0.16, 0.07, 0x8a4526, x, 0.64, z);
    }
  },

  'skull-pole'(g, parts) {
    ball(g, 0.15, STONE_DARK, 0.13, 0.05, 0.08).scale.y = 0.7;
    ball(g, 0.12, STONE, -0.12, 0.04, 0.1).scale.y = 0.7;
    const pole = group(g, 0, 0, 0);
    pole.rotation.z = -0.06;
    cyl(pole, 0.05, 0.07, 2.25, WOOD_DARK, 0, 0, 0, 6);
    rod(pole, 0.07, WOOD, [-0.5, 1.5, 0], [0.5, 1.64, 0]);
    cyl(pole, 0.085, 0.085, 0.12, HIDE, 0, 1.5, 0, 6);
    skull(pole, 0, 2.32, 0.02, 1.1);
    skull(pole, 0.02, 1.08, 0.1, 0.85);
    box(pole, 0.02, 0.22, 0.02, HIDE, -0.42, 1.3, 0);
    skull(pole, -0.42, 1.18, 0.02, 0.8);
    // Feathers at the top and a rag on the arm, both moved by the wind.
    const feathers = group(pole, 0, 2.2, -0.04);
    const quills: Array<[number, number, number]> = [[-0.5, 0.42, 0xb23a2e], [0.55, 0.38, 0x2e8a8a], [-0.95, 0.3, 0xd9b04a]];
    for (const [tilt, len, color] of quills) {
      const quill = group(feathers, 0, 0, 0);
      quill.rotation.z = tilt;
      box(quill, 0.09, len, 0.025, color, 0, 0.1, 0);
    }
    feathers.userData.sway = 0.06;
    feathers.userData.phase = 0.4;
    parts.sway.push(feathers);
    const rag = group(pole, 0.36, 1.6, 0.02);
    box(rag, 0.26, 0.5, 0.03, 0x7a2e2e, 0, -0.5, 0);
    box(rag, 0.1, 0.2, 0.03, 0x7a2e2e, -0.07, -0.68, 0);
    box(rag, 0.26, 0.06, 0.035, shade(0x7a2e2e, 0.7), 0, -0.3, 0);
    rag.userData.sway = 0.07;
    rag.userData.phase = 2.6;
    parts.sway.push(rag);
  },

  idol(g, _parts, prop) {
    const eye = hex(prop.color, 0x7dff6a);
    const body = 0x7a7466;
    const dark = 0x5c574c;
    box(g, 1.0, 0.18, 0.9, dark, 0, 0, 0);
    box(g, 0.72, 0.75, 0.6, body, 0, 0.18, 0);
    box(g, 0.16, 0.5, 0.42, dark, -0.44, 0.3, 0.04);
    box(g, 0.16, 0.5, 0.42, dark, 0.44, 0.3, 0.04);
    box(g, 0.5, 0.16, 0.1, dark, 0, 0.42, 0.33);
    // The head is bigger than the body, with a heavy brow over the eyes.
    box(g, 0.88, 0.62, 0.7, 0x857f70, 0, 0.93, 0.02);
    box(g, 0.94, 0.12, 0.22, dark, 0, 1.38, 0.3);
    box(g, 0.17, 0.13, 0.04, eye, -0.22, 1.23, 0.375, true);
    box(g, 0.17, 0.13, 0.04, eye, 0.22, 1.23, 0.375, true);
    box(g, 0.14, 0.24, 0.12, body, 0, 1.1, 0.4);
    box(g, 0.5, 0.12, 0.04, 0x1d1714, 0, 0.97, 0.375);
    for (const x of [-0.16, 0, 0.16]) box(g, 0.08, 0.07, 0.03, BONE, x, 1.02, 0.39);
    box(g, 0.56, 0.1, 0.5, dark, 0, 1.55, 0);
    cone(g, 0.11, 0.3, dark, -0.34, 1.52, 0, 4).rotation.z = 0.35;
    cone(g, 0.11, 0.3, dark, 0.34, 1.52, 0, 4).rotation.z = -0.35;
    cone(g, 0.09, 0.16, body, 0, 1.64, 0, 4);
    // Offerings at its foot.
    cyl(g, 0.18, 0.1, 0.09, 0xb0694a, -0.22, 0, 0.68, 8);
    ball(g, 0.07, 0xd94a3a, -0.26, 0.12, 0.68);
    ball(g, 0.07, 0xe0a03a, -0.16, 0.12, 0.72);
    cyl(g, 0.04, 0.045, 0.16, BONE, 0.14, 0, 0.62, 6);
    cyl(g, 0.04, 0.045, 0.1, BONE, 0.26, 0, 0.72, 6);
    ball(g, 0.09, BONE, 0.44, 0.08, 0.64);
    cyl(g, 0.06, 0.06, 0.02, GOLD, 0.02, 0, 0.82, 8);
    cyl(g, 0.06, 0.06, 0.02, GOLD, 0.1, 0.02, 0.84, 8);
  },

  cage(g) {
    const bar = 0x3a3d48;
    const half = 0.66;
    box(g, 1.4, 0.08, 1.4, IRON, 0, 0, 0);
    // The roof is a frame, so that what is inside shows from above.
    box(g, 1.4, 0.08, 0.1, IRON, 0, 1.5, -half);
    box(g, 1.4, 0.08, 0.1, IRON, 0, 1.5, half);
    box(g, 0.1, 0.08, 1.22, IRON, -half, 1.5, 0);
    box(g, 0.1, 0.08, 1.22, IRON, half, 1.5, 0);
    box(g, 0.08, 0.06, 1.22, bar, 0, 1.5, 0);
    cyl(g, 0.09, 0.09, 0.1, IRON, 0, 1.56, 0, 6);
    for (const x of [-half, half]) for (const z of [-half, half]) box(g, 0.09, 1.42, 0.09, IRON, x, 0.08, z);
    for (const at of [-0.33, 0, 0.33]) {
      cyl(g, 0.03, 0.03, 1.42, bar, at, 0.08, -half, 5);
      cyl(g, 0.03, 0.03, 1.42, bar, -half, 0.08, at, 5);
      cyl(g, 0.03, 0.03, 1.42, bar, half, 0.08, at, 5);
    }
    cyl(g, 0.03, 0.03, 1.42, bar, -0.36, 0.08, half, 5);
    // The door, on the front, stands ajar.
    const door = group(g, half, 0, half + 0.02);
    door.rotation.y = 0.7;
    box(door, 0.84, 0.06, 0.05, IRON, -0.44, 0.14, 0);
    box(door, 0.84, 0.06, 0.05, IRON, -0.44, 1.36, 0);
    for (const x of [-0.14, -0.44, -0.74]) cyl(door, 0.03, 0.03, 1.2, bar, x, 0.18, 0, 5);
    box(door, 0.1, 0.14, 0.07, 0x77777f, -0.84, 0.7, 0);
    // Whoever was kept here is long gone.
    ball(g, 0.12, BONE, -0.25, 0.19, -0.15);
    box(g, 0.1, 0.07, 0.1, BONE, -0.25, 0.08, -0.07);
    box(g, 0.42, 0.06, 0.06, BONE, 0.15, 0.08, -0.25).rotation.y = 0.5;
    box(g, 0.3, 0.06, 0.06, BONE, 0.1, 0.08, 0.15).rotation.y = -0.8;
  },

  chains(g, parts) {
    box(g, 1.1, 0.24, 0.05, IRON, 0, 2.08, 0.03);
    for (const x of [-0.46, 0, 0.46]) box(g, 0.07, 0.07, 0.03, 0x8a8a94, x, 2.165, 0.055);
    const link = 0x8a8a94;
    const hangs: Array<[number, number, number]> = [[-0.28, 7, 0.9], [0.28, 5, 2.2]];
    for (const [x, links, phase] of hangs) {
      box(g, 0.18, 0.1, 0.04, 0x33333a, x, 2.1, 0.065);
      const chain = group(g, x, 2.12, 0.07);
      for (let i = 0; i < links; i++) {
        if (i % 2 === 0) box(chain, 0.13, 0.2, 0.03, link, 0, -0.18 - i * 0.16, 0);
        else box(chain, 0.045, 0.2, 0.08, shade(link, 0.8), 0, -0.18 - i * 0.16, 0);
      }
      // The shackle: an open iron cuff.
      const y = -0.18 - links * 0.16 - 0.2;
      box(chain, 0.34, 0.07, 0.07, 0x5a5a64, 0, y + 0.26, 0);
      box(chain, 0.07, 0.24, 0.07, 0x5a5a64, -0.135, y + 0.05, 0);
      box(chain, 0.07, 0.24, 0.07, 0x5a5a64, 0.135, y + 0.05, 0);
      box(chain, 0.34, 0.07, 0.07, 0x5a5a64, 0, y, 0);
      chain.userData.sway = 0.02;
      chain.userData.phase = phase;
      parts.sway.push(chain);
    }
  },

  palisade(g, _parts, prop) {
    const r = rng(Math.round(prop.at[0] * 131 + prop.at[1] * 977));
    const tones = [WOOD, WOOD_DARK, 0x7a5232];
    for (let i = 0; i < 8; i++) {
      const h = 1.58 + r() * 0.22;
      const stake = group(g, -1.05 + i * 0.3, 0, (r() - 0.5) * 0.08);
      stake.rotation.z = (r() - 0.5) * 0.1;
      cyl(stake, 0.13, 0.15, h, tones[i % 3]!, 0, 0, 0, 6);
      cone(stake, 0.13, 0.34, 0xc9a070, 0, h, 0, 6);
    }
    // The cross rail on the front, lashed to every other stake.
    box(g, 2.4, 0.12, 0.08, 0x5a3f28, 0, 1.12, 0.18);
    for (const i of [0, 2, 5, 7]) box(g, 0.1, 0.22, 0.07, HIDE, -1.05 + i * 0.3, 1.07, 0.195);
  },

  bedroll(g) {
    const cloth = 0x58705e;
    box(g, 0.82, 0.04, 1.7, 0x8a6a4a, 0, 0, 0);
    box(g, 0.74, 0.07, 1.2, cloth, 0, 0.03, 0.22);
    box(g, 0.75, 0.075, 0.12, 0xc9b98a, 0, 0.03, 0.62);
    box(g, 0.75, 0.075, 0.12, 0xc9b98a, 0, 0.03, 0.2);
    box(g, 0.74, 0.06, 0.2, shade(cloth, 1.25), 0, 0.09, -0.3);
    // The pillow roll at the head.
    const pillow = cyl(g, 0.14, 0.14, 0.62, 0xd8cdb0, 0, 0, -0.66, 8);
    pillow.rotation.z = Math.PI / 2;
    pillow.position.y = 0.17;
    for (const x of [-0.2, 0.2]) {
      const tie = cyl(g, 0.15, 0.15, 0.05, 0x6a452a, x, 0, -0.66, 8);
      tie.rotation.z = Math.PI / 2;
      tie.position.y = 0.17;
    }
    // The pack beside it, with a tin cup.
    const pack = group(g, 0.78, 0, -0.4);
    pack.rotation.y = 0.35;
    box(pack, 0.44, 0.4, 0.34, 0x8a6238, 0, 0, 0);
    box(pack, 0.46, 0.12, 0.36, 0x6a452a, 0, 0.32, 0);
    box(pack, 0.08, 0.3, 0.03, 0x4f3723, 0, 0.14, 0.175);
    box(pack, 0.1, 0.06, 0.04, GOLD, 0, 0.2, 0.18);
    const roll = cyl(pack, 0.1, 0.1, 0.5, 0x9a5a3a, 0, 0, 0, 7);
    roll.rotation.z = Math.PI / 2;
    roll.position.y = 0.54;
    cyl(g, 0.07, 0.06, 0.11, 0x9a9da6, 0.62, 0, 0.2, 7);
  },

  'loot-pile'(g) {
    const heap = ball(g, 0.64, GOLD, 0, 0.02, 0);
    heap.scale.y = 0.42;
    ball(g, 0.36, shade(GOLD, 1.12), 0.3, 0.1, 0.26).scale.y = 0.5;
    ball(g, 0.3, shade(GOLD, 0.88), -0.36, 0.06, 0.24).scale.y = 0.5;
    // Loose coins around and on the heap; a few of them catch the light.
    const coins: Array<[number, number, number, number]> = [
      [0.72, 0, 0.18, 0],
      [0.55, 0, 0.6, 1],
      [-0.1, 0, 0.72, 0],
      [-0.66, 0, 0.5, 0],
      [0.8, 0, -0.2, 0],
      [0.12, 0.28, 0.3, 1],
      [-0.3, 0.2, 0.34, 1],
      [0.42, 0.26, 0.1, 0],
      [0.3, 0.02, 0.8, 0],
    ];
    coins.forEach(([x, y, z, bright], i) => {
      const coin = cyl(g, 0.07, 0.07, 0.025, bright ? 0xffe27a : shade(GOLD, 1.1), x, y, z, 8, bright === 1);
      if (y > 0) coin.rotation.set(0.5, i, 0.3);
    });
    // A small chest, open, at the back.
    const chest = group(g, -0.3, 0.12, -0.3);
    chest.rotation.y = 0.35;
    box(chest, 0.56, 0.3, 0.4, 0x8a5a2e, 0, 0, 0);
    box(chest, 0.08, 0.31, 0.42, IRON, 0, 0, 0);
    box(chest, 0.5, 0.04, 0.34, shade(GOLD, 1.1), 0, 0.28, 0);
    const lid = group(chest, 0, 0.3, -0.2);
    lid.rotation.x = -1.1;
    box(lid, 0.58, 0.1, 0.42, 0x9a6a36, 0, 0, 0.21);
    box(lid, 0.09, 0.11, 0.43, IRON, 0, 0, 0.21);
    // A goblet, two gems, and a sword stuck in the heap.
    cyl(g, 0.07, 0.08, 0.02, STEEL, 0.5, 0.2, -0.22, 8);
    cyl(g, 0.02, 0.02, 0.1, STEEL, 0.5, 0.22, -0.22, 6);
    cyl(g, 0.1, 0.05, 0.14, STEEL, 0.5, 0.32, -0.22, 8);
    ball(g, 0.07, 0xc23a4a, -0.05, 0.3, 0.28);
    ball(g, 0.06, 0x3a8ac2, 0.56, 0.1, 0.42);
    const sword = group(g, 0.1, 0.16, 0.02);
    sword.rotation.z = -0.28;
    sword.rotation.x = 0.1;
    box(sword, 0.1, 0.78, 0.045, STEEL, 0, 0, 0);
    box(sword, 0.36, 0.07, 0.08, 0x6a452a, 0, 0.78, 0);
    box(sword, 0.06, 0.2, 0.06, 0x4f3723, 0, 0.85, 0);
    ball(sword, 0.065, GOLD, 0, 1.09, 0);
  },

  urn(g, _parts, prop) {
    const band = hex(prop.color, 0x8a2e2e);
    const clay = 0xb0694a;
    const dark = 0x94553a;
    cyl(g, 0.2, 0.24, 0.08, dark, 0, 0, 0, 10);
    cyl(g, 0.42, 0.2, 0.36, clay, 0, 0.08, 0, 10);
    cyl(g, 0.445, 0.425, 0.18, band, 0, 0.44, 0, 10);
    cyl(g, 0.28, 0.44, 0.26, clay, 0, 0.62, 0, 10);
    cyl(g, 0.22, 0.28, 0.1, dark, 0, 0.88, 0, 10);
    cyl(g, 0.29, 0.26, 0.05, clay, 0, 0.98, 0, 10);
    cyl(g, 0.12, 0.27, 0.09, dark, 0, 1.03, 0, 10);
    ball(g, 0.07, clay, 0, 1.16, 0);
    // The painted signs on the band, one to a face.
    for (let i = 0; i < 10; i++) {
      const face = group(g, 0, 0.53, 0);
      face.rotation.y = ((i + 0.5) * Math.PI) / 5;
      box(face, 0.08, 0.08, 0.03, 0xe8d9b0, 0, -0.04, 0.416).rotation.z = Math.PI / 4;
    }
    box(g, 0.08, 0.24, 0.08, dark, -0.4, 0.66, 0).rotation.z = -0.5;
    box(g, 0.08, 0.24, 0.08, dark, 0.4, 0.66, 0).rotation.z = 0.5;
  },

  coffin(g) {
    // Two trestles carry it.
    for (const z of [-0.6, 0.55]) {
      box(g, 0.96, 0.08, 0.1, WOOD_DARK, 0, 0.42, z);
      for (const x of [-0.4, 0.4]) {
        rod(g, 0.07, WOOD_DARK, [x, 0.45, z], [x, 0.03, z - 0.2]);
        rod(g, 0.07, WOOD_DARK, [x, 0.45, z], [x, 0.03, z + 0.2]);
      }
    }
    // The six-sided box, head toward -z, and the dark inside of it.
    const outline = (k: number): Array<[number, number]> =>
      ([[-0.2, -0.96], [0.2, -0.96], [0.4, -0.45], [0.22, 0.96], [-0.22, 0.96], [-0.4, -0.45]] as const).map(([x, z]) => [x * k, z * (0.5 + k / 2)]);
    prism(g, outline(1), 0.34, 0x7a5232, 0, 0.5, 0);
    prism(g, outline(0.84), 0.02, 0x241a14, 0, 0.83, 0);
    prism(g, outline(0.6), 0.1, 0xd8cdb0, 0, 0.765, 0.1);
    // The lid has been pushed aside.
    const lid = group(g, 0.26, 0.84, 0.05);
    lid.rotation.y = 0.2;
    prism(lid, outline(1.06), 0.07, WOOD, 0, 0, 0);
    box(lid, 0.07, 0.02, 0.8, 0xb5822e, 0, 0.07, -0.15);
    box(lid, 0.34, 0.02, 0.07, 0xb5822e, 0, 0.07, -0.42);
  },
} satisfies Record<string, Builder>;
