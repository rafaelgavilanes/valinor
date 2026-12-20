import type { PieceName, SceneProp } from '@aurinor/shared';
import { ball, box, cone, cyl, flame, group, hex, lumeLight, rng, roof, shade, type Builder, type Parent, type SceneParts } from './build';
import { bush as shrub, plant, stone } from './flora';
import { DEEP_PIECES } from './pieces-deep';
import { MORE_PIECES } from './pieces-more';
import { TOWN_PIECES } from './pieces-town';
import { WILD_PIECES } from './pieces-wild';

/**
 * The library of scenery pieces. Each builder draws around the origin of the group
 * it receives; the stage places, turns and scales that group as the area file says.
 * The first pieces of the game live here; the rest are in pieces-town, pieces-wild and pieces-deep.
 */

const WOOD = 0x8a5a36;
const WOOD_DARK = 0x6a452a;
const WOOD_LIGHT = 0xa5633a;
const STONE = 0x8d8a94;
const STONE_DARK = 0x6e6b76;
const IRON = 0x4a4a52;
const STEEL = 0xc9ccd4;
const BONE = 0xe8e2d0;
const GOLD = 0xd9b04a;

const FIRST_PIECES = {
  table(g) {
    box(g, 1.7, 0.1, 1, WOOD_LIGHT, 0, 0.6, 0);
    for (const [a, b] of [[-0.7, -0.4], [0.7, -0.4], [-0.7, 0.4], [0.7, 0.4]] as const) box(g, 0.1, 0.6, 0.1, WOOD_DARK, a, 0, b);
    box(g, 0.4, 0.34, 0.4, 0x80492a, -0.3, 0, 0.85);
    box(g, 0.4, 0.34, 0.4, 0x80492a, 0.4, 0, -0.85);
    cyl(g, 0.2, 0.2, 0.03, 0xe9e1cb, -0.35, 0.7, 0);
    cyl(g, 0.2, 0.2, 0.03, 0xe9e1cb, 0.4, 0.7, 0.1);
    cyl(g, 0.07, 0.07, 0.16, 0xc9a24a, 0, 0.7, -0.25, 8);
  },

  bench(g) {
    box(g, 1.6, 0.1, 0.42, WOOD_LIGHT, 0, 0.36, 0);
    box(g, 0.12, 0.36, 0.36, WOOD_DARK, -0.65, 0, 0);
    box(g, 0.12, 0.36, 0.36, WOOD_DARK, 0.65, 0, 0);
  },

  barrel(g) {
    cyl(g, 0.36, 0.36, 0.85, 0x9a5a2e, 0, 0, 0);
    cyl(g, 0.38, 0.38, 0.08, IRON, 0, 0.15, 0);
    cyl(g, 0.38, 0.38, 0.08, IRON, 0, 0.62, 0);
  },

  crate(g) {
    box(g, 0.8, 0.7, 0.8, 0x9b6a3c, 0, 0, 0);
    box(g, 0.86, 0.1, 0.86, WOOD_DARK, 0, 0.3, 0);
    box(g, 0.5, 0.45, 0.5, 0xa87644, 0.12, 0.7, -0.08).rotation.y = 0.4;
  },

  counter(g) {
    box(g, 3.2, 1, 0.8, 0x8a4b2a, 0, 0, 0);
    box(g, 3.4, 0.1, 1.05, 0xb06a3c, 0, 1, 0);
    cyl(g, 0.07, 0.07, 0.16, 0xc9a24a, 0.7, 1.1, 0.1, 8);
    box(g, 0.34, 0.24, 0.26, 0x6e665f, -0.9, 1.1, 0);
  },

  fireplace(g, parts) {
    box(g, 2.4, 2.3, 0.8, 0x6e665f, 0, 0, 0);
    box(g, 1.4, 1.15, 0.1, 0x1b1310, 0, 0, 0.43);
    box(g, 2.7, 0.2, 0.95, 0x5b534d, 0, 2.3, 0.05);
    box(g, 1.5, 0.7, 0.5, 0x6e665f, 0, 2.5, -0.15);
    flame(g, parts, 0, 0.05, 0.55, 1, 14);
  },

  torch(g, parts) {
    box(g, 0.1, 0.5, 0.1, 0x5a3a22, 0, 1.5, 0.08);
    flame(g, parts, 0, 2, 0.08, 0.45, 7);
  },

  campfire(g, parts) {
    cyl(g, 0.55, 0.55, 0.06, 0x2a2422, 0, 0, 0, 8);
    for (const a of [0, 1.26, 2.51, 3.77, 5.03]) ball(g, 0.17, 0x55515c, Math.cos(a) * 0.6, 0.1, Math.sin(a) * 0.6).scale.y = 0.7;
    const a = cyl(g, 0.07, 0.07, 0.9, WOOD_DARK, 0, 0.1, 0, 5);
    a.rotation.z = 1.2;
    const b = cyl(g, 0.07, 0.07, 0.9, WOOD_DARK, 0, 0.1, 0, 5);
    b.rotation.x = 1.2;
    flame(g, parts, 0, 0.08, 0, 0.8, 12);
  },

  forge(g, parts) {
    box(g, 2.2, 1, 1.3, 0x55504f, 0, 0, 0);
    box(g, 1.6, 0.1, 0.8, 0xff6a1c, 0, 1, 0, true);
    box(g, 2.4, 0.9, 1.4, 0x3f3b3b, 0, 2.1, -0.05);
    box(g, 0.5, 1.2, 0.5, 0x3f3b3b, 0, 3, -0.3);
    flame(g, parts, 0, 1.05, 0, 0.7, 12);
  },

  anvil(g) {
    box(g, 0.5, 0.5, 0.4, 0x3b3b42, 0, 0, 0);
    box(g, 1, 0.22, 0.42, 0x6b6b75, 0, 0.5, 0);
    box(g, 0.3, 0.14, 0.3, 0x6b6b75, 0.6, 0.54, 0);
  },

  'weapon-rack'(g) {
    box(g, 2.2, 0.12, 0.12, WOOD_DARK, 0, 1.5, 0);
    box(g, 0.12, 1.6, 0.12, WOOD_DARK, -1, 0, 0);
    box(g, 0.12, 1.6, 0.12, WOOD_DARK, 1, 0, 0);
    for (let i = 0; i < 3; i++) {
      box(g, 0.1, 1, 0.06, STEEL, -0.6 + i * 0.45, 0.45, 0.08);
      box(g, 0.3, 0.07, 0.08, WOOD, -0.6 + i * 0.45, 1.3, 0.08);
    }
    cyl(g, 0.04, 0.04, 1.5, WOOD, 0.75, 0.1, 0.08, 5);
    cone(g, 0.08, 0.24, STEEL, 0.75, 1.6, 0.08, 4);
  },

  target(g) {
    cyl(g, 0.07, 0.09, 1.3, WOOD_DARK, 0, 0, 0, 6);
    box(g, 1.1, 0.1, 0.1, WOOD_DARK, 0, 0.95, 0);
    cyl(g, 0.3, 0.36, 0.7, 0xd8b45a, 0, 0.55, 0, 8);
    ball(g, 0.26, 0xe2c26a, 0, 1.5, 0);
    cyl(g, 0.3, 0.26, 0.22, 0x7d8088, 0, 1.6, 0, 8);
    ball(g, 0.04, 0x2a2422, -0.09, 1.52, 0.23, true);
    ball(g, 0.04, 0x2a2422, 0.09, 1.52, 0.23, true);
  },

  well(g) {
    cyl(g, 0.75, 0.8, 0.6, STONE, 0, 0, 0);
    cyl(g, 0.6, 0.6, 0.05, 0x3f7fa5, 0, 0.52, 0);
    box(g, 0.1, 1.3, 0.1, WOOD_DARK, -0.65, 0.5, 0);
    box(g, 0.1, 1.3, 0.1, WOOD_DARK, 0.65, 0.5, 0);
    roof(g, 1.7, 0.5, 0x8a4b2a, 0, 1.8, 0);
  },

  fountain(g, parts) {
    cyl(g, 1.05, 1.15, 0.4, 0xb9b2a4, 0, 0, 0, 12);
    cyl(g, 0.9, 0.9, 0.06, 0x5fb0c8, 0, 0.36, 0, 12);
    cyl(g, 0.22, 0.3, 0.9, 0xcfc8b8, 0, 0.3, 0, 8);
    cyl(g, 0.5, 0.2, 0.16, 0xcfc8b8, 0, 1.2, 0, 8);
    cyl(g, 0.42, 0.42, 0.05, 0x8fd4e0, 0, 1.33, 0, 8);
    ball(g, 0.13, 0xffe9a8, 0, 1.52, 0, true);
    lumeLight(g, parts, 0, 1.7, 0.2, 6);
  },

  stall(g, _parts, prop) {
    const cloth = hex(prop.color, 0xd8563e);
    box(g, 1.8, 0.8, 0.9, WOOD, 0, 0, 0);
    box(g, 2, 0.1, 1.3, cloth, 0, 1.7, 0);
    box(g, 2, 0.24, 0.06, shade(cloth, 0.8), 0, 1.5, 0.65);
    box(g, 0.08, 1.7, 0.08, WOOD_DARK, -0.85, 0, 0.5);
    box(g, 0.08, 1.7, 0.08, WOOD_DARK, 0.85, 0, 0.5);
    ball(g, 0.16, 0xe0763a, -0.3, 0.95, 0.1);
    ball(g, 0.16, 0xd94a3a, 0.2, 0.95, 0);
    ball(g, 0.14, 0x7fae45, 0.55, 0.93, 0.15);
  },

  'lamp-post'(g, parts) {
    cyl(g, 0.05, 0.07, 1.9, 0x3a3a44, 0, 0, 0, 6);
    box(g, 0.3, 0.06, 0.3, 0x3a3a44, 0, 1.88, 0);
    ball(g, 0.17, 0xffd98a, 0, 2.08, 0, true);
    lumeLight(g, parts, 0, 2.2, 0.2, 5);
  },

  sign(g) {
    box(g, 0.1, 1.1, 0.1, WOOD_DARK, 0, 0, 0);
    box(g, 1, 0.6, 0.08, 0xc9a66a, 0, 0.9, 0.06);
    box(g, 0.7, 0.05, 0.02, 0x5a3a22, 0, 1.28, 0.11);
    box(g, 0.6, 0.05, 0.02, 0x5a3a22, -0.05, 1.14, 0.11);
    box(g, 0.66, 0.05, 0.02, 0x5a3a22, 0, 1.0, 0.11);
  },

  banner(g, _parts, prop) {
    const cloth = hex(prop.color, 0xb23a2e);
    box(g, 1.1, 0.08, 0.08, WOOD_DARK, 0, 2.7, 0.06);
    box(g, 0.9, 1.3, 0.05, cloth, 0, 1.4, 0.06);
    box(g, 0.9, 0.12, 0.06, GOLD, 0, 1.4, 0.065);
    box(g, 0.3, 0.3, 0.06, shade(cloth, 1.35), 0, 1.9, 0.07).rotation.z = Math.PI / 4;
  },

  bell(g) {
    box(g, 0.14, 2.2, 0.14, WOOD_DARK, -0.6, 0, 0);
    box(g, 0.14, 2.2, 0.14, WOOD_DARK, 0.6, 0, 0);
    box(g, 1.5, 0.14, 0.18, WOOD_DARK, 0, 2.2, 0);
    cyl(g, 0.16, 0.36, 0.5, 0xc9963a, 0, 1.55, 0, 8);
    cyl(g, 0.4, 0.4, 0.07, 0xb5822e, 0, 1.5, 0, 8);
    ball(g, 0.07, 0x6e5a2a, 0, 1.42, 0);
  },

  rug(g, _parts, prop) {
    const cloth = hex(prop.color, 0x8a3a3a);
    cyl(g, 1.3, 1.3, 0.03, cloth, 0, 0.005, 0, 14).castShadow = false;
    cyl(g, 0.95, 0.95, 0.035, shade(cloth, 1.25), 0, 0.005, 0, 14).castShadow = false;
    cyl(g, 0.45, 0.45, 0.04, shade(cloth, 0.8), 0, 0.005, 0, 10).castShadow = false;
  },

  bookshelf(g) {
    box(g, 1.9, 2.4, 0.5, 0x6a452a, 0, 0, 0);
    const colors = [0xb23a2e, 0x2e6a8a, 0x3f7a3d, 0xc9a24a, 0x7d4f8a, 0xd8d0c0];
    for (let row = 0; row < 3; row++) {
      box(g, 1.7, 0.06, 0.52, 0x8a5a36, 0, 0.5 + row * 0.7, 0.02);
      for (let i = 0; i < 7; i++) {
        const h = 0.36 + ((i * 7 + row * 3) % 4) * 0.05;
        box(g, 0.18, h, 0.3, colors[(i + row * 2) % colors.length]!, -0.72 + i * 0.24, 0.56 + row * 0.7, 0.14);
      }
    }
  },

  bed(g) {
    box(g, 1, 0.35, 2, WOOD, 0, 0, 0);
    box(g, 0.94, 0.14, 1.9, 0xe2dccb, 0, 0.35, 0);
    box(g, 0.96, 0.08, 1.2, 0x6b7388, 0, 0.47, 0.3);
    box(g, 0.6, 0.12, 0.36, 0xf4efe2, 0, 0.49, -0.7);
    box(g, 1.04, 0.8, 0.1, WOOD_DARK, 0, 0, -1);
  },

  chest(g) {
    box(g, 1.1, 0.6, 0.7, 0x8a5a2e, 0, 0, 0);
    box(g, 1.16, 0.3, 0.76, 0x9a6a36, 0, 0.6, 0);
    box(g, 0.16, 0.92, 0.78, GOLD, 0, 0, 0);
    box(g, 0.14, 0.16, 0.06, 0x3a3a44, 0, 0.5, 0.4);
  },

  altar(g, parts) {
    box(g, 2, 0.25, 1.2, 0xbfb7a6, 0, 0, 0);
    box(g, 1.5, 0.8, 0.8, 0xd4ccb8, 0, 0.25, 0);
    box(g, 1.8, 0.14, 1, 0xe6dfcc, 0, 1.05, 0);
    ball(g, 0.17, 0xffe9a8, 0, 1.4, 0, true);
    cyl(g, 0.05, 0.07, 0.3, GOLD, -0.6, 1.19, 0, 6);
    cyl(g, 0.05, 0.07, 0.3, GOLD, 0.6, 1.19, 0, 6);
    lumeLight(g, parts, 0, 1.7, 0.4, 5);
  },

  tree(g, parts, prop) {
    plant('pine', g, parts, rng(Math.round(prop.at[0] * 131 + prop.at[1] * 977)));
  },

  bush(g) {
    shrub(g, 0, 0, 1);
  },

  rock(g) {
    stone(g, 0, 0, 1);
  },

  log(g) {
    const trunk = cyl(g, 0.28, 0.28, 2.2, 0x7a5232, 0, 0, 0, 8);
    trunk.rotation.z = Math.PI / 2;
    trunk.position.y = 0.28;
    const cut = cyl(g, 0.22, 0.22, 0.02, 0xc9a070, 1.11, 0, 0, 8);
    cut.rotation.z = Math.PI / 2;
    cut.position.y = 0.28;
  },

  pond(g, _parts, prop) {
    // `color` turns it into something else than clean water: a mud wallow, a green slime, a dark pool.
    const water = hex(prop.color, 0x4f9fc4);
    cyl(g, 1.35, 1.35, 0.03, prop.color ? shade(water, 0.7) : 0x3a6a52, 0, 0, 0, 12).castShadow = false;
    cyl(g, 1.2, 1.2, 0.04, water, 0, 0.005, 0, 12).castShadow = false;
    if (prop.color) {
      cyl(g, 0.5, 0.5, 0.045, shade(water, 1.15), 0.3, 0.007, -0.2, 9).castShadow = false;
      cyl(g, 0.24, 0.24, 0.045, shade(water, 0.85), -0.5, 0.008, 0.4, 7).castShadow = false;
    } else {
      cyl(g, 0.22, 0.22, 0.05, 0x5ea551, 0.5, 0.01, 0.3, 7).castShadow = false;
      cyl(g, 0.16, 0.16, 0.05, 0x5ea551, -0.4, 0.01, -0.5, 7).castShadow = false;
    }
  },

  reeds(g, parts, prop) {
    const spots: Array<[number, number, number]> = [[0, 0, 1], [0.22, 0.12, 0.8], [-0.2, 0.1, 0.9], [0.08, -0.2, 0.7], [-0.14, -0.14, 1.1]];
    const stalks = group(g, 0, 0, 0);
    for (const [x, z, s] of spots) {
      cyl(stalks, 0.025, 0.03, 0.9 * s, 0x6f8a3e, x, 0, z, 4);
      cyl(stalks, 0.05, 0.05, 0.2, 0x6a452a, x, 0.9 * s, z, 5);
    }
    stalks.userData.sway = 0.05;
    stalks.userData.phase = prop.at[0] * 1.7 + prop.at[1];
    parts.sway.push(stalks);
  },

  tent(g, _parts, prop) {
    const cloth = hex(prop.color, 0x8a6a4a);
    const body = cyl(g, 0.02, 1.3, 1.5, cloth, 0, 0, 0, 4);
    body.rotation.y = Math.PI / 4;
    box(g, 0.5, 0.8, 0.04, 0x1a1412, 0, 0, 0.93).rotation.x = -0.52;
    cyl(g, 0.03, 0.03, 1.7, WOOD_DARK, 0, 0, 0, 5);
  },

  stalagmite(g) {
    cone(g, 0.3, 1.1, 0x6a6575, 0, 0, 0, 5);
    cone(g, 0.18, 0.6, 0x77727f, 0.34, 0, 0.14, 5);
  },

  bones(g) {
    ball(g, 0.15, BONE, -0.3, 0.13, 0.1);
    box(g, 0.5, 0.07, 0.07, BONE, 0.1, 0, 0);
    box(g, 0.07, 0.07, 0.45, BONE, 0.3, 0, 0.2);
    box(g, 0.34, 0.07, 0.07, BONE, 0, 0, -0.26).rotation.y = 0.6;
  },

  sarcophagus(g) {
    box(g, 1.1, 0.7, 2.3, 0x77757f, 0, 0, 0);
    const lid = box(g, 1.2, 0.14, 2.4, 0x8b8994, 0.25, 0.7, 0.1);
    lid.rotation.y = 0.3;
    box(g, 0.5, 0.05, 1.2, 0x9c9aa6, 0.25, 0.84, 0.1).rotation.y = 0.3;
  },

  throne(g) {
    box(g, 3, 0.3, 2, 0x3c3948, 0, 0, 0);
    box(g, 1.3, 0.6, 1.1, 0x6a5a3a, 0, 0.3, -0.1);
    box(g, 1.3, 2, 0.25, 0x6a5a3a, 0, 0.9, -0.6);
    box(g, 0.2, 0.9, 1.1, 0x8a7a4a, -0.7, 0.9, -0.1);
    box(g, 0.2, 0.9, 1.1, 0x8a7a4a, 0.7, 0.9, -0.1);
    ball(g, 0.16, BONE, -0.6, 3, -0.6);
    ball(g, 0.16, BONE, 0.6, 3, -0.6);
  },

  bars(g) {
    box(g, 2.4, 0.1, 0.1, 0x2c2f3a, 0, 2.3, 0);
    box(g, 2.4, 0.1, 0.1, 0x2c2f3a, 0, 0, 0);
    for (let i = 0; i < 8; i++) cyl(g, 0.05, 0.05, 2.3, 0x2c2f3a, -1.05 + i * 0.3, 0, 0, 6);
  },
} satisfies Record<string, Builder>;

export const PIECE_BUILDERS: Record<PieceName, Builder> = { ...FIRST_PIECES, ...TOWN_PIECES, ...WILD_PIECES, ...DEEP_PIECES, ...MORE_PIECES };

export function buildPiece(parent: Parent, parts: SceneParts, prop: SceneProp): void {
  const g = group(parent, prop.at[0], 0, prop.at[1]);
  g.rotation.y = ((prop.rot ?? 0) * Math.PI) / 180;
  g.scale.setScalar(prop.scale ?? 1);
  PIECE_BUILDERS[prop.piece](g, parts, prop);
  if (prop.tap) {
    g.userData.cmd = prop.tap;
    parts.taps.push(g);
  }
}
