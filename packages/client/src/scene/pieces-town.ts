import { Vector3 } from 'three';
import { ball, box, cone, cyl, flame, group, hex, shade, type Builder, type Parent } from './build';

/**
 * Town and indoors: furniture, things of trade and worship, what hangs on a wall.
 * Each builder draws around the origin of the group it receives; the stage places, turns and scales it.
 */

const WOOD = 0x8a5a36;
const WOOD_DARK = 0x6a452a;
const WOOD_LIGHT = 0xa5633a;
const STONE = 0x8d8a94;
const STONE_DARK = 0x6e6b76;
const IRON = 0x4a4a52;
const IRON_DARK = 0x33333a;
const STEEL = 0xc9ccd4;
const BONE = 0xe8e2d0;
const GOLD = 0xd9b04a;
const BRICK = 0xa5583a;
const BURLAP = 0xb89a6a;
const STRAW = 0xd8b45a;
const SOOT = 0x1b1310;
const EMBER = 0xff6a1c;

type Point = readonly [number, number, number];
const UP = new Vector3(0, 1, 0);

/** A round bar from `a` to `b`; `rEnd` is the radius at `b` when it tapers. */
function bar(p: Parent, r: number, color: number, a: Point, b: Point, sides = 5, rEnd = r) {
  const dir = new Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const m = cyl(p, rEnd, r, dir.length(), color, 0, 0, 0, sides);
  m.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
  m.quaternion.setFromUnitVectors(UP, dir.normalize());
  return m;
}

export const TOWN_PIECES = {
  chair(g) {
    for (const x of [-0.2, 0.2]) {
      box(g, 0.07, 0.4, 0.07, WOOD_DARK, x, 0, 0.19);
      box(g, 0.07, 1.02, 0.07, WOOD_DARK, x, 0, -0.2);
    }
    box(g, 0.5, 0.07, 0.48, WOOD_LIGHT, 0, 0.39, 0);
    box(g, 0.4, 0.05, 0.05, WOOD_DARK, 0, 0.18, 0.19);
    box(g, 0.5, 0.2, 0.06, WOOD, 0, 0.82, -0.2);
    box(g, 0.4, 0.08, 0.05, WOOD, 0, 0.62, -0.2);
  },

  stool(g) {
    cyl(g, 0.25, 0.25, 0.08, WOOD_LIGHT, 0, 0.38, 0, 9);
    cyl(g, 0.2, 0.2, 0.03, WOOD, 0, 0.44, 0, 9);
    for (const a of [0.5, 2.6, 4.7]) bar(g, 0.045, WOOD_DARK, [Math.cos(a) * 0.24, 0, Math.sin(a) * 0.24], [Math.cos(a) * 0.12, 0.4, Math.sin(a) * 0.12], 5, 0.035);
  },

  shelf(g) {
    box(g, 1.52, 1.86, 0.04, WOOD_DARK, 0, 0, -0.17);
    box(g, 0.08, 1.9, 0.4, WOOD, -0.76, 0, 0);
    box(g, 0.08, 1.9, 0.4, WOOD, 0.76, 0, 0);
    box(g, 1.64, 0.07, 0.44, WOOD, 0, 1.86, 0);
    for (const y of [0.22, 0.8, 1.36]) box(g, 1.46, 0.06, 0.38, WOOD_LIGHT, 0, y, 0);
    /** A jar with a lid. */
    const jar = (x: number, y: number, r: number, h: number, c: number): void => {
      cyl(g, r, r * 0.9, h, c, x, y, 0.04, 7);
      cyl(g, r * 0.75, r * 0.75, 0.05, BONE, x, y + h, 0.04, 7);
    };
    /** A bottle with a neck. */
    const bottle = (x: number, y: number, h: number, c: number): void => {
      cyl(g, 0.07, 0.08, h, c, x, y, 0.05, 6);
      cyl(g, 0.03, 0.035, 0.14, shade(c, 0.8), x, y + h, 0.05, 5);
    };
    // bottom board: boxes and a crock
    box(g, 0.42, 0.3, 0.28, 0x9b6a3c, -0.44, 0.28, 0.02);
    box(g, 0.3, 0.2, 0.26, 0x5f7f96, 0, 0.28, 0.03);
    jar(0.45, 0.28, 0.15, 0.3, 0xb5714a);
    // middle board: jars in a row
    jar(-0.52, 0.86, 0.11, 0.24, 0xc9a24a);
    jar(-0.24, 0.86, 0.11, 0.2, 0x7fae6a);
    jar(0.04, 0.86, 0.11, 0.26, 0xc45a4a);
    box(g, 0.34, 0.22, 0.26, 0xd8d0c0, 0.46, 0.86, 0.02);
    // top board: bottles
    bottle(-0.54, 1.42, 0.24, 0x3f7a5a);
    bottle(-0.32, 1.42, 0.3, 0x7d4f8a);
    bottle(-0.1, 1.42, 0.22, 0x2e6a8a);
    box(g, 0.26, 0.18, 0.24, 0xb23a2e, 0.2, 1.42, 0.02);
    bottle(0.52, 1.42, 0.28, 0xc9963a);
  },

  cupboard(g) {
    box(g, 1.24, 0.1, 0.52, WOOD_DARK, 0, 0, 0);
    box(g, 1.16, 1.7, 0.46, WOOD, 0, 0.1, 0);
    box(g, 1.3, 0.1, 0.56, WOOD_DARK, 0, 1.8, 0);
    for (const x of [-0.285, 0.285]) {
      box(g, 0.53, 1.5, 0.04, WOOD_LIGHT, x, 0.2, 0.24);
      box(g, 0.37, 0.56, 0.03, shade(WOOD_LIGHT, 0.82), x, 1.04, 0.255);
      box(g, 0.37, 0.56, 0.03, shade(WOOD_LIGHT, 0.82), x, 0.3, 0.255);
    }
    ball(g, 0.05, GOLD, -0.07, 0.95, 0.29);
    ball(g, 0.05, GOLD, 0.07, 0.95, 0.29);
    cyl(g, 0.1, 0.14, 0.22, 0xb5714a, -0.32, 1.9, 0, 7);
    cyl(g, 0.07, 0.1, 0.06, 0x8f5638, -0.32, 2.12, 0, 7);
  },

  cauldron(g, parts) {
    cyl(g, 0.5, 0.55, 0.05, 0x2a2422, 0, 0, 0, 9);
    for (const [x, z] of [[0.22, 0.2], [-0.25, 0.12], [0.05, -0.28], [-0.05, 0.3]] as const) box(g, 0.16, 0.06, 0.12, EMBER, x, 0.03, z, true);
    flame(g, parts, 0, 0.05, 0.05, 0.4, 0);
    for (const a of [0.52, 2.62, 4.71]) bar(g, 0.05, IRON_DARK, [Math.cos(a) * 0.5, 0, Math.sin(a) * 0.5], [Math.cos(a) * 0.34, 0.42, Math.sin(a) * 0.34], 5);
    cyl(g, 0.54, 0.3, 0.3, IRON, 0, 0.3, 0, 10);
    cyl(g, 0.46, 0.54, 0.24, IRON, 0, 0.6, 0, 10);
    cyl(g, 0.5, 0.5, 0.07, IRON_DARK, 0, 0.84, 0, 10);
    cyl(g, 0.42, 0.42, 0.03, 0x8a9a46, 0, 0.89, 0, 10);
    ball(g, 0.07, 0xa9b85a, -0.15, 0.92, 0.1);
    ball(g, 0.05, 0xa9b85a, 0.1, 0.92, -0.18);
    ball(g, 0.06, 0xc98a4a, -0.05, 0.91, -0.1);
    bar(g, 0.04, 0xc9a070, [0.1, 0.9, 0.12], [0.5, 1.5, 0.46], 5);
  },

  oven(g) {
    box(g, 1.6, 0.6, 1.5, STONE, 0, 0, 0);
    box(g, 1.7, 0.08, 1.6, STONE_DARK, 0, 0.6, 0);
    cyl(g, 0.72, 0.74, 0.1, shade(BRICK, 0.8), 0, 0.68, -0.12, 10);
    ball(g, 0.7, BRICK, 0, 0.74, -0.12).scale.y = 0.95;
    box(g, 0.78, 0.6, 0.5, shade(BRICK, 0.86), 0, 0.68, 0.42);
    box(g, 0.5, 0.4, 0.04, SOOT, 0, 0.68, 0.66);
    box(g, 0.34, 0.12, 0.03, EMBER, 0, 0.69, 0.675, true);
    box(g, 0.2, 0.08, 0.03, 0xffc23a, 0, 0.69, 0.68, true);
    box(g, 0.3, 0.55, 0.3, shade(BRICK, 0.7), 0, 1.3, -0.4);
    box(g, 0.38, 0.08, 0.38, STONE_DARK, 0, 1.85, -0.4);
    const peel = group(g, 0.98, 0, 0.6);
    peel.rotation.z = 0.14;
    peel.rotation.x = -0.1;
    cyl(peel, 0.03, 0.03, 1.2, WOOD_LIGHT, 0, 0, 0, 5);
    box(peel, 0.34, 0.42, 0.04, 0xc9a070, 0, 1.2, 0);
  },

  'keg-rack'(g) {
    for (const z of [-0.28, 0.28]) {
      box(g, 1.8, 0.12, 0.12, WOOD_DARK, 0, 0.1, z);
      box(g, 0.14, 0.1, 0.16, WOOD_DARK, -0.75, 0, z);
      box(g, 0.14, 0.1, 0.16, WOOD_DARK, 0.75, 0, z);
      box(g, 0.1, 0.16, 0.12, WOOD, -0.84, 0.22, z);
      box(g, 0.1, 0.16, 0.12, WOOD, 0.84, 0.22, z);
    }
    /** A cask lying along z, its tap toward +z. */
    const cask = (x: number, y: number, c: number): void => {
      const k = group(g, x, y, 0);
      k.rotation.x = Math.PI / 2;
      cyl(k, 0.31, 0.39, 0.46, c, 0, 0, 0, 10);
      cyl(k, 0.39, 0.31, 0.46, c, 0, -0.46, 0, 10);
      cyl(k, 0.365, 0.365, 0.07, IRON, 0, 0.22, 0, 10);
      cyl(k, 0.365, 0.365, 0.07, IRON, 0, -0.29, 0, 10);
      cyl(k, 0.26, 0.26, 0.02, 0xc9a070, 0, 0.46, 0, 10);
      cyl(k, 0.035, 0.035, 0.16, GOLD, 0, 0.46, 0.14, 5);
      box(k, 0.04, 0.05, 0.1, IRON_DARK, 0, 0.55, 0.09);
    };
    cask(-0.41, 0.56, 0x9a5a2e);
    cask(0.41, 0.56, 0x8f5230);
    cask(0, 1.22, 0xa5633a);
  },

  bunk(g) {
    for (const [x, z] of [[-0.5, -0.98], [0.5, -0.98], [-0.5, 0.98], [0.5, 0.98]] as const) box(g, 0.1, 1.95, 0.1, WOOD_DARK, x, 0, z);
    const blankets = [0x6b7388, 0xa8503c];
    for (let level = 0; level < 2; level++) {
      const y = 0.28 + level * 0.95;
      box(g, 1, 0.14, 1.9, WOOD, 0, y, 0);
      box(g, 0.9, 0.1, 1.84, 0xe2dccb, 0, y + 0.14, 0);
      box(g, 0.94, 0.07, 1.15, blankets[level]!, 0, y + 0.22, 0.34);
      box(g, 0.94, 0.07, 0.14, shade(blankets[level]!, 1.3), 0, y + 0.225, -0.22);
      box(g, 0.56, 0.1, 0.32, 0xf4efe2, 0, y + 0.24, -0.66);
      box(g, 0.94, 0.36, 0.06, WOOD_DARK, 0, y + 0.1, -0.98);
    }
    box(g, 0.94, 0.2, 0.06, WOOD_DARK, 0, 1.33, 0.98);
    box(g, 0.05, 0.08, 1.2, WOOD_DARK, 0.5, 1.56, -0.36);
    const ladder = group(g, 0.74, 0, 0.6);
    ladder.rotation.z = 0.13;
    box(ladder, 0.05, 1.6, 0.05, WOOD_LIGHT, 0, 0, -0.17);
    box(ladder, 0.05, 1.6, 0.05, WOOD_LIGHT, 0, 0, 0.17);
    for (let i = 0; i < 4; i++) box(ladder, 0.04, 0.04, 0.34, WOOD_LIGHT, 0, 0.26 + i * 0.36, 0);
  },

  desk(g, parts) {
    box(g, 1.4, 0.08, 0.75, WOOD_LIGHT, 0, 0.66, 0);
    box(g, 0.08, 0.66, 0.65, WOOD_DARK, -0.6, 0, 0);
    box(g, 0.4, 0.66, 0.65, WOOD, 0.44, 0, 0);
    box(g, 0.3, 0.16, 0.03, WOOD_LIGHT, 0.44, 0.42, 0.33);
    box(g, 0.3, 0.16, 0.03, WOOD_LIGHT, 0.44, 0.18, 0.33);
    ball(g, 0.03, GOLD, 0.44, 0.5, 0.35);
    ball(g, 0.03, GOLD, 0.44, 0.26, 0.35);
    box(g, 1.4, 0.14, 0.05, WOOD_DARK, 0, 0.74, -0.35);
    // open book
    box(g, 0.56, 0.03, 0.4, 0x7a2e2e, -0.2, 0.74, 0.06);
    box(g, 0.25, 0.04, 0.34, BONE, -0.335, 0.76, 0.06).rotation.z = 0.08;
    box(g, 0.25, 0.04, 0.34, 0xf4efe2, -0.065, 0.76, 0.06).rotation.z = -0.08;
    // inkwell and quill
    cyl(g, 0.06, 0.07, 0.1, 0x23252e, 0.3, 0.74, 0.14, 6);
    bar(g, 0.035, 0xf4efe2, [0.3, 0.8, 0.14], [0.42, 1.14, 0.06], 4, 0.008);
    // candle
    cyl(g, 0.1, 0.1, 0.03, IRON, 0.5, 0.74, -0.16, 7);
    cyl(g, 0.045, 0.05, 0.2, BONE, 0.5, 0.77, -0.16, 6);
    flame(g, parts, 0.5, 0.97, -0.16, 0.2, 0);
  },

  lectern(g) {
    box(g, 0.56, 0.08, 0.5, WOOD_DARK, 0, 0, 0);
    box(g, 0.4, 0.07, 0.36, WOOD, 0, 0.08, 0);
    cyl(g, 0.07, 0.1, 0.95, WOOD, 0, 0.15, 0, 6);
    box(g, 0.24, 0.1, 0.2, WOOD_DARK, 0, 1.06, 0);
    const top = group(g, 0, 1.2, 0);
    top.rotation.x = 0.5;
    box(top, 0.72, 0.06, 0.52, WOOD_LIGHT, 0, 0, 0);
    box(top, 0.72, 0.07, 0.05, WOOD_DARK, 0, 0.06, 0.235);
    box(top, 0.58, 0.03, 0.38, 0x2e4f7a, 0, 0.06, -0.01);
    box(top, 0.26, 0.04, 0.33, BONE, -0.14, 0.08, -0.01).rotation.z = 0.08;
    box(top, 0.26, 0.04, 0.33, 0xf4efe2, 0.14, 0.08, -0.01).rotation.z = -0.08;
    box(top, 0.04, 0.012, 0.42, 0xb23a2e, 0.06, 0.125, 0.04);
  },

  candles(g, parts) {
    cyl(g, 0.2, 0.26, 0.06, IRON_DARK, 0, 0, 0, 8);
    cyl(g, 0.09, 0.14, 0.08, IRON, 0, 0.06, 0, 8);
    cyl(g, 0.035, 0.045, 1.3, IRON, 0, 0.14, 0, 6);
    ball(g, 0.07, IRON_DARK, 0, 0.75, 0);
    box(g, 0.76, 0.045, 0.045, IRON, 0, 1.22, 0);
    const spots: Array<[number, number]> = [[-0.36, 1.26], [0, 1.44], [0.36, 1.26]];
    spots.forEach(([x, y], i) => {
      cyl(g, 0.09, 0.05, 0.05, IRON_DARK, x, y, 0, 7);
      cyl(g, 0.045, 0.05, 0.26 - (i % 2) * 0.04, BONE, x, y + 0.05, 0, 6);
      flame(g, parts, x, y + 0.31 - (i % 2) * 0.04, 0, 0.22, i === 1 ? 3 : 0);
    });
  },

  brazier(g, parts) {
    for (const a of [0.52, 2.62, 4.71]) bar(g, 0.04, IRON_DARK, [Math.cos(a) * 0.42, 0, Math.sin(a) * 0.42], [Math.cos(a) * 0.2, 0.74, Math.sin(a) * 0.2], 5);
    cyl(g, 0.24, 0.24, 0.04, IRON_DARK, 0, 0.34, 0, 8);
    cyl(g, 0.44, 0.22, 0.26, IRON, 0, 0.7, 0, 9);
    cyl(g, 0.47, 0.47, 0.06, IRON_DARK, 0, 0.94, 0, 9);
    cyl(g, 0.38, 0.38, 0.03, 0x2a2422, 0, 0.985, 0, 9);
    for (const [x, z, c] of [[0.16, 0.14, EMBER], [-0.18, 0.08, 0xffa23a], [0.02, -0.2, EMBER], [-0.08, 0.24, 0xd9461c]] as const) box(g, 0.14, 0.06, 0.12, c, x, 1, z, true);
    flame(g, parts, 0, 1.02, 0, 0.62, 4);
  },

  pew(g) {
    box(g, 2.1, 0.08, 0.46, WOOD_LIGHT, 0, 0.4, 0.04);
    box(g, 2.1, 0.5, 0.07, WOOD, 0, 0.52, -0.2).rotation.x = -0.12;
    box(g, 2.1, 0.08, 0.1, WOOD_DARK, 0, 1, -0.24);
    box(g, 2.0, 0.12, 0.06, WOOD_DARK, 0, 0.2, 0.2);
    for (const x of [-1.07, 1.07]) {
      box(g, 0.1, 0.62, 0.56, WOOD_DARK, x, 0, 0.02);
      box(g, 0.1, 0.5, 0.2, WOOD_DARK, x, 0.62, -0.16);
      ball(g, 0.08, WOOD, x, 1.17, -0.16);
      box(g, 0.12, 0.06, 0.4, WOOD, x, 0.62, 0.1);
    }
  },

  sacks(g) {
    /** A full sack lying down, tied at one end. */
    const sack = (x: number, y: number, z: number, turn: number, c: number): void => {
      const k = group(g, x, y, z);
      k.rotation.y = turn;
      ball(k, 0.34, c, 0, 0.24, 0).scale.set(1.25, 0.72, 0.9);
      cyl(k, 0.15, 0.06, 0.16, shade(c, 0.85), 0.47, 0.18, 0, 6).rotation.z = -Math.PI / 2;
      cyl(k, 0.08, 0.08, 0.05, WOOD_DARK, 0.42, 0.235, 0, 6).rotation.z = -Math.PI / 2;
    };
    sack(-0.38, 0, -0.2, 0.3, BURLAP);
    sack(0.3, 0, -0.34, -0.5, shade(BURLAP, 0.9));
    sack(-0.05, 0.36, -0.3, 0.1, shade(BURLAP, 1.08));
    // the open one, standing in front
    cyl(g, 0.27, 0.31, 0.56, shade(BURLAP, 0.96), 0.22, 0, 0.36, 8);
    cyl(g, 0.31, 0.29, 0.08, shade(BURLAP, 0.8), 0.22, 0.52, 0.36, 8);
    cyl(g, 0.25, 0.25, 0.03, STRAW, 0.22, 0.59, 0.36, 8);
    ball(g, 0.14, 0xe2c26a, 0.2, 0.6, 0.34).scale.y = 0.5;
    ball(g, 0.2, STRAW, -0.34, 0.02, 0.42).scale.y = 0.3;
    box(g, 0.05, 0.03, 0.05, 0xe2c26a, -0.1, 0, 0.56);
    box(g, 0.05, 0.03, 0.05, 0xe2c26a, -0.52, 0, 0.6);
  },

  tapestry(g, parts, prop) {
    const cloth = hex(prop.color, 0x7a2e2e);
    const dark = shade(cloth, 0.68);
    cyl(g, 0.04, 0.04, 1.66, WOOD_DARK, 0, 2.66, 0.03, 6).rotation.z = Math.PI / 2;
    ball(g, 0.07, GOLD, -0.84, 2.7, 0.03);
    ball(g, 0.07, GOLD, 0.84, 2.7, 0.03);
    // the cloth hangs from the rod and stirs a little
    const hang = group(g, 0, 2.7, 0);
    hang.userData.sway = 0.012;
    hang.userData.phase = prop.at[0] * 1.7 + prop.at[1];
    parts.sway.push(hang);
    box(hang, 1.4, 1.72, 0.04, cloth, 0, -1.72, 0.02);
    for (const x of [-0.45, 0, 0.45]) box(hang, 0.16, 0.1, 0.05, dark, x, -0.06, 0.03);
    box(hang, 1.4, 0.1, 0.02, GOLD, 0, -0.22, 0.045);
    box(hang, 1.4, 0.1, 0.02, GOLD, 0, -1.6, 0.045);
    box(hang, 0.09, 1.28, 0.02, dark, -0.655, -1.5, 0.045);
    box(hang, 0.09, 1.28, 0.02, dark, 0.655, -1.5, 0.045);
    box(hang, 1.22, 0.06, 0.02, shade(cloth, 1.4), 0, -0.36, 0.045);
    box(hang, 1.22, 0.06, 0.02, shade(cloth, 1.4), 0, -1.46, 0.045);
    box(hang, 0.56, 0.56, 0.02, GOLD, 0, -1.19, 0.045).rotation.z = Math.PI / 4;
    box(hang, 0.4, 0.4, 0.02, dark, 0, -1.11, 0.055).rotation.z = Math.PI / 4;
    box(hang, 0.16, 0.16, 0.02, BONE, 0, -0.99, 0.065).rotation.z = Math.PI / 4;
    for (let i = 0; i < 5; i++) box(hang, 0.14, 0.12, 0.03, i % 2 ? GOLD : dark, -0.56 + i * 0.28, -1.8, 0.02);
  },

  window(g) {
    box(g, 1.3, 1.25, 0.06, WOOD_DARK, 0, 1.08, 0);
    box(g, 1.1, 1.05, 0.02, 0xf6ecc4, 0, 1.18, 0.03, true);
    box(g, 0.5, 0.46, 0.02, 0xfff6d8, -0.28, 1.2, 0.034, true);
    box(g, 0.5, 0.46, 0.02, 0xe9dcae, 0.28, 1.72, 0.034, true);
    box(g, 0.08, 1.05, 0.05, WOOD, 0, 1.18, 0.035);
    box(g, 1.1, 0.08, 0.05, WOOD, 0, 1.66, 0.036);
    box(g, 1.44, 0.1, 0.12, WOOD, 0, 2.3, 0.03);
    box(g, 1.52, 0.09, 0.2, WOOD_LIGHT, 0, 1, 0.07);
  },

  shield(g, _parts, prop) {
    const field = hex(prop.color, 0x2e5a8a);
    for (const side of [-1, 1]) {
      const sword = group(g, 0, 1.8, -0.01);
      sword.rotation.z = side * 0.78;
      box(sword, 0.1, 1.5, 0.02, STEEL, 0, -0.6, 0);
      box(sword, 0.07, 0.07, 0.02, STEEL, 0, 0.865, 0).rotation.z = Math.PI / 4;
      box(sword, 0.36, 0.08, 0.04, GOLD, 0, -0.66, 0);
      box(sword, 0.07, 0.24, 0.035, WOOD_DARK, 0, -0.9, 0);
      ball(sword, 0.06, GOLD, 0, -0.93, 0);
    }
    // rim, then the painted field a step in front of it
    box(g, 0.8, 0.5, 0.05, STEEL, 0, 1.78, 0.03);
    box(g, 0.565, 0.565, 0.046, STEEL, 0, 1.5, 0.03).rotation.z = Math.PI / 4;
    box(g, 0.68, 0.4, 0.03, field, 0, 1.82, 0.055);
    box(g, 0.48, 0.48, 0.026, field, 0, 1.58, 0.055).rotation.z = Math.PI / 4;
    box(g, 0.12, 0.74, 0.02, BONE, 0, 1.44, 0.075);
    box(g, 0.66, 0.12, 0.02, BONE, 0, 1.94, 0.076);
    ball(g, 0.08, GOLD, 0, 2, 0.08);
  },

  'armor-stand'(g) {
    box(g, 0.8, 0.08, 0.14, WOOD_DARK, 0, 0, 0);
    box(g, 0.14, 0.08, 0.8, WOOD_DARK, 0, 0.005, 0);
    cyl(g, 0.05, 0.07, 1.4, WOOD, 0, 0.08, 0, 6);
    box(g, 0.74, 0.07, 0.08, WOOD, 0, 1.2, 0);
    // tassets, breastplate and gorget
    const skirt = cyl(g, 0.27, 0.35, 0.22, 0x9aa0ac, 0, 0.56, 0, 8);
    skirt.scale.z = 0.72;
    cyl(g, 0.29, 0.29, 0.06, WOOD_DARK, 0, 0.76, 0, 8).scale.z = 0.72;
    const chest = cyl(g, 0.36, 0.26, 0.48, STEEL, 0, 0.82, 0, 8);
    chest.scale.z = 0.72;
    box(g, 0.08, 0.4, 0.03, GOLD, 0, 0.86, 0.22);
    cyl(g, 0.14, 0.2, 0.08, 0x9aa0ac, 0, 1.3, 0, 8);
    for (const x of [-0.4, 0.4]) {
      ball(g, 0.19, STEEL, x, 1.24, 0).scale.y = 0.75;
      cyl(g, 0.15, 0.17, 0.1, 0x9aa0ac, x * 1.08, 1.04, 0, 7);
    }
    // helm with a plume
    cyl(g, 0.17, 0.18, 0.22, STEEL, 0, 1.42, 0, 8);
    ball(g, 0.17, STEEL, 0, 1.64, 0).scale.y = 0.8;
    box(g, 0.24, 0.045, 0.04, SOOT, 0, 1.54, 0.16);
    box(g, 0.04, 0.16, 0.04, SOOT, 0, 1.43, 0.165);
    box(g, 0.05, 0.2, 0.34, 0xb23a2e, 0, 1.72, -0.06);
  },

  dummy(g) {
    box(g, 0.9, 0.09, 0.16, WOOD_DARK, 0, 0, 0);
    box(g, 0.16, 0.09, 0.9, WOOD_DARK, 0, 0.005, 0);
    cyl(g, 0.07, 0.09, 1.5, WOOD, 0, 0.09, 0, 6);
    // straw-stuffed torso, tied at the waist, straw coming out below
    cyl(g, 0.33, 0.27, 0.72, BURLAP, 0, 0.56, 0, 8);
    cyl(g, 0.3, 0.3, 0.06, WOOD_DARK, 0, 0.66, 0, 8);
    for (const a of [0.4, 1.9, 3.3, 4.8]) cone(g, 0.09, 0.26, STRAW, Math.cos(a) * 0.17, 0.33, Math.sin(a) * 0.17, 4).rotation.x = Math.PI;
    box(g, 0.2, 0.16, 0.02, shade(BURLAP, 0.74), -0.14, 0.74, 0.3).rotation.z = 0.2;
    // arms
    box(g, 1.3, 0.1, 0.1, WOOD, 0, 1.12, 0);
    for (const side of [-1, 1]) {
      cyl(g, 0.11, 0.11, 0.34, BURLAP, side * 0.5, 1.06, 0, 6).rotation.z = Math.PI / 2;
      cone(g, 0.1, 0.24, STRAW, side * 0.76, 1.05, 0, 4).rotation.z = -side * Math.PI / 2;
    }
    // painted target on the chest
    const mark = group(g, 0.03, 0.98, 0.31);
    mark.rotation.x = Math.PI / 2 - 0.08;
    cyl(mark, 0.19, 0.19, 0.02, 0xb23a2e, 0, 0, 0, 10);
    cyl(mark, 0.12, 0.12, 0.02, BONE, 0, 0.012, 0, 10);
    cyl(mark, 0.055, 0.055, 0.02, 0xb23a2e, 0, 0.024, 0, 8);
    // head and a battered pot helm
    ball(g, 0.2, shade(BURLAP, 1.08), 0, 1.5, 0);
    const helm = group(g, 0.02, 1.6, 0);
    helm.rotation.z = -0.24;
    helm.rotation.x = 0.1;
    cyl(helm, 0.17, 0.21, 0.2, 0x7d8088, 0, 0, 0, 8);
    cyl(helm, 0.25, 0.25, 0.04, 0x6b6e76, 0, 0, 0, 8);
    box(helm, 0.1, 0.07, 0.02, IRON_DARK, 0.05, 0.09, 0.19);
    box(g, 0.05, 0.05, 0.02, SOOT, -0.07, 1.5, 0.19);
    box(g, 0.05, 0.05, 0.02, SOOT, 0.08, 1.5, 0.19);
  },

  statue(g, _parts, prop) {
    const stone = hex(prop.color, 0xb9b6ae);
    const dark = shade(stone, 0.78);
    const light = shade(stone, 1.1);
    box(g, 1, 0.16, 1, dark, 0, 0, 0);
    box(g, 0.8, 0.3, 0.8, stone, 0, 0.16, 0);
    box(g, 0.9, 0.08, 0.9, light, 0, 0.46, 0);
    // robe, belt, chest and shoulders
    cyl(g, 0.24, 0.38, 0.86, stone, 0, 0.54, 0, 8);
    cyl(g, 0.26, 0.26, 0.07, dark, 0, 1.38, 0, 8);
    cyl(g, 0.3, 0.24, 0.42, stone, 0, 1.44, 0, 8).scale.z = 0.8;
    box(g, 0.7, 0.14, 0.3, light, 0, 1.8, 0);
    cyl(g, 0.09, 0.11, 0.1, stone, 0, 1.92, 0, 6);
    ball(g, 0.17, light, 0, 2.14, 0);
    cyl(g, 0.2, 0.22, 0.1, dark, 0, 2.02, -0.04, 7);
    // one arm raised, holding a stone orb
    bar(g, 0.085, stone, [0.32, 1.84, 0], [0.6, 2.16, 0.1], 5, 0.07);
    bar(g, 0.07, stone, [0.6, 2.16, 0.1], [0.62, 2.48, 0.16], 5, 0.06);
    ball(g, 0.11, light, 0.63, 2.58, 0.17);
    // the other rests on a sword planted on the plinth
    bar(g, 0.085, stone, [-0.32, 1.84, 0], [-0.4, 1.5, 0.18], 5, 0.07);
    bar(g, 0.07, stone, [-0.4, 1.5, 0.18], [-0.32, 1.44, 0.4], 5, 0.06);
    box(g, 0.09, 0.84, 0.04, dark, -0.3, 0.54, 0.42);
    box(g, 0.34, 0.07, 0.07, dark, -0.3, 1.34, 0.42);
    ball(g, 0.07, dark, -0.3, 1.47, 0.42);
  },

  pillar(g, _parts, prop) {
    const stone = hex(prop.color, 0xa9a59f);
    const dark = shade(stone, 0.8);
    box(g, 0.86, 0.2, 0.86, dark, 0, 0, 0);
    cyl(g, 0.34, 0.4, 0.14, stone, 0, 0.2, 0, 10);
    cyl(g, 0.3, 0.3, 0.08, dark, 0, 0.34, 0, 10);
    cyl(g, 0.24, 0.28, 2.16, stone, 0, 0.42, 0, 10);
    cyl(g, 0.28, 0.28, 0.08, dark, 0, 2.5, 0, 10);
    cyl(g, 0.4, 0.26, 0.24, shade(stone, 1.08), 0, 2.58, 0, 10);
    box(g, 0.86, 0.18, 0.86, stone, 0, 2.82, 0);
  },

  cart(g) {
    // the wheels stand upright; everything else tips forward onto the shafts
    for (const z of [-0.56, 0.56]) {
      const wheel = group(g, -0.4, 0.44, z);
      wheel.rotation.x = Math.PI / 2;
      cyl(wheel, 0.44, 0.44, 0.08, WOOD_DARK, 0, -0.04, 0, 12);
      cyl(wheel, 0.33, 0.33, 0.1, 0xc9a070, 0, -0.05, 0, 12);
      box(wheel, 0.64, 0.12, 0.07, WOOD, 0, -0.06, 0);
      box(wheel, 0.07, 0.12, 0.64, WOOD, 0, -0.06, 0);
      cyl(wheel, 0.09, 0.09, 0.16, IRON, 0, -0.08, 0, 7);
    }
    const body = group(g, -0.4, 0.44, 0);
    body.rotation.z = -0.27;
    box(body, 1.4, 0.08, 0.86, WOOD, 0, 0.06, 0);
    box(body, 1.4, 0.26, 0.06, WOOD_LIGHT, 0, 0.14, 0.4);
    box(body, 1.4, 0.26, 0.06, WOOD_LIGHT, 0, 0.14, -0.4);
    box(body, 0.06, 0.26, 0.86, WOOD_LIGHT, -0.7, 0.14, 0);
    box(body, 0.06, 0.16, 0.86, WOOD_LIGHT, 0.7, 0.14, 0);
    box(body, 0.1, 0.1, 1.04, IRON_DARK, 0, -0.04, 0);
    for (const z of [-0.36, 0.36]) box(body, 0.9, 0.08, 0.08, WOOD_DARK, 1.12, 0.06, z);
    box(body, 0.08, 0.08, 0.8, WOOD_DARK, 1.5, 0.06, 0);
    // the load
    box(body, 0.5, 0.42, 0.5, 0x9b6a3c, -0.4, 0.14, -0.1);
    box(body, 0.54, 0.07, 0.54, WOOD_DARK, -0.4, 0.34, -0.1);
    box(body, 0.36, 0.3, 0.36, 0xa87644, -0.36, 0.56, -0.06).rotation.y = 0.4;
    ball(body, 0.26, BURLAP, 0.2, 0.34, 0.12).scale.set(1.15, 0.8, 0.95);
    ball(body, 0.24, shade(BURLAP, 0.88), 0.36, 0.32, -0.2).scale.set(1, 0.8, 1.1);
    ball(body, 0.2, shade(BURLAP, 1.08), 0.26, 0.6, -0.04).scale.set(1.1, 0.75, 0.9);
    box(body, 0.3, 0.2, 0.26, 0x5f7f96, -0.36, 0.14, 0.26);
  },
} satisfies Record<string, Builder>;
