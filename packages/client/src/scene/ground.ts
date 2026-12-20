import type { SceneFloor } from '@aurinor/shared';
import { ball, box, cyl, rng, shade, type Parent } from './build';
import { flower, tuft } from './flora';

/**
 * The slab every diorama stands on, and what covers it. The slab is cut like a piece of the world lifted out:
 * the floor on top, a band of soil or masonry under it, and rough stone hanging below.
 */

interface FloorLook {
  /** Colour of the band right under the floor. */
  band: number;
  /** Outdoors the underside is earth and rock; indoors, foundation stones. */
  built: boolean;
}

const LOOK: Record<SceneFloor, FloorLook> = {
  wood: { band: 0x5a3320, built: true },
  planks: { band: 0x4a2c1c, built: true },
  cobble: { band: 0x4b4a55, built: true },
  slab: { band: 0x33384a, built: true },
  pale: { band: 0x8c8676, built: true },
  tiles: { band: 0x7a5a48, built: true },
  brick: { band: 0x5a3a32, built: true },
  grass: { band: 0x5a4632, built: false },
  moss: { band: 0x3f3a30, built: false },
  rock: { band: 0x35323d, built: false },
  mud: { band: 0x2f3028, built: false },
  dirt: { band: 0x5a4632, built: false },
  sand: { band: 0x9a8458, built: false },
  straw: { band: 0x5a4632, built: false },
};

function slab(g: Parent, type: SceneFloor, r: () => number): void {
  const look = LOOK[type];
  box(g, 10.5, 0.45, 8.5, look.band, 0, -0.55, 0);
  if (look.built) {
    // Foundation: a course of big stones, then the rock it was built on.
    const stone = 0x55525e;
    for (let i = 0; i < 7; i++) box(g, 1.5, 0.4, 0.3, i % 2 ? stone : shade(stone, 0.86), -4.5 + i * 1.5, -0.95, 4.1);
    for (let i = 0; i < 6; i++) box(g, 0.3, 0.4, 1.42, i % 2 ? shade(stone, 0.86) : stone, 5.1, -0.95, -3.55 + i * 1.42);
    box(g, 10.2, 0.4, 8.2, shade(stone, 0.7), 0, -0.95, 0);
  } else {
    box(g, 10.2, 0.4, 8.2, shade(look.band, 0.74), 0, -0.95, 0);
  }
  // Rough rock under it all, deeper toward the middle: the piece of world looks torn out, not sawn.
  const rock = look.built ? 0x3d3a45 : shade(look.band, 0.55);
  for (let i = 0; i < 16; i++) {
    const x = -4.3 + r() * 8.6;
    const z = -3.3 + r() * 6.6;
    const edge = Math.max(Math.abs(x) / 5, Math.abs(z) / 4);
    const depth = 0.5 + (1 - edge) * 1.5 * (0.6 + r() * 0.6);
    const chunk = box(g, 1.6 + r() * 1.6, depth, 1.4 + r() * 1.4, i % 3 ? rock : shade(rock, 1.2), x, -0.95 - depth, z);
    chunk.rotation.y = r() * 0.5;
    chunk.castShadow = false;
  }
  // The two sides that face the viewer always get stone, whatever the dice said.
  for (let i = 0; i < 6; i++) {
    const depth = 0.5 + r() * 1.1;
    box(g, 1.3 + r() * 1.2, depth, 1, shade(rock, 0.9 + r() * 0.3), -3.9 + i * 1.5 + r() * 0.4, -0.95 - depth, 3.3 - r() * 0.4).castShadow = false;
    const d2 = 0.5 + r() * 1.1;
    box(g, 1, d2, 1.2 + r() * 1.1, shade(rock, 0.9 + r() * 0.3), 4.3 - r() * 0.4, -0.95 - d2, -3 + i * 1.2 + r() * 0.3).castShadow = false;
  }
}

/** Where the scatter of the ground may fall: anywhere but the exit markers and what the scenery says is taken. */
type Spot = (x: number, z: number) => boolean;

function sprinkle(count: number, r: () => number, ok: Spot, place: (x: number, z: number) => void): void {
  let placed = 0;
  for (let tries = 0; placed < count && tries < count * 8; tries++) {
    const x = -4.8 + r() * 9.6;
    const z = -3.8 + r() * 7.6;
    if (!ok(x, z)) continue;
    place(x, z);
    placed++;
  }
}

/** Lays the floor of a scenery. `ok` keeps the small scatter off the exits and the paths. */
export function floor(g: Parent, type: SceneFloor, seed: number, ok: Spot = () => true): void {
  const r = rng(seed * 31 + 5);
  slab(g, type, r);
  const flat = (w: number, d: number, color: number, x: number, z: number, y = 0): void => {
    box(g, w, 0.03, d, color, x, y - 0.03, z).castShadow = false;
  };
  const patch = (radius: number, color: number, x: number, z: number): void => {
    const p = cyl(g, radius, radius, 0.02, color, x, -0.012, z, 9);
    p.scale.z = 0.6 + r() * 0.5;
    p.rotation.y = r() * 3;
    p.castShadow = false;
  };

  if (type === 'wood') {
    for (let i = 0; i < 10; i++) {
      const tone = [0xa9653a, 0x9b5a33, 0xb06c40][Math.floor(r() * 3)]!;
      box(g, 0.97, 0.1, 8, tone, -4.5 + i, -0.1, 0);
      // Board ends and a nail or two.
      const cut = -3 + r() * 6;
      flat(0.97, 0.04, 0x6a3d24, -4.5 + i, cut);
      if (r() < 0.6) flat(0.97, 0.04, 0x6a3d24, -4.5 + i, cut > 0 ? cut - 3.2 : cut + 3.2);
    }
  } else if (type === 'planks') {
    for (let j = 0; j < 7; j++) {
      const tone = [0x6e452c, 0x623c26, 0x7a4e32][Math.floor(r() * 3)]!;
      box(g, 10, 0.1, 1.1, tone, 0, -0.1, -3.43 + j * 1.143);
      const cut = -4 + r() * 8;
      flat(0.05, 1.1, 0x3a2418, cut, -3.43 + j * 1.143);
    }
  } else if (type === 'cobble' || type === 'slab' || type === 'pale' || type === 'tiles') {
    const tones = {
      cobble: [0x8c8a92, 0x7d7b85, 0x96939c, 0x74727c],
      slab: [0x565c70, 0x4c5266, 0x5e6478],
      pale: [0xd6cfbc, 0xc8c0ab, 0xddd6c4],
      tiles: [0xb86a4a, 0xe2d3b4],
    }[type];
    for (let i = 0; i < 10; i++) {
      for (let j = 0; j < 8; j++) {
        const tone = type === 'tiles' ? tones[(i + j) % 2]! : type === 'cobble' ? tones[Math.floor(r() * tones.length)]! : tones[(i + j) % 2]!;
        // A worn stone here and there sits a hair lower, or has moss in it.
        const worn = type === 'cobble' && r() < 0.1;
        box(g, 0.96, 0.1, 0.96, worn ? shade(tone, 0.8) : tone, -4.5 + i, worn ? -0.13 : -0.1, -3.5 + j);
        if (type === 'cobble' && r() < 0.05) flat(0.5, 0.5, 0x6a8a4e, -4.5 + i + 0.2, -3.5 + j - 0.2);
      }
    }
    if (type === 'pale') {
      // A border of darker stone, as in a floor that was laid to be looked at.
      flat(9.4, 0.08, 0xa89a78, 0, -3.5);
      flat(9.4, 0.08, 0xa89a78, 0, 3.5);
      flat(0.08, 7.08, 0xa89a78, -4.7, 0);
      flat(0.08, 7.08, 0xa89a78, 4.7, 0);
    }
  } else if (type === 'brick') {
    for (let j = 0; j < 12; j++) {
      const shift = j % 2 ? 0.55 : 0;
      for (let i = -1; i < 9; i++) {
        const x0 = -5 + i * 1.1 + shift;
        const from = Math.max(-5, x0);
        const to = Math.min(5, x0 + 1.06);
        if (to - from < 0.1) continue;
        const tone = [0x9a5a48, 0x8a4e40, 0xa4644e, 0x7e483c][Math.floor(r() * 4)]!;
        box(g, to - from, 0.1, 0.62, tone, (from + to) / 2, -0.1, -3.67 + j * 0.667);
      }
    }
  } else {
    const top = { grass: 0x6fa04e, moss: 0x4f6a40, rock: 0x5a5665, mud: 0x55634a, dirt: 0x9a7d58, sand: 0xd8c48c, straw: 0x8a6e4a }[type];
    box(g, 10, 0.1, 8, top, 0, -0.1, 0);
    // A lip of the same ground over the edge that faces the viewer.
    box(g, 10.6, 0.16, 0.14, shade(top, 0.92), 0, -0.14, 4.2).castShadow = false;
    box(g, 0.14, 0.16, 8.3, shade(top, 0.92), 5.2, -0.14, 0).castShadow = false;
    for (let i = 0; i < 9; i++) patch(0.6 + r() * 1.1, shade(top, i % 2 ? 1.07 : 0.93), -4 + r() * 8, -3 + r() * 6);
    if (type === 'grass' || type === 'moss') {
      const blade = shade(top, type === 'grass' ? 1.25 : 1.35);
      sprinkle(type === 'grass' ? 34 : 18, r, ok, (x, z) => tuft(g, x, z, 0.8 + r() * 0.7, r() < 0.3 ? shade(top, 0.8) : blade));
      if (type === 'grass') sprinkle(7, r, ok, (x, z) => flower(g, x, z, [0xf4d35e, 0xffffff, 0xf28ea0][Math.floor(r() * 3)]!));
      sprinkle(4, r, ok, (x, z) => (ball(g, 0.1 + r() * 0.08, 0x8a8790, x, 0.03, z).castShadow = false));
    } else if (type === 'rock') {
      for (let i = 0; i < 7; i++) {
        const crack = box(g, 0.9 + r() * 1.6, 0.02, 0.05, 0x2f2c36, -4 + r() * 8, -0.015, -3 + r() * 6);
        crack.rotation.y = r() * 3;
        crack.castShadow = false;
      }
      sprinkle(10, r, ok, (x, z) => (ball(g, 0.08 + r() * 0.12, shade(top, 0.8 + r() * 0.5), x, 0.03, z).castShadow = false));
    } else if (type === 'mud') {
      for (let i = 0; i < 4; i++) patch(0.4 + r() * 0.5, 0x2c3a3a, -4 + r() * 8, -3 + r() * 6);
      sprinkle(10, r, ok, (x, z) => tuft(g, x, z, 0.7 + r() * 0.5, 0x7a8a4e));
    } else if (type === 'dirt') {
      sprinkle(12, r, ok, (x, z) => (ball(g, 0.07 + r() * 0.09, 0x8a8278, x, 0.03, z).castShadow = false));
      sprinkle(8, r, ok, (x, z) => tuft(g, x, z, 0.6 + r() * 0.4, 0x8a9a4e));
    } else if (type === 'sand') {
      for (let i = 0; i < 9; i++) {
        const ripple = box(g, 1.2 + r() * 1.8, 0.02, 0.06, 0xe6d6a4, -4 + r() * 8, -0.015, -3.4 + i * 0.8);
        ripple.rotation.y = -0.15 + r() * 0.3;
        ripple.castShadow = false;
      }
      sprinkle(8, r, ok, (x, z) => (ball(g, 0.06 + r() * 0.05, 0xf1ead8, x, 0.02, z).castShadow = false));
    } else if (type === 'straw') {
      for (let i = 0; i < 46; i++) {
        const straw = box(g, 0.5 + r() * 0.5, 0.02, 0.05, r() < 0.5 ? 0xd9b85a : 0xc4a04a, -4.6 + r() * 9.2, -0.015, -3.6 + r() * 7.2);
        straw.rotation.y = r() * 3;
        straw.castShadow = false;
      }
    }
  }
}
