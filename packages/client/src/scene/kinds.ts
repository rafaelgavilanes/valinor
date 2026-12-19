import type { Direction, SceneKind, SceneSpec } from '@aurinor/shared';
import { ball, box, cone, cyl, flame, group, lumeLight, rng, roof, shade, type Parent, type SceneParts } from './build';
import { PIECE_BUILDERS } from './pieces';

/** Light and backdrop of a scenery. */
export interface Env {
  ambient: number;
  sun: number;
  /** Inner and outer colours of the backdrop gradient. */
  bg: [string, string];
  /** Indoor sceneries have walls at the back and on the left, with doors where the exits are. */
  indoor: boolean;
  /** How doors in the walls look. */
  door: 'wood' | 'hole' | 'none';
}

export interface KindContext {
  parts: SceneParts;
  spec: SceneSpec;
  exits: Direction[];
  /** Deterministic random numbers for this room. */
  random: () => number;
  /** True when automatic decoration may stand at (x, z): off the paths, the props and the middle of the room. */
  free(x: number, z: number, radius?: number): boolean;
}

type FloorType = 'wood' | 'cobble' | 'slab' | 'pale' | 'grass' | 'rock' | 'mud' | 'dirt';

function floor(g: Parent, type: FloorType): void {
  const base = { wood: 0x5a3320, cobble: 0x4b4a55, slab: 0x33384a, pale: 0x8c8676, grass: 0x3d5a33, rock: 0x35323d, mud: 0x2f3a2c, dirt: 0x5a4632 }[type];
  box(g, 10.5, 0.6, 8.5, base, 0, -0.7, 0);
  if (type === 'wood') {
    for (let i = 0; i < 10; i++) box(g, 0.97, 0.1, 8, i % 2 ? 0xa9653a : 0x9b5a33, -4.5 + i, -0.1, 0);
  } else if (type === 'cobble' || type === 'slab' || type === 'pale') {
    const tones = { cobble: [0x8c8a92, 0x7d7b85], slab: [0x565c70, 0x4c5266], pale: [0xd6cfbc, 0xc8c0ab] }[type] as [number, number];
    for (let i = 0; i < 10; i++) for (let j = 0; j < 8; j++) box(g, 0.96, 0.1, 0.96, tones[(i + j) % 2]!, -4.5 + i, -0.1, -3.5 + j);
  } else {
    const top = { grass: 0x6fa04e, rock: 0x5a5665, mud: 0x55634a, dirt: 0x9a7d58 }[type];
    box(g, 10, 0.1, 8, top, 0, -0.1, 0);
  }
}

function walls(g: Parent, color: number, trim: number): void {
  box(g, 10.3, 3, 0.3, color, -0.15, 0, -4.15);
  box(g, 0.3, 3, 8, color, -5.15, 0, 0);
  box(g, 10.5, 0.22, 0.5, trim, -0.15, 3, -4.15);
  box(g, 0.5, 0.22, 8.2, trim, -5.15, 3, 0);
  const r = rng(color);
  const brick = shade(color, 0.88);
  for (let i = 0; i < 14; i++) box(g, 0.5, 0.22, 0.04, brick, -4.4 + r() * 8.8, 0.3 + r() * 2.3, -3.99);
  for (let i = 0; i < 10; i++) box(g, 0.04, 0.22, 0.5, brick, -4.99, 0.3 + r() * 2.3, -3.4 + r() * 6.8);
}

/** Worn ground from the middle of the room to each side that has a way out. */
function paths(g: Parent, ctx: KindContext, color: number): void {
  const sides = ctx.spec.paths ?? ctx.exits;
  const strip = (w: number, d: number, x: number, z: number): void => {
    box(g, w, 0.03, d, color, x, 0, z).castShadow = false;
  };
  if (sides.includes('north')) strip(1.6, 4, 0, -2);
  if (sides.includes('south')) strip(1.6, 4, 0, 2);
  if (sides.includes('east')) strip(5, 1.6, 2.5, 0);
  if (sides.includes('west')) strip(5, 1.6, -2.5, 0);
  if (sides.some((s) => s !== 'up' && s !== 'down')) cyl(g, 1.15, 1.15, 0.03, color, 0, 0, 0, 10).castShadow = false;
}

function tree(g: Parent, x: number, z: number, s: number): void {
  const t = group(g, x, 0, z);
  t.scale.setScalar(s);
  PIECE_BUILDERS.tree(t, { fires: [], lights: [], taps: [], floaters: [] }, { piece: 'tree', at: [x, z] });
}

function rock(g: Parent, x: number, z: number, s: number, color = 0x8a8790): void {
  ball(g, 0.4 * s, color, x, 0.18 * s, z).scale.y = 0.65;
}

/**
 * Tries random spots until `count` of them are free. Tall things mostly keep out of the
 * corner nearest to the camera, where they would hide the room.
 */
function scatter(ctx: KindContext, count: number, radius: number, place: (x: number, z: number, r: () => number) => void, tall = false): void {
  let placed = 0;
  for (let tries = 0; placed < count && tries < count * 25; tries++) {
    const x = -(4.9 - radius) + ctx.random() * (9.8 - 2 * radius);
    const z = -(3.9 - radius) + ctx.random() * (7.8 - 2 * radius);
    if (!ctx.free(x, z, radius)) continue;
    if (tall && x > 1 && z > 1 && ctx.random() < 0.8) continue;
    place(x, z, ctx.random);
    placed++;
  }
}

function facade(g: Parent, x: number, width: number, wall: number, roofColor: number, door: boolean): void {
  box(g, width, 2.7, 0.9, wall, x, 0, -3.9);
  roof(g, width + 0.4, 1.3, roofColor, x, 2.7, -3.9);
  if (door) box(g, 1.1, 1.8, 0.1, 0x7a4a2a, x + width * 0.12, 0, -3.42);
  box(g, 0.9, 0.8, 0.1, 0x6ea0b8, x - width * 0.28, 1, -3.42);
}

function wallTorches(g: Parent, ctx: KindContext, light: number): void {
  for (const x of [-2.8, 2.6]) {
    box(g, 0.1, 0.5, 0.1, 0x5a3a22, x, 1.5, -3.9);
    flame(g, ctx.parts, x, 2, -3.9, 0.45, light);
  }
}

export const KIND_BUILDERS: Record<SceneKind, (g: Parent, ctx: KindContext) => Env> = {
  tavern(g, ctx) {
    floor(g, 'wood');
    walls(g, 0x8f8579, 0x6a3d24);
    PIECE_BUILDERS.fireplace(group(g, -2.4, 0, -3.65), ctx.parts, { piece: 'fireplace', at: [-2.4, -3.65] });
    box(g, 0.9, 1.3, 0.05, 0xb23a2e, 0.9, 1.4, -3.97);
    box(g, 0.9, 1.3, 0.05, 0x2e6a8a, 2.4, 1.4, -3.97);
    PIECE_BUILDERS.barrel(group(g, -4.3, 0, -3.3), ctx.parts, { piece: 'barrel', at: [0, 0] });
    PIECE_BUILDERS.barrel(group(g, -4.3, 0, -2.4), ctx.parts, { piece: 'barrel', at: [0, 0] });
    return { ambient: 0.62, sun: 0.55, bg: ['#3a2a22', '#15101a'], indoor: true, door: 'wood' };
  },

  shop(g) {
    floor(g, 'slab');
    walls(g, 0x7b7470, 0x4a3324);
    // Shelves along the back wall, with a few wares.
    for (const y of [1.1, 1.9]) box(g, 4.2, 0.08, 0.4, 0x6a452a, 2.3, y, -3.8);
    const wares = [0xb23a2e, 0xc9a24a, 0x2e6a8a, 0xd8d0c0, 0x7fae45, 0x9a52c2];
    for (let i = 0; i < 6; i++) box(g, 0.34, 0.3 + (i % 3) * 0.08, 0.26, wares[i]!, 0.6 + i * 0.65, i % 2 ? 1.18 : 1.98, -3.8);
    return { ambient: 0.6, sun: 0.52, bg: ['#3a2622', '#14101a'], indoor: true, door: 'wood' };
  },

  temple(g, ctx) {
    floor(g, 'pale');
    walls(g, 0xcfc6b0, 0xa89a78);
    // Columns along the two walls only: one in front would hide the room.
    for (const [x, z] of [[-4.3, -3.3], [-1.5, -3.4], [1.5, -3.4], [4.2, -3.4], [-4.4, 1.7]] as const) {
      cyl(g, 0.34, 0.38, 3, 0xe6dfcc, x, 0, z, 8);
      box(g, 0.9, 0.18, 0.9, 0xbfb7a6, x, 0, z);
      box(g, 0.9, 0.18, 0.9, 0xbfb7a6, x, 3, z);
    }
    // A vein of lume runs across the back wall.
    const vein = rng(7);
    for (let i = 0; i < 9; i++) box(g, 0.5, 0.07, 0.03, 0xffe9a8, -3.6 + i * 0.85, 1.2 + vein() * 1.2, -3.98, true);
    lumeLight(g, ctx.parts, 0, 2.2, -2.6, 5);
    return { ambient: 0.82, sun: 0.75, bg: ['#5a5340', '#1a1812'], indoor: true, door: 'wood' };
  },

  guild(g, ctx) {
    floor(g, 'slab');
    walls(g, 0x5a5f78, 0x3a3d52);
    box(g, 10.3, 0.5, 0.06, 0x7a6a3a, -0.15, 0.9, -3.98);
    for (const x of [-4.2, 4.2]) {
      box(g, 0.6, 3, 0.6, 0x6a6f88, x, 0, -3.7);
      box(g, 0.8, 0.2, 0.8, 0x7a6a3a, x, 3, -3.7);
    }
    box(g, 2.4, 1.1, 0.06, 0x2a2e40, 2.2, 1.6, -3.97);
    box(g, 2.2, 0.9, 0.05, 0x8fb0c8, 2.2, 1.7, -3.95, true);
    lumeLight(g, ctx.parts, 2.2, 2, -3, 4);
    return { ambient: 0.62, sun: 0.5, bg: ['#2a3050', '#0e1018'], indoor: true, door: 'wood' };
  },

  house(g, ctx) {
    floor(g, 'wood');
    walls(g, 0xa89880, 0x6a4a32);
    box(g, 1.5, 1.2, 0.06, 0x5a3a22, 2.4, 1.2, -3.97);
    box(g, 1.3, 1, 0.05, 0xbfd8e8, 2.4, 1.3, -3.95, true);
    box(g, 0.06, 1, 0.07, 0x5a3a22, 2.4, 1.3, -3.94);
    box(g, 1.3, 0.06, 0.07, 0x5a3a22, 2.4, 1.77, -3.94);
    box(g, 1.6, 0.08, 0.4, 0x6a452a, -2.6, 1.7, -3.8);
    cyl(g, 0.12, 0.16, 0.3, 0xb0563a, -3.1, 1.78, -3.8, 7);
    cyl(g, 0.1, 0.1, 0.22, 0xc9a24a, -2.3, 1.78, -3.8, 7);
    lumeLight(g, ctx.parts, 2.4, 2, -3, 3.5);
    return { ambient: 0.68, sun: 0.55, bg: ['#3a3026', '#14110e'], indoor: true, door: 'wood' };
  },

  street(g, ctx) {
    floor(g, 'cobble');
    facade(g, -2.7, 4.2, 0xdccba4, 0xa8452f, !ctx.exits.includes('north'));
    facade(g, 2.6, 4, 0xc9b89a, 0x6a5a7a, false);
    return { ambient: 0.85, sun: 1, bg: ['#39507a', '#151a2a'], indoor: false, door: 'none' };
  },

  square(g, ctx) {
    floor(g, 'cobble');
    box(g, 4.2, 2.7, 0.9, 0xdccba4, -3, 0, -3.9);
    roof(g, 4.6, 1.3, 0xa8452f, -3, 2.7, -3.9);
    box(g, 0.9, 0.8, 0.1, 0x6ea0b8, -3.9, 1, -3.42);
    box(g, 0.9, 0.5, 0.08, 0xe8c170, -2.2, 1.7, -3.4);
    box(g, 3.6, 2.4, 0.9, 0xc9b89a, 3.2, 0, -3.9);
    roof(g, 4, 1.2, 0x6a5a7a, 3.2, 2.4, -3.9);
    box(g, 0.9, 0.8, 0.1, 0x6ea0b8, 3.9, 1, -3.42);
    // A ring of darker stones marks the middle of the square.
    cyl(g, 2.4, 2.4, 0.02, 0x6e6c78, 0, 0, 0.4, 14).castShadow = false;
    cyl(g, 2.1, 2.1, 0.025, 0x8c8a92, 0, 0, 0.4, 14).castShadow = false;
    void ctx;
    return { ambient: 0.85, sun: 1, bg: ['#39507a', '#151a2a'], indoor: false, door: 'none' };
  },

  gate(g, ctx) {
    floor(g, 'grass');
    paths(g, ctx, 0xb89466);
    for (const x of [-2.2, 2.2]) {
      box(g, 1.7, 4, 1.5, 0x8f8c96, x, 0, -3.3);
      for (const a of [-0.6, 0, 0.6]) box(g, 0.4, 0.4, 1.5, 0x7d7a85, x + a, 4, -3.3);
    }
    box(g, 2.8, 1, 0.9, 0x8f8c96, 0, 3, -3.3);
    box(g, 2.2, 2.8, 0.6, 0x8f8c96, -4, 0, -3.4);
    box(g, 2.2, 2.8, 0.6, 0x8f8c96, 4, 0, -3.4);
    box(g, 0.1, 1.2, 0.9, 0xb23a2e, -2.2, 2.3, -2.5);
    box(g, 0.1, 1.2, 0.9, 0xb23a2e, 2.2, 2.3, -2.5);
    if (!ctx.exits.includes('north')) {
      // A closed gate: heavy planks with iron bands.
      box(g, 2.7, 3, 0.2, 0x6a452a, 0, 0, -3.1);
      for (const y of [0.6, 1.5, 2.4]) box(g, 2.7, 0.14, 0.24, 0x3a3a44, 0, y, -3.1);
    }
    scatter(ctx, 3, 1.1, (x, z, r) => tree(g, x, z, 0.9 + r() * 0.4), true);
    scatter(ctx, 2, 0.6, (x, z, r) => rock(g, x, z, 0.6 + r() * 0.5));
    return { ambient: 0.85, sun: 1, bg: ['#4a6a8a', '#151a2a'], indoor: false, door: 'none' };
  },

  forest(g, ctx) {
    floor(g, 'grass');
    paths(g, ctx, 0xa5855c);
    scatter(ctx, 13, 0.9, (x, z, r) => tree(g, x, z, 0.8 + r() * 0.7), true);
    scatter(ctx, 3, 0.6, (x, z, r) => rock(g, x, z, 0.6 + r() * 0.6));
    scatter(ctx, 6, 0.3, (x, z) => {
      cyl(g, 0.04, 0.04, 0.14, 0xf1ead8, x, 0, z, 5);
      ball(g, 0.1, 0xd94a3a, x, 0.2, z).scale.y = 0.6;
    });
    return { ambient: 0.8, sun: 0.95, bg: ['#2f5a4a', '#101a1a'], indoor: false, door: 'none' };
  },

  clearing(g, ctx) {
    floor(g, 'grass');
    paths(g, ctx, 0x8a9a5c);
    const ring: Array<[number, number, number]> = [[-4.3, -3.2, 1.3], [-2.6, -3.5, 1], [-0.9, -3.6, 1.2], [1.6, -3.5, 0.9], [3.6, -3.3, 1.3], [-4.4, -1.3, 1.1], [-4.3, 3, 0.9], [4.4, 3.1, 1]];
    for (const [x, z, s] of ring) if (ctx.free(x, z, 0.9)) tree(g, x, z, s);
    const colors = [0xf4d35e, 0xf28ea0, 0xffffff];
    scatter(ctx, 22, 0.2, (x, z, r) => {
      ball(g, 0.07, colors[Math.floor(r() * 3)]!, x, 0.07, z);
    });
    scatter(ctx, 2, 0.6, (x, z, r) => rock(g, x, z, 0.6 + r() * 0.4));
    return { ambient: 0.95, sun: 1.05, bg: ['#4f7a5a', '#121c1a'], indoor: false, door: 'none' };
  },

  marsh(g, ctx) {
    floor(g, 'mud');
    paths(g, ctx, 0x6a5a40);
    scatter(ctx, 4, 1.3, (x, z, r) => {
      const s = 0.55 + r() * 0.4;
      cyl(g, 1.3 * s, 1.3 * s, 0.03, 0x3d6a66, x, 0, z, 9).castShadow = false;
      cyl(g, 0.2, 0.2, 0.04, 0x6f9a4e, x + 0.4 * s, 0.01, z - 0.3 * s, 6).castShadow = false;
    });
    scatter(ctx, 9, 0.4, (x, z) => PIECE_BUILDERS.reeds(group(g, x, 0, z), ctx.parts, { piece: 'reeds', at: [x, z] }));
    scatter(ctx, 4, 0.9, (x, z, r) => {
      // Dead trees: a bare trunk and two crooked branches.
      const s = 0.8 + r() * 0.5;
      cyl(g, 0.08 * s, 0.16 * s, 1.9 * s, 0x4a4038, x, 0, z, 5);
      cyl(g, 0.04, 0.06, 0.8 * s, 0x4a4038, x + 0.2 * s, 1.2 * s, z, 4).rotation.z = -0.9;
      cyl(g, 0.04, 0.06, 0.6 * s, 0x4a4038, x - 0.18 * s, 1.5 * s, z, 4).rotation.z = 0.8;
    }, true);
    return { ambient: 0.66, sun: 0.6, bg: ['#3a4a48', '#0e1414'], indoor: false, door: 'none' };
  },

  cave(g, ctx) {
    floor(g, 'rock');
    const r = rng(77 + (ctx.spec.seed ?? 0));
    for (let i = 0; i < 10; i++) box(g, 1.05, 2.2 + r() * 1.8, 0.7 + r() * 0.7, i % 2 ? 0x56515f : 0x4a4654, -4.5 + i, 0, -3.9);
    for (let i = 0; i < 8; i++) box(g, 0.7 + r() * 0.7, 2.2 + r() * 1.8, 1.05, i % 2 ? 0x4a4654 : 0x56515f, -4.9, 0, -3.5 + i);
    scatter(ctx, 5, 0.7, (x, z, rr) => {
      cone(g, 0.3 * (0.6 + rr() * 0.6), 1.1 * (0.6 + rr() * 0.6), 0x6a6575, x, 0, z, 5);
    });
    scatter(ctx, 3, 0.5, (x, z, rr) => rock(g, x, z, 0.5 + rr() * 0.5, 0x55515c));
    return { ambient: 0.62, sun: 0.36, bg: ['#2a2838', '#0c0c14'], indoor: true, door: 'none' };
  },

  dungeon(g, ctx) {
    floor(g, 'slab');
    walls(g, 0x5f6474, 0x3a3e4c);
    wallTorches(g, ctx, 8);
    for (let i = 0; i < 7; i++) cyl(g, 0.05, 0.05, 2.3, 0x2c2f3a, -4.9, 0, 1.2 + i * 0.32, 6);
    cyl(g, 0.3, 0.35, 0.5, 0x4a4d5c, 4.2, 0, -3.3, 8);
    return { ambient: 0.6, sun: 0.34, bg: ['#232a40', '#0a0c14'], indoor: true, door: 'wood' };
  },

  crypt(g, ctx) {
    floor(g, 'slab');
    walls(g, 0x4f4a5e, 0x2f2b3a);
    wallTorches(g, ctx, 9);
    // Burial niches in the left wall.
    for (let i = 0; i < 3; i++) {
      box(g, 0.1, 0.7, 1.5, 0x26222e, -4.97, 0.5, -2.4 + i * 2.2);
      ball(g, 0.13, 0xe8e2d0, -4.86, 0.65, -2.6 + i * 2.2);
    }
    return { ambient: 0.58, sun: 0.32, bg: ['#30243e', '#0b0812'], indoor: true, door: 'hole' };
  },
};
