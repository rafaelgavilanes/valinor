import { ball, box, cyl, group, hex, shade, type Builder } from './build';

/**
 * Pieces asked for while the rooms were being written: things the descriptions wanted to point at
 * and no piece could show. Each builder draws around the origin of the group it receives.
 */

const WOOD = 0x8a5a36;
const WOOD_DARK = 0x6a452a;
const WOOD_LIGHT = 0xa5633a;

export const MORE_PIECES = {
  /** A free-standing stone arch across the way, 3 wide and 3.2 tall, open along z. */
  arch(g, _parts, prop) {
    const stone = hex(prop.color, 0xa9a59f);
    const dark = shade(stone, 0.82);
    const light = shade(stone, 1.08);
    for (const x of [-1.25, 1.25]) {
      box(g, 0.74, 0.22, 0.74, dark, x, 0, 0);
      box(g, 0.56, 1.9, 0.56, stone, x, 0.22, 0);
      box(g, 0.68, 0.16, 0.68, light, x, 2.12, 0);
    }
    // The curve, in nine wedges from one impost to the other.
    const steps = 9;
    for (let i = 0; i < steps; i++) {
      const a = Math.PI * ((i + 0.5) / steps);
      const s = group(g, -Math.cos(a) * 1.25, 2.28 + Math.sin(a) * 0.95, 0);
      s.rotation.z = Math.PI / 2 - a;
      const key = i === (steps - 1) / 2;
      box(s, 0.5, key ? 0.56 : 0.46, key ? 0.6 : 0.52, key ? light : i % 2 ? stone : dark, 0, key ? -0.26 : -0.23, 0);
    }
  },

  /** A ladder leaning against whatever stands behind it (toward -z). */
  ladder(g) {
    const s = group(g, 0, 0, 0.35);
    s.rotation.x = -0.22;
    for (const x of [-0.28, 0.28]) box(s, 0.08, 2.7, 0.08, WOOD_DARK, x, 0, 0);
    for (let i = 0; i < 7; i++) box(s, 0.56, 0.06, 0.06, i % 2 ? WOOD : WOOD_LIGHT, 0, 0.3 + i * 0.36, 0.01);
  },

  /** A ring drawn on the floor: chalk, paint or inlaid stone. Flat, walked over. */
  circle(g, _parts, prop) {
    const c = hex(prop.color, 0xe8e4d8);
    const ring = (r: number, w: number, y: number): void => {
      const n = 20;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const b = box(g, (2 * Math.PI * r) / n + 0.02, 0.02, w, c, Math.cos(a) * r, y, Math.sin(a) * r);
        b.rotation.y = -a + Math.PI / 2;
        b.castShadow = false;
      }
    };
    ring(1, 0.09, 0.012);
    ring(0.68, 0.05, 0.013);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const m = box(g, 0.14, 0.02, 0.14, c, Math.cos(a) * 0.84, 0.014, Math.sin(a) * 0.84);
      m.rotation.y = Math.PI / 4;
      m.castShadow = false;
    }
  },

  /** A refectory table 3.2 long (along x) with a bench on each side. */
  'long-table'(g) {
    box(g, 3.2, 0.1, 0.9, WOOD, 0, 0.66, 0);
    for (const x of [-1.05, 0, 1.05]) box(g, 1.02, 0.012, 0.86, x ? WOOD_LIGHT : shade(WOOD, 0.94), x, 0.76, 0).castShadow = false;
    for (const x of [-1.35, 1.35]) {
      box(g, 0.12, 0.66, 0.7, WOOD_DARK, x, 0, 0);
      box(g, 0.5, 0.08, 0.76, WOOD_DARK, x, 0, 0);
    }
    box(g, 2.6, 0.08, 0.1, WOOD_DARK, 0, 0.3, 0);
    for (const z of [-0.82, 0.82]) {
      box(g, 3, 0.08, 0.34, WOOD_LIGHT, 0, 0.4, z);
      for (const x of [-1.2, 1.2]) box(g, 0.1, 0.4, 0.28, WOOD_DARK, x, 0, z);
    }
    // What a meal leaves on a table.
    cyl(g, 0.16, 0.12, 0.05, 0xe8e2d0, -0.9, 0.772, 0.12, 8);
    cyl(g, 0.16, 0.12, 0.05, 0xe8e2d0, 0.5, 0.772, -0.15, 8);
    cyl(g, 0.07, 0.06, 0.16, 0xb0563a, -0.25, 0.772, 0.2, 7);
    cyl(g, 0.07, 0.06, 0.16, 0x8a8d96, 1.15, 0.772, 0.14, 7);
    box(g, 0.34, 0.12, 0.18, 0xc9955a, 0.1, 0.772, -0.18).rotation.y = 0.4;
  },

  /** Three floor cushions, to sit and talk. `color` is the first one's cloth. */
  cushions(g, _parts, prop) {
    const first = hex(prop.color, 0xb23a2e);
    const cloths = [first, 0x2e6a8a, 0xc9a24a];
    const spots: Array<[number, number, number]> = [[-0.45, 0.1, 0.2], [0.42, -0.2, -0.5], [0.1, 0.55, 0.9]];
    spots.forEach(([x, z, turn], i) => {
      const s = group(g, x, 0, z);
      s.rotation.y = turn;
      box(s, 0.56, 0.14, 0.56, cloths[i]!, 0, 0, 0);
      box(s, 0.44, 0.05, 0.44, shade(cloths[i]!, 1.18), 0, 0.14, 0);
      box(s, 0.1, 0.03, 0.1, shade(cloths[i]!, 0.7), 0, 0.19, 0);
    });
  },

  /** A tall pole with a flag that moves in the wind. `color` is the cloth. */
  flagpole(g, parts, prop) {
    const cloth = hex(prop.color, 0xb23a2e);
    cyl(g, 0.3, 0.36, 0.2, 0x8d8a94, 0, 0, 0, 8);
    cyl(g, 0.05, 0.07, 3.4, WOOD_DARK, 0, 0.2, 0, 6);
    cyl(g, 0.09, 0.09, 0.1, 0xd9b04a, 0, 3.6, 0, 6);
    const flag = group(g, 0, 2.5, 0);
    box(flag, 0.95, 0.8, 0.04, cloth, 0.52, 0.1, 0);
    box(flag, 0.95, 0.14, 0.05, shade(cloth, 1.3), 0.52, 0.43, 0);
    box(flag, 0.28, 0.5, 0.04, cloth, 1.12, 0.25, 0);
    flag.userData.sway = 0.06;
    flag.userData.phase = prop.at[0] + prop.at[1] * 2;
    parts.sway.push(flag);
  },

  /** A drinking trough for animals, 1.8 long along x, with water in it. */
  trough(g) {
    box(g, 1.8, 0.1, 0.6, WOOD_DARK, 0, 0.22, 0);
    for (const z of [-0.3, 0.3]) box(g, 1.8, 0.36, 0.08, WOOD, 0, 0.24, z);
    for (const x of [-0.9, 0.9]) box(g, 0.08, 0.36, 0.68, WOOD, x, 0.24, 0);
    for (const x of [-0.7, 0.7]) box(g, 0.14, 0.24, 0.74, WOOD_DARK, x, 0, 0);
    box(g, 1.66, 0.02, 0.5, 0x4f8fa6, 0, 0.5, 0, true).castShadow = false;
  },

  /** A wooden bucket with a rope handle. */
  bucket(g) {
    cyl(g, 0.24, 0.19, 0.4, WOOD, 0, 0, 0, 9);
    cyl(g, 0.25, 0.25, 0.05, 0x4a4a52, 0, 0.08, 0, 9);
    cyl(g, 0.255, 0.255, 0.05, 0x4a4a52, 0, 0.3, 0, 9);
    cyl(g, 0.2, 0.2, 0.02, 0x4f8fa6, 0, 0.36, 0, 9, true);
    for (const x of [-0.22, 0.22]) box(g, 0.03, 0.26, 0.03, 0xc9b48a, x, 0.36, 0);
    box(g, 0.47, 0.03, 0.03, 0xc9b48a, 0, 0.6, 0);
  },

  /** An iron grate set in the floor, with darkness under it. Flat, walked over. */
  grate(g) {
    box(g, 1.5, 0.03, 1.5, 0x6e6b76, 0, 0, 0).castShadow = false;
    box(g, 1.24, 0.035, 1.24, 0x0c0b10, 0, 0, 0, true).castShadow = false;
    for (let i = -2; i <= 2; i++) {
      box(g, 0.07, 0.05, 1.28, 0x3a3a44, i * 0.27, 0.01, 0).castShadow = false;
    }
    for (const z of [-0.4, 0.4]) box(g, 1.28, 0.055, 0.07, 0x4a4a52, 0, 0.01, z).castShadow = false;
  },

  /** The mouth of a cave in a rock face: goes against the back edge, facing +z. `color` is the rock. */
  'cave-mouth'(g, _parts, prop) {
    const rock = hex(prop.color, 0x6e6a78);
    const dark = shade(rock, 0.8);
    // The dark of the opening, and the rock piled around it.
    box(g, 1.7, 1.9, 0.5, 0x08070a, 0, 0, -0.1, true);
    box(g, 1.2, 0.5, 0.5, 0x08070a, 0, 1.9, -0.1, true);
    box(g, 1.1, 2.6, 1.1, rock, -1.4, 0, -0.1).rotation.y = 0.12;
    box(g, 1, 2.2, 1, dark, 1.4, 0, -0.1).rotation.y = -0.15;
    box(g, 0.8, 1.3, 0.9, dark, -2.15, 0, 0.1).rotation.y = 0.3;
    box(g, 0.7, 1, 0.8, rock, 2.1, 0, 0.15).rotation.y = -0.3;
    box(g, 3.3, 0.9, 1.1, rock, 0, 2.3, -0.15).rotation.z = 0.04;
    box(g, 1.6, 0.6, 0.9, dark, -0.3, 3.1, -0.2).rotation.z = -0.06;
    ball(g, 0.42, shade(rock, 1.1), 1.15, 0.2, 0.75).scale.y = 0.6;
    ball(g, 0.3, dark, -1.1, 0.14, 0.8).scale.y = 0.6;
    // Moss on top and a trampled sill.
    box(g, 2.6, 0.1, 0.9, 0x5f8f3e, 0.1, 3.2, -0.15).castShadow = false;
    box(g, 1.5, 0.03, 0.7, shade(rock, 0.7), 0, 0, 0.5).castShadow = false;
  },

  /** Split firewood stacked between two stakes, with the chopping block and the axe. */
  woodpile(g) {
    for (const x of [-0.85, 0.85]) box(g, 0.09, 1, 0.09, WOOD_DARK, x, 0, -0.25);
    for (let row = 0; row < 4; row++) {
      for (let i = 0; i < 6 - (row === 3 ? 2 : 0); i++) {
        const c = cyl(g, 0.12, 0.12, 0.7, (i + row) % 3 ? 0x9a6a40 : 0xc9a070, -0.66 + i * 0.26 + (row % 2) * 0.1, 0, -0.25, 6);
        c.rotation.x = Math.PI / 2;
        c.position.y = 0.13 + row * 0.23;
      }
    }
    cyl(g, 0.3, 0.34, 0.42, 0x7a5232, 0.55, 0, 0.75, 8);
    cyl(g, 0.3, 0.3, 0.02, 0xc9a070, 0.55, 0.42, 0.75, 8);
    const axe = group(g, 0.55, 0.44, 0.75);
    axe.rotation.z = -0.5;
    box(axe, 0.06, 0.8, 0.06, WOOD_LIGHT, 0, 0, 0);
    box(axe, 0.3, 0.2, 0.05, 0xc9ccd4, 0.12, 0.02, 0);
  },

  /** A frame of poles with two hides stretched to dry. Faces +z. */
  hides(g) {
    for (const x of [-0.9, 0.9]) {
      const post = box(g, 0.09, 1.9, 0.09, WOOD_DARK, x, 0, 0);
      post.rotation.z = x < 0 ? -0.06 : 0.06;
    }
    box(g, 2.1, 0.08, 0.08, WOOD, 0, 1.8, 0);
    box(g, 2, 0.07, 0.07, WOOD, 0, 0.35, 0);
    const pelts = [0x8a6a48, 0xa0845c];
    [-0.45, 0.45].forEach((x, i) => {
      const h = group(g, x, 0.5, 0.02);
      box(h, 0.62, 1.05, 0.03, pelts[i]!, 0, 0.08, 0);
      box(h, 0.78, 0.5, 0.03, pelts[i]!, 0, 0.5, 0.005);
      box(h, 0.4, 0.7, 0.035, shade(pelts[i]!, 1.18), 0, 0.28, 0.008);
      for (const [dx, dy] of [[-0.44, 1.06], [0.44, 1.06], [-0.36, 0.06], [0.36, 0.06]] as const) box(h, 0.03, 0.2, 0.03, 0xc9b48a, dx * 0.9, dy, 0);
    });
  },
} satisfies Record<string, Builder>;
