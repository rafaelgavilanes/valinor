import type { Direction, SceneFloor, SceneKind, SceneMood, SceneRim, SceneSpec, SceneWalls } from '@aurinor/shared';
import { ball, box, cone, cyl, flame, group, hex, lumeLight, pool, rng, roof, shade, water, type Parent, type SceneParts } from './build';
import { bush, flower, plant, speciesOf, stone, toadstool, type Species } from './flora';
import { floor } from './ground';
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
  mood: SceneMood;
  /** Deterministic random numbers for this room. */
  random: () => number;
  /** True when automatic decoration may stand at (x, z): off the paths, the props and the middle of the room. */
  free(x: number, z: number, radius?: number): boolean;
  /** True when a piece of the area file or an exit marker is within `radius` of (x, z). */
  taken(x: number, z: number, radius: number): boolean;
  /** Keeps miniatures and further decoration off a spot: water, a pit, a big thing the scenery built. */
  block(x: number, z: number, radius: number): void;
}

// ---------------------------------------------------------------- small helpers

/** A round beam lying along x (`axis` 'x') or z. */
function beam(g: Parent, length: number, radius: number, color: number, x: number, y: number, z: number, axis: 'x' | 'z', sides = 7): void {
  const b = cyl(g, radius, radius, length, color, x, y - length / 2, z, sides);
  if (axis === 'x') b.rotation.z = Math.PI / 2;
  else b.rotation.x = Math.PI / 2;
}

/** How much the scenery plants by itself. */
const growth = (ctx: KindContext): number => ctx.spec.growth ?? 1;

/**
 * Tries random spots until `count` of them are free. Tall things mostly keep out of the
 * corner nearest to the camera, where they would hide the room.
 */
function scatter(ctx: KindContext, count: number, radius: number, place: (x: number, z: number, r: () => number) => void, tall = false): void {
  const want = Math.round(count * growth(ctx));
  let placed = 0;
  for (let tries = 0; placed < want && tries < want * 25; tries++) {
    const x = -(4.9 - radius) + ctx.random() * (9.8 - 2 * radius);
    const z = -(3.9 - radius) + ctx.random() * (7.8 - 2 * radius);
    if (!ctx.free(x, z, radius)) continue;
    if (tall && x > 1 && z > 1 && ctx.random() < 0.8) continue;
    place(x, z, ctx.random);
    placed++;
  }
}

function tree(g: Parent, ctx: KindContext, species: Species, x: number, z: number, s: number): void {
  const t = group(g, x, 0, z);
  t.scale.setScalar(s);
  t.rotation.y = ctx.random() * 6.28;
  plant(species, t, ctx.parts, ctx.random);
}

/** Worn ground from the middle of the room to each side that has a way out. */
function paths(g: Parent, ctx: KindContext, color: number, width = 1.6): void {
  const sides = ctx.spec.paths ?? ctx.exits;
  const strip = (w: number, d: number, x: number, z: number): void => {
    box(g, w, 0.03, d, color, x, 0, z).castShadow = false;
  };
  const r = rng(Math.round(width * 100) + (ctx.spec.seed ?? 0));
  const ragged = (x: number, z: number): void => {
    const p = cyl(g, 0.35 + r() * 0.3, 0.4, 0.03, color, x, 0, z, 7);
    p.castShadow = false;
  };
  const h = width / 2;
  if (sides.includes('north')) {
    strip(width, 4, 0, -2);
    for (let i = 0; i < 4; i++) ragged((r() < 0.5 ? -h : h) * 0.95, -0.8 - i * 0.8);
  }
  if (sides.includes('south')) {
    strip(width, 4, 0, 2);
    for (let i = 0; i < 4; i++) ragged((r() < 0.5 ? -h : h) * 0.95, 0.8 + i * 0.8);
  }
  if (sides.includes('east')) {
    strip(5, width, 2.5, 0);
    for (let i = 0; i < 5; i++) ragged(0.8 + i * 0.9, (r() < 0.5 ? -h : h) * 0.95);
  }
  if (sides.includes('west')) {
    strip(5, width, -2.5, 0);
    for (let i = 0; i < 5; i++) ragged(-0.8 - i * 0.9, (r() < 0.5 ? -h : h) * 0.95);
  }
  if (sides.some((s) => s !== 'up' && s !== 'down')) cyl(g, h + 0.35, h + 0.35, 0.03, color, 0, 0, 0, 10).castShadow = false;
}

// ---------------------------------------------------------------- the two far edges

/** One of the two edges the viewer looks at from inside: the back (north) and the left (west). */
interface Edge {
  /** A group at `u` along the edge, `off` in from the rim, turned to face the room. Its x runs along the edge. */
  spot(g: Parent, u: number, off: number): Parent;
  /** World position of a point of the edge. */
  world(u: number, off: number): [number, number];
  /** Stretches of the edge that are not a way out. */
  spans: Array<[number, number]>;
}

function edges(ctx: KindContext, gap = 1.3): Edge[] {
  const cut = (half: number, open: boolean): Array<[number, number]> => (open ? [[-half, -gap], [gap, half]] : [[-half, half]]);
  return [
    {
      spot: (g, u, off) => group(g, u, 0, -4 + off),
      world: (u, off) => [u, -4 + off],
      spans: cut(4.95, ctx.exits.includes('north')),
    },
    {
      spot: (g, u, off) => {
        const s = group(g, -5 + off, 0, -u);
        s.rotation.y = Math.PI / 2;
        return s;
      },
      world: (u, off) => [-5 + off, -u],
      spans: cut(3.95, ctx.exits.includes('west')),
    },
  ];
}

const HOUSE_WALLS = [0xdccba4, 0xc9b89a, 0xe2d6b8, 0xb9a488, 0xd4b89a, 0xa8a094, 0xc7c2b0];
const HOUSE_ROOFS = [0xa8452f, 0x6a5a7a, 0x8a5a3a, 0x4a6a6a, 0x7a3a3a, 0x5a5a66, 0xb06a3a];

/** The front of a house, facing +z, `w` wide, standing on the origin of `g`. */
function houseFront(g: Parent, ctx: KindContext, w: number, r: () => number, tint: number | undefined, door: boolean): void {
  const wall = tint !== undefined && r() < 0.6 ? tint : HOUSE_WALLS[Math.floor(r() * HOUSE_WALLS.length)]!;
  const top = HOUSE_ROOFS[Math.floor(r() * HOUSE_ROOFS.length)]!;
  const h = 2.2 + r() * 1.3;
  const stone = r() < 0.3;
  box(g, w, h, 0.9, stone ? shade(0x9a97a0, 0.9 + r() * 0.2) : wall, 0, 0, 0);
  // A stone footing, and timber in the plaster.
  box(g, w + 0.06, 0.35, 0.96, 0x6e6b76, 0, 0, 0);
  if (!stone) {
    const timber = 0x5a3a26;
    for (const x of [-w / 2 + 0.06, w / 2 - 0.06]) box(g, 0.12, h, 0.04, timber, x, 0, 0.46);
    box(g, w, 0.12, 0.04, timber, 0, h - 0.12, 0.46);
    if (h > 2.8) box(g, w, 0.1, 0.04, timber, 0, h * 0.52, 0.46);
  }
  const ridge = r() < 0.75;
  if (ridge) roof(g, w + 0.4, 1.1 + r() * 0.4, top, 0, h, 0);
  else {
    // A flat top with a parapet, as on a storehouse or a tower.
    box(g, w + 0.2, 0.2, 1.1, shade(top, 0.8), 0, h, 0);
    for (let x = -w / 2 + 0.2; x < w / 2; x += 0.7) box(g, 0.3, 0.3, 0.3, shade(top, 0.9), x, h + 0.2, 0.4);
  }
  if (r() < 0.6) box(g, 0.36, 0.8, 0.36, 0x6e665f, w * (r() < 0.5 ? -0.28 : 0.28), h + 0.3, -0.1);
  const lit = ctx.mood === 'night' || ctx.mood === 'dusk';
  const pane = lit ? 0xffc86a : ctx.mood === 'overcast' || ctx.mood === 'mist' ? 0x8a9aa8 : 0x6ea0b8;
  const slots = w > 3.2 ? [-w * 0.3, 0, w * 0.3] : [-w * 0.24, w * 0.24];
  const doorAt = door ? slots[Math.floor(r() * slots.length)]! : null;
  for (const x of slots) {
    if (x === doorAt) {
      box(g, 0.95, 1.7, 0.08, 0x3a2418, x, 0, 0.47);
      box(g, 0.8, 1.58, 0.08, [0x7a4a2a, 0x5a6a4a, 0x7a3a2e, 0x3f5a7a][Math.floor(r() * 4)]!, x, 0, 0.49);
      if (r() < 0.5) box(g, 1.3, 0.08, 0.5, shade(top, 1.1), x, 1.85, 0.62).rotation.x = 0.35;
    } else if (r() < 0.85) {
      box(g, 0.8, 0.8, 0.06, 0x3a2418, x, 1.05, 0.46);
      box(g, 0.64, 0.64, 0.06, pane, x, 1.13, 0.48, lit);
      if (r() < 0.4) box(g, 0.9, 0.16, 0.22, 0x6a452a, x, 0.9, 0.55);
    }
    if (h > 2.9 && r() < 0.7) {
      box(g, 0.62, 0.62, 0.06, 0x3a2418, x, h * 0.52 + 0.35, 0.46);
      box(g, 0.48, 0.48, 0.06, lit && r() < 0.5 ? 0xffc86a : pane, x, h * 0.52 + 0.42, 0.48, lit);
    }
  }
}

/** What stands along the two far edges of an outdoor floor. */
function rim(g: Parent, ctx: KindContext, type: SceneRim, fallbackTrees: Species = 'pine', thin = 0): void {
  if (type === 'none') return;
  const r = ctx.random;
  const tint = ctx.spec.tint ? hex(ctx.spec.tint, 0) : undefined;
  for (const edge of edges(ctx)) {
    for (const [from, to] of edge.spans) {
      const along = (step: number, jitter: number, radius: number, put: (s: Parent, u: number) => void, off = 0.45): void => {
        for (let u = from + step / 2; u < to - step / 3; u += step) {
          const at = u + (r() - 0.5) * jitter;
          const [x, z] = edge.world(at, off);
          if (ctx.taken(x, z, radius)) continue;
          put(edge.spot(g, at, off), at);
          ctx.block(x, z, radius);
        }
      };
      if (type === 'trees') {
        along(1.3, 0.5, 0.55, (s) => {
          const species = speciesOf(ctx.spec.trees, fallbackTrees, r);
          if (!species || r() < thin * (2 - growth(ctx))) return;
          s.scale.setScalar(0.9 + r() * 0.45);
          s.position.y = 0;
          plant(species, s, ctx.parts, r);
        }, 0.4 + r() * 0.2);
        along(2.3, 1, 0.3, (s) => bush(s, 0, 0.5, 0.8 + r() * 0.4), 0.7);
      } else if (type === 'cliff') {
        along(1.05, 0, 0.6, (s, u) => {
          const h = 2 + r() * 2 + (Math.abs(u) > 3 ? 0.6 : 0);
          box(s, 1.08, h, 0.9 + r() * 0.5, r() < 0.5 ? 0x7a7680 : 0x6a6670, 0, 0, 0);
          box(s, 0.7, h * 0.45, 0.5, 0x8a8690, (r() - 0.5) * 0.3, 0, 0.6);
          if (r() < 0.5) box(s, 1.1, 0.12, 1, 0x5f8a45, 0, h, 0).castShadow = false;
        });
      } else if (type === 'wall') {
        const len = to - from;
        const mid = edge.spot(g, (from + to) / 2, 0.3);
        box(mid, len, 2.5, 0.7, 0x8f8c96, 0, 0, 0);
        box(mid, len, 0.22, 0.86, 0x7d7a85, 0, 2.5, 0);
        for (let u = -len / 2 + 0.3; u < len / 2; u += 0.8) box(mid, 0.42, 0.42, 0.3, 0x8f8c96, u, 2.72, 0.24);
        for (let i = 0; i < len * 1.6; i++) box(mid, 0.5 + r() * 0.4, 0.26, 0.04, shade(0x8f8c96, r() < 0.5 ? 0.86 : 1.1), -len / 2 + 0.5 + r() * (len - 1), 0.2 + r() * 2, 0.36);
        const [x, z] = edge.world((from + to) / 2, 0.3);
        ctx.block(x, z, 0.8);
      } else if (type === 'palisade') {
        along(0.34, 0.04, 0.3, (s) => {
          const h = 1.9 + r() * 0.5;
          cyl(s, 0.15, 0.17, h, r() < 0.5 ? 0x7a5234 : 0x6a4428, 0, 0, 0, 6);
          cone(s, 0.15, 0.4, 0x8a6240, 0, h, 0, 6);
        }, 0.3);
        const mid = edge.spot(g, (from + to) / 2, 0.47);
        box(mid, to - from, 0.14, 0.06, 0x4a3220, 0, 1.2, 0);
      } else if (type === 'hedge') {
        along(1, 0, 0.5, (s) => {
          const h = 0.9 + r() * 0.25;
          box(s, 1.02, h, 0.7, r() < 0.5 ? 0x3f7a3c : 0x4a8a45, 0, 0, 0);
          if (r() < 0.3) ball(s, 0.36, 0x4f9a45, 0, h + 0.2, 0);
          if (r() < 0.4) ball(s, 0.07, [0xf28ea0, 0xffffff, 0xf4d35e][Math.floor(r() * 3)]!, (r() - 0.5) * 0.7, h * 0.6, 0.37);
        }, 0.4);
      } else if (type === 'fence') {
        const len = to - from;
        const mid = edge.spot(g, (from + to) / 2, 0.3);
        for (let u = -len / 2 + 0.1; u <= len / 2; u += 1.2) box(mid, 0.14, 1 + r() * 0.1, 0.14, 0x6a452a, u, 0, 0).rotation.y = r() * 0.3;
        box(mid, len, 0.1, 0.06, 0x8a5a36, 0, 0.75, 0).rotation.z = (r() - 0.5) * 0.02;
        box(mid, len, 0.1, 0.06, 0x7a4e30, 0, 0.38, 0);
        along(2.4, 1.2, 0.3, (s) => bush(s, 0, 0, 0.6 + r() * 0.4), 0.75);
      } else if (type === 'houses') {
        let u = from;
        let first = true;
        while (to - u > 2.2) {
          const w = Math.min(to - u, 2.4 + r() * 1.6);
          const left = to - u - w < 2.2 ? to - u : w;
          houseFront(edge.spot(g, u + left / 2, 0.1), ctx, left - 0.12, r, tint, first || r() < 0.5);
          const [x, z] = edge.world(u + left / 2, 0.3);
          ctx.block(x, z, 0.9);
          first = false;
          u += left;
        }
      } else if (type === 'ruin') {
        along(1.1, 0.2, 0.5, (s) => {
          if (r() < 0.22) return;
          const h = 0.5 + r() * 2.2;
          box(s, 1.1, h, 0.6, r() < 0.5 ? 0x8f8c96 : 0x7d7a85, 0, 0, 0);
          if (h > 1.2) box(s, 0.55, 0.4, 0.6, 0x8f8c96, -0.27, h, 0);
          if (r() < 0.5) box(s, 0.5, 0.3, 0.4, 0x7d7a85, (r() - 0.5) * 0.8, 0, 0.6).rotation.y = r();
          if (r() < 0.4) box(s, 1.12, 0.08, 0.62, 0x5f8a45, 0, h, 0).castShadow = false;
        }, 0.35);
      } else if (type === 'water') {
        const len = to - from;
        const [x, z] = edge.world((from + to) / 2, 0.85);
        const lying = edge === edges(ctx)[0];
        water(g, ctx.parts, edge.world(0, 0)[1] === -4 ? len : 1.7, edge.world(0, 0)[1] === -4 ? 1.7 : len, x, z);
        void lying;
        for (let u = from + 0.5; u < to; u += 0.9) {
          const [bx, bz] = edge.world(u, 1.75);
          ctx.block(...edge.world(u, 0.85), 0.9);
          if (r() < 0.6) stone(g, bx, bz, 0.4 + r() * 0.4, 0x8a8790);
          else if (r() < 0.6) PIECE_BUILDERS.reeds(group(g, bx, 0, bz), ctx.parts, { piece: 'reeds', at: [bx, bz] });
        }
      } else if (type === 'reeds') {
        along(0.7, 0.4, 0.3, (s) => {
          s.scale.setScalar(0.9 + r() * 0.5);
          PIECE_BUILDERS.reeds(s, ctx.parts, { piece: 'reeds', at: [0, 0] });
        }, 0.3 + r() * 0.3);
      }
    }
  }
}

// ---------------------------------------------------------------- walls

const WALL_COLOR: Record<SceneWalls, number> = {
  plaster: 0xcdbfa2,
  stone: 0x8f8c96,
  brick: 0x9a5a48,
  timber: 0x8a5a36,
  log: 0x7a5234,
  marble: 0xdcd6c6,
  dark: 0x565a6c,
  canvas: 0xc9b48a,
  cave: 0x4a4654,
};

function rockWalls(g: Parent, ctx: KindContext, color: number): void {
  const r = rng(77 + (ctx.spec.seed ?? 0));
  const a = color;
  const b = shade(color, 1.16);
  for (let i = 0; i < 10; i++) {
    const h = 2.2 + r() * 1.9;
    box(g, 1.05, h, 0.7 + r() * 0.7, i % 2 ? b : a, -4.5 + i, 0, -3.9);
    if (r() < 0.5) box(g, 0.6, 0.5 + r() * 0.6, 0.5, shade(a, 1.3), -4.5 + i + (r() - 0.5) * 0.4, 0, -3.3);
  }
  for (let i = 0; i < 8; i++) {
    const h = 2.2 + r() * 1.9;
    box(g, 0.7 + r() * 0.7, h, 1.05, i % 2 ? a : b, -4.9, 0, -3.5 + i);
    if (r() < 0.5) box(g, 0.5, 0.5 + r() * 0.6, 0.6, shade(a, 1.3), -4.3, 0, -3.5 + i + (r() - 0.5) * 0.4);
  }
}

/** The two walls of a room indoors. The wall styles differ in how they are made, not only in colour. */
function walls(g: Parent, ctx: KindContext, style: SceneWalls, colorOverride?: number): void {
  const color = colorOverride ?? (ctx.spec.tint ? hex(ctx.spec.tint, WALL_COLOR[style]) : WALL_COLOR[style]);
  if (style === 'cave') return rockWalls(g, ctx, color);
  const r = rng(color + (ctx.spec.seed ?? 0) * 13);
  const h = style === 'canvas' ? 2.7 : 3;
  box(g, 10.3, h, 0.3, color, -0.15, 0, -4.15);
  box(g, 0.3, h, 8, color, -5.15, 0, 0);
  /** A detail on the back wall (`u` is x) and the same on the left wall (`u` is z). */
  const on = (side: 0 | 1, w: number, hh: number, c: number, u: number, y: number, out = 0.04, glow = false): void => {
    if (side === 0) box(g, w, hh, out, c, u, y, -4 + out / 2, glow);
    else box(g, out, hh, w, c, -5 + out / 2, y, u, glow);
  };
  const half = [4.95, 3.95] as const;
  const trim = (c: number, hh = 0.22): void => {
    box(g, 10.5, hh, 0.5, c, -0.15, h, -4.15);
    box(g, 0.5, hh, 8.2, c, -5.15, h, 0);
  };
  for (const side of [0, 1] as const) {
    const span = half[side] * 2;
    if (style === 'plaster') {
      const timber = 0x5f3a24;
      on(side, span, 0.26, timber, 0, 0, 0.05);
      for (const u of side === 0 ? [-4.85, -2.6, 2.6, 4.85] : [-3.85, -1.95, 1.95, 3.85]) on(side, 0.16, h, timber, u, 0, 0.05);
      for (let i = 0; i < 5; i++) on(side, 0.5 + r() * 0.7, 0.3 + r() * 0.4, shade(color, r() < 0.5 ? 0.93 : 1.06), -half[side] + 0.6 + r() * (span - 1.2), 0.5 + r() * 1.9, 0.02);
    } else if (style === 'stone' || style === 'dark') {
      for (let i = 0; i < 20; i++) on(side, 0.6 + r() * 0.6, 0.3 + r() * 0.16, shade(color, r() < 0.5 ? 0.84 : 1.12), -half[side] + 0.5 + r() * (span - 1), 0.15 + r() * 2.5, 0.04);
      on(side, span, 0.3, shade(color, 0.72), 0, 0, 0.07);
      if (style === 'dark') for (let i = 0; i < 2; i++) on(side, 0.14, 0.22, 0x23252e, -half[side] + 1 + r() * (span - 2), 1.5, 0.1);
    } else if (style === 'brick') {
      for (let y = 0.3; y < h; y += 0.3) on(side, span, 0.03, shade(color, 0.7), 0, y, 0.02);
      for (let i = 0; i < 26; i++) on(side, 0.56, 0.24, shade(color, r() < 0.5 ? 0.86 : 1.14), -half[side] + 0.4 + r() * (span - 0.8), 0.03 + Math.floor(r() * 9) * 0.3, 0.03);
    } else if (style === 'timber') {
      for (let u = -half[side] + 0.25; u < half[side]; u += 0.5) on(side, 0.47, h, [color, shade(color, 0.88), shade(color, 1.1)][Math.floor(r() * 3)]!, u, 0, 0.03);
      on(side, span, 0.18, shade(color, 0.6), 0, 1.5, 0.07);
    } else if (style === 'log') {
      for (let y = 0.17; y < h; y += 0.34) {
        const c = r() < 0.5 ? color : shade(color, 0.86);
        if (side === 0) beam(g, 10, 0.19, c, 0, y, -3.98, 'x');
        else beam(g, 7.9, 0.19, c, -4.98, y, 0, 'z');
      }
    } else if (style === 'marble') {
      on(side, span, 0.3, shade(color, 0.78), 0, 0, 0.06);
      on(side, span, 0.1, 0xc9a24a, 0, 2.35, 0.05);
      for (let u = -half[side] + 0.45; u < half[side]; u += 2.25) {
        on(side, 0.5, h, shade(color, 1.06), u, 0, 0.12);
        on(side, 0.62, 0.16, 0xc9a24a, u, h - 0.2, 0.16);
      }
    } else if (style === 'canvas') {
      for (let u = -half[side] + 0.6; u < half[side]; u += 1.2) on(side, 0.06, h, shade(color, 0.78), u, 0, 0.02);
      for (let u = -half[side] + 0.3; u < half[side]; u += 0.6) on(side, 0.5, 0.26, shade(color, 0.7), u, h - 0.2, 0.03);
      on(side, span, 0.34, shade(color, 0.8), 0, 0, 0.03);
    }
  }
  if (style === 'canvas') {
    for (const [x, z] of [[-4.75, -3.75], [4.6, -3.8], [-4.8, 3.6]] as const) cyl(g, 0.09, 0.11, h + 0.5, 0x6a452a, x, 0, z, 6);
    trim(shade(color, 0.62), 0.12);
  } else if (style === 'plaster' || style === 'timber') trim(0x5f3a24);
  else if (style === 'log') trim(shade(color, 0.6), 0.14);
  else if (style === 'marble') trim(0xb8a878);
  else trim(shade(color, 0.66));
}

const PANE: Record<SceneMood, number> = { day: 0xbfd8e8, dawn: 0xffd9c0, dusk: 0xffb070, night: 0x1c2440, overcast: 0xb4c0c8, mist: 0xc8d0cc };

/** A window in a wall, where nothing of the area file stands in front of it. Daylight comes in through it. */
function windows(g: Parent, ctx: KindContext, count: number): void {
  const spots: Array<[0 | 1, number]> = [[0, -3.3], [0, -1.9], [0, 1.9], [0, 3.3], [1, -2.3], [1, 2.2]];
  let made = 0;
  for (let i = spots.length - 1; i > 0; i--) {
    const j = Math.floor(ctx.random() * (i + 1));
    [spots[i], spots[j]] = [spots[j]!, spots[i]!];
  }
  const night = ctx.mood === 'night';
  for (const [side, u] of spots) {
    if (made >= count) break;
    const [x, z] = side === 0 ? [u, -3.9] : [-4.9, u];
    if (ctx.taken(x, z, 1.5)) continue;
    const s = group(g, side === 0 ? u : -4.99, 0, side === 0 ? -3.99 : u);
    if (side === 1) s.rotation.y = Math.PI / 2;
    box(s, 1.3, 1.25, 0.08, 0x4a2e1c, 0, 1.1, 0);
    box(s, 1.1, 1.05, 0.08, PANE[ctx.mood], 0, 1.2, 0.02, !night);
    box(s, 0.07, 1.05, 0.1, 0x4a2e1c, 0, 1.2, 0.03);
    box(s, 1.1, 0.07, 0.1, 0x4a2e1c, 0, 1.69, 0.03);
    box(s, 1.5, 0.1, 0.24, 0x6a452a, 0, 1.05, 0.08);
    made++;
  }
}

function wallTorches(g: Parent, ctx: KindContext, light: number): void {
  const spots = [-3.4, -2.2, 2.2, 3.4].filter((x) => !ctx.taken(x, -3.9, 1));
  for (const x of spots.slice(0, 2)) {
    box(g, 0.1, 0.5, 0.1, 0x5a3a22, x, 1.5, -3.9);
    box(g, 0.26, 0.08, 0.26, 0x3a3a44, x, 1.95, -3.9);
    flame(g, ctx.parts, x, 2, -3.9, 0.45, light);
  }
}

/** Pictures, pelts and plates: what hangs on a wall where there is room. */
function hangings(g: Parent, ctx: KindContext, count: number, colors: number[]): void {
  let made = 0;
  for (const u of [-3.6, 3.4, -1.9, 1.9]) {
    if (made >= count) break;
    if (ctx.taken(u, -3.9, 1.3)) continue;
    const c = colors[Math.floor(ctx.random() * colors.length)]!;
    box(g, 0.9, 1.25, 0.05, shade(c, 0.6), u, 1.35, -3.97);
    box(g, 0.74, 1.1, 0.05, c, u, 1.42, -3.95);
    made++;
  }
}

// ---------------------------------------------------------------- the sceneries

const indoor = (ambient: number, sun: number, bg: [string, string], door: Env['door'] = 'wood'): Env => ({ ambient, sun, bg, indoor: true, door });
const outdoor = (ambient: number, sun: number, bg: [string, string]): Env => ({ ambient, sun, bg, indoor: false, door: 'none' });
const lay = (g: Parent, ctx: KindContext, usual: SceneFloor): SceneFloor => {
  const type = ctx.spec.floor ?? usual;
  floor(g, type, ctx.spec.seed ?? 0, (x, z) => !ctx.taken(x, z, 0.5));
  return type;
};
const PATH: Partial<Record<SceneFloor, number>> = { grass: 0xb89466, moss: 0x8a7a5a, mud: 0x6a5a40, dirt: 0xb89a70, sand: 0xc4ac78, rock: 0x6e6a78, straw: 0x7a5e3e };

export const KIND_BUILDERS: Record<SceneKind, (g: Parent, ctx: KindContext) => Env> = {
  tavern(g, ctx) {
    lay(g, ctx, 'wood');
    walls(g, ctx, ctx.spec.walls ?? 'plaster');
    windows(g, ctx, 1 + Math.floor(ctx.random() * 2));
    hangings(g, ctx, 2, [0xb23a2e, 0x2e6a8a, 0x3f7a4a, 0xc9a24a]);
    return indoor(0.62, 0.55, ['#3a2a22', '#15101a']);
  },

  shop(g, ctx) {
    lay(g, ctx, 'slab');
    walls(g, ctx, ctx.spec.walls ?? 'stone', ctx.spec.tint ? undefined : 0x7b7470);
    // Shelves along the back wall, with a few wares, on whichever half is free.
    const side = [1, -1].find((s) => !ctx.taken(2.3 * s, -3.8, 1.6));
    if (side && growth(ctx) > 0) {
      for (const y of [1.1, 1.9]) box(g, 4.2, 0.08, 0.4, 0x6a452a, 2.3 * side, y, -3.8);
      const wares = [0xb23a2e, 0xc9a24a, 0x2e6a8a, 0xd8d0c0, 0x7fae45, 0x9a52c2, 0xd98a3a];
      for (let i = 0; i < 6; i++) {
        const c = wares[Math.floor(ctx.random() * wares.length)]!;
        const x = (0.6 + i * 0.65) * side;
        if (ctx.random() < 0.5) box(g, 0.34, 0.3 + (i % 3) * 0.08, 0.26, c, x, i % 2 ? 1.18 : 1.98, -3.8);
        else cyl(g, 0.13, 0.16, 0.34, c, x, i % 2 ? 1.18 : 1.98, -3.8, 7);
      }
    }
    windows(g, ctx, 1);
    return indoor(0.6, 0.52, ['#3a2622', '#14101a']);
  },

  temple(g, ctx) {
    lay(g, ctx, 'pale');
    walls(g, ctx, ctx.spec.walls ?? 'marble');
    // Columns along the two walls only: one in front would hide the room.
    for (const [x, z] of [[-4.3, -3.3], [-1.5, -3.4], [1.5, -3.4], [4.2, -3.4], [-4.4, 1.7]] as const) {
      if (ctx.taken(x, z, 0.7)) continue;
      cyl(g, 0.34, 0.38, 3, 0xe6dfcc, x, 0, z, 8);
      box(g, 0.9, 0.18, 0.9, 0xbfb7a6, x, 0, z);
      box(g, 0.9, 0.18, 0.9, 0xbfb7a6, x, 3, z);
    }
    // Tall narrow windows of coloured glass between the columns.
    const glass = [0x6ab0e0, 0xe0b04a, 0xc05a6a, 0x6ac08a];
    for (const x of [-2.9, 0, 2.9]) {
      if (x === 0 && ctx.exits.includes('north')) continue;
      if (ctx.taken(x, -3.9, 1)) continue;
      box(g, 0.56, 1.9, 0.05, 0x8a7a58, x, 0.8, -3.98);
      for (let i = 0; i < 4; i++) box(g, 0.42, 0.42, 0.05, glass[Math.floor(ctx.random() * 4)]!, x, 0.88 + i * 0.44, -3.96, ctx.mood !== 'night');
    }
    lumeLight(g, ctx.parts, 0, 2.2, -2.6, 5);
    return indoor(0.82, 0.75, ['#5a5340', '#1a1812']);
  },

  guild(g, ctx) {
    lay(g, ctx, 'slab');
    walls(g, ctx, ctx.spec.walls ?? 'stone', ctx.spec.tint ? undefined : 0x5a5f78);
    box(g, 10.3, 0.5, 0.06, 0x7a6a3a, -0.15, 0.9, -3.98);
    for (const x of [-4.2, 4.2]) {
      if (ctx.taken(x, -3.7, 0.8)) continue;
      box(g, 0.6, 3, 0.6, 0x6a6f88, x, 0, -3.7);
      box(g, 0.8, 0.2, 0.8, 0x7a6a3a, x, 3, -3.7);
    }
    windows(g, ctx, 1 + Math.floor(ctx.random() * 2));
    return indoor(0.62, 0.5, ['#2a3050', '#0e1018']);
  },

  house(g, ctx) {
    lay(g, ctx, 'wood');
    walls(g, ctx, ctx.spec.walls ?? 'plaster');
    windows(g, ctx, 1 + Math.floor(ctx.random() * 2));
    if (!ctx.taken(-2.6, -3.8, 1.3) && growth(ctx) > 0) {
      box(g, 1.6, 0.08, 0.4, 0x6a452a, -2.6, 1.7, -3.8);
      cyl(g, 0.12, 0.16, 0.3, 0xb0563a, -3.1, 1.78, -3.8, 7);
      cyl(g, 0.1, 0.1, 0.22, 0xc9a24a, -2.3, 1.78, -3.8, 7);
    }
    return indoor(0.68, 0.55, ['#3a3026', '#14110e']);
  },

  hall(g, ctx) {
    lay(g, ctx, 'slab');
    walls(g, ctx, ctx.spec.walls ?? 'stone');
    // Heavy pillars along both walls and a runner down the middle.
    for (const [x, z] of [[-3.6, -3.3], [-1.3, -3.3], [1.3, -3.3], [3.6, -3.3], [-4.3, -1.2], [-4.3, 1.4], [-4.3, 3.4]] as const) {
      if (ctx.taken(x, z, 0.8)) continue;
      box(g, 0.8, 0.3, 0.8, 0x6e6b76, x, 0, z);
      box(g, 0.56, 2.8, 0.56, 0x8d8a94, x, 0.3, z);
      box(g, 0.86, 0.26, 0.86, 0x6e6b76, x, 3.1, z);
      ctx.block(x, z, 0.6);
    }
    const runner = ctx.spec.tint ? hex(ctx.spec.tint, 0x7a2e2e) : 0x7a2e2e;
    const ns = ctx.exits.includes('north') || ctx.exits.includes('south');
    box(g, ns ? 1.7 : 8.6, 0.03, ns ? 7 : 1.7, runner, 0, 0, 0.2).castShadow = false;
    box(g, ns ? 1.4 : 8.3, 0.035, ns ? 6.7 : 1.4, shade(runner, 1.3), 0, 0, 0.2).castShadow = false;
    wallTorches(g, ctx, 6);
    return indoor(0.6, 0.45, ['#2c2e3e', '#0c0d14']);
  },

  vault(g, ctx) {
    lay(g, ctx, 'brick');
    walls(g, ctx, ctx.spec.walls ?? 'brick', ctx.spec.tint ? undefined : 0x7a5448);
    // Arched recesses along the back wall and one on the left.
    const arch = (s: Parent): void => {
      box(s, 1.5, 1.7, 0.08, 0x1c1614, 0, 0, 0);
      cyl(s, 0.75, 0.75, 0.08, 0x1c1614, 0, 1.7 - 0.04, 0, 12).rotation.x = Math.PI / 2;
      box(s, 0.22, 1.7, 0.16, 0x5a3e36, -0.86, 0, 0.02);
      box(s, 0.22, 1.7, 0.16, 0x5a3e36, 0.86, 0, 0.02);
      box(s, 1.94, 0.18, 0.18, 0x5a3e36, 0, 2.42, 0.02);
    };
    for (const x of [-3.3, 3.3, 0]) {
      if (x === 0 && ctx.exits.includes('north')) continue;
      if (ctx.taken(x, -3.9, 1.2)) continue;
      arch(group(g, x, 0, -3.96));
    }
    for (const z of [-2.4, 2.4]) {
      if (ctx.taken(-4.9, z, 1.2)) continue;
      const s = group(g, -4.96, 0, z);
      s.rotation.y = Math.PI / 2;
      arch(s);
    }
    wallTorches(g, ctx, 6);
    return indoor(0.56, 0.36, ['#2e2420', '#0c0908'], 'hole');
  },

  tent(g, ctx) {
    lay(g, ctx, 'dirt');
    walls(g, ctx, 'canvas');
    // The centre pole and the ropes that come down from it.
    if (!ctx.taken(-2.2, -2.4, 0.8)) {
      cyl(g, 0.11, 0.13, 3.6, 0x6a452a, -2.2, 0, -2.4, 6);
      ctx.block(-2.2, -2.4, 0.5);
    }
    return indoor(0.7, 0.55, ['#3a3226', '#14110c'], 'hole');
  },

  street(g, ctx) {
    lay(g, ctx, 'cobble');
    rim(g, ctx, ctx.spec.rim ?? 'houses');
    return outdoor(0.85, 1, ['#39507a', '#151a2a']);
  },

  square(g, ctx) {
    lay(g, ctx, 'cobble');
    rim(g, ctx, ctx.spec.rim ?? 'houses');
    // A ring of darker stones marks the middle of the square.
    cyl(g, 2.4, 2.4, 0.02, 0x6e6c78, 0, 0, 0.4, 14).castShadow = false;
    cyl(g, 2.1, 2.1, 0.025, 0x8c8a92, 0, 0, 0.4, 14).castShadow = false;
    return outdoor(0.85, 1, ['#39507a', '#151a2a']);
  },

  gate(g, ctx) {
    const type = lay(g, ctx, 'grass');
    paths(g, ctx, PATH[type] ?? 0xb89466);
    const stone0 = ctx.spec.tint ? hex(ctx.spec.tint, 0x8f8c96) : 0x8f8c96;
    for (const x of [-2.2, 2.2]) {
      box(g, 1.7, 4, 1.5, stone0, x, 0, -3.3);
      for (const a of [-0.6, 0, 0.6]) box(g, 0.4, 0.4, 1.5, shade(stone0, 0.88), x + a, 4, -3.3);
      box(g, 0.5, 0.7, 0.06, 0x23252e, x, 2.4, -2.53);
      ctx.block(x, -3.3, 1.1);
    }
    box(g, 2.8, 1, 0.9, stone0, 0, 3, -3.3);
    box(g, 2.2, 2.8, 0.6, stone0, -4, 0, -3.4);
    box(g, 2.2, 2.8, 0.6, stone0, 4, 0, -3.4);
    for (const x of [-4.7, -3.9, -3.1, 3.1, 3.9, 4.7]) box(g, 0.42, 0.4, 0.3, stone0, x, 2.8, -3.2);
    const flag = ctx.random() < 0.5 ? 0xb23a2e : 0x2e5a8a;
    box(g, 0.1, 1.2, 0.9, flag, -2.2, 2.3, -2.5);
    box(g, 0.1, 1.2, 0.9, flag, 2.2, 2.3, -2.5);
    if (!ctx.exits.includes('north')) {
      // A closed gate: heavy planks with iron bands.
      box(g, 2.7, 3, 0.2, 0x6a452a, 0, 0, -3.1);
      for (const y of [0.6, 1.5, 2.4]) box(g, 2.7, 0.14, 0.24, 0x3a3a44, 0, y, -3.1);
    }
    ctx.block(-4, -3.4, 1.2);
    ctx.block(4, -3.4, 1.2);
    scatter(ctx, 3, 1.1, (x, z, r) => {
      const species = speciesOf(ctx.spec.trees, 'pine', r);
      if (species) tree(g, ctx, species, x, z, 0.9 + r() * 0.4);
    }, true);
    scatter(ctx, 2, 0.6, (x, z, r) => stone(g, x, z, 0.6 + r() * 0.5));
    return outdoor(0.85, 1, ['#4a6a8a', '#151a2a']);
  },

  forest(g, ctx) {
    const type = lay(g, ctx, 'grass');
    paths(g, ctx, PATH[type] ?? 0xa5855c);
    rim(g, ctx, ctx.spec.rim ?? 'trees', 'pine');
    scatter(ctx, 9, 0.9, (x, z, r) => {
      const species = speciesOf(ctx.spec.trees, 'pine', r);
      if (species) tree(g, ctx, species, x, z, 0.8 + r() * 0.7);
    }, true);
    scatter(ctx, 3, 0.6, (x, z, r) => stone(g, x, z, 0.6 + r() * 0.6));
    scatter(ctx, 4, 0.5, (x, z, r) => bush(g, x, z, 0.7 + r() * 0.5, r() < 0.5 ? 0x4f8a45 : 0x3f7a4a));
    scatter(ctx, 5, 0.3, (x, z, r) => toadstool(g, x, z, 0.8 + r() * 0.6, r() < 0.7 ? 0xd94a3a : 0xc9a24a));
    return outdoor(0.8, 0.95, ['#2f5a4a', '#101a1a']);
  },

  clearing(g, ctx) {
    const type = lay(g, ctx, 'grass');
    paths(g, ctx, PATH[type] ?? 0x8a9a5c);
    rim(g, ctx, ctx.spec.rim ?? 'trees', 'pine', 0.35);
    const colors = [0xf4d35e, 0xf28ea0, 0xffffff, 0x9a8ae0];
    scatter(ctx, 18, 0.2, (x, z, r) => flower(g, x, z, colors[Math.floor(r() * colors.length)]!));
    scatter(ctx, 2, 0.6, (x, z, r) => stone(g, x, z, 0.6 + r() * 0.4));
    scatter(ctx, 2, 0.5, (x, z, r) => bush(g, x, z, 0.7 + r() * 0.4));
    return outdoor(0.95, 1.05, ['#4f7a5a', '#121c1a']);
  },

  marsh(g, ctx) {
    const type = lay(g, ctx, 'mud');
    paths(g, ctx, PATH[type] ?? 0x6a5a40);
    rim(g, ctx, ctx.spec.rim ?? 'reeds', 'dead');
    scatter(ctx, 4, 1.3, (x, z, r) => {
      const s = 0.55 + r() * 0.4;
      pool(g, ctx.parts, 1.3 * s, x, z, 0x3d6a66);
      cyl(g, 0.2, 0.2, 0.02, 0x6f9a4e, x + 0.4 * s, 0.045, z - 0.3 * s, 6).castShadow = false;
      ctx.block(x, z, 1.1 * s);
    });
    scatter(ctx, 7, 0.4, (x, z) => PIECE_BUILDERS.reeds(group(g, x, 0, z), ctx.parts, { piece: 'reeds', at: [x, z] }));
    scatter(ctx, 4, 0.9, (x, z, r) => {
      const species = speciesOf(ctx.spec.trees, 'dead', r);
      if (species) tree(g, ctx, species, x, z, 0.8 + r() * 0.5);
    }, true);
    return outdoor(0.66, 0.6, ['#3a4a48', '#0e1414']);
  },

  road(g, ctx) {
    const type = lay(g, ctx, 'grass');
    const color = PATH[type] ?? 0xb89466;
    paths(g, ctx, color, 2.5);
    // Ruts of the carts and stones kicked to the side.
    const sides = ctx.spec.paths ?? ctx.exits;
    const ns = sides.includes('north') || sides.includes('south');
    for (const o of [-0.55, 0.55]) {
      if (ns) box(g, 0.12, 0.035, sides.includes('north') && sides.includes('south') ? 7.6 : 4, shade(color, 0.8), o, 0, sides.includes('south') ? (sides.includes('north') ? 0 : 2) : -2).castShadow = false;
      else box(g, sides.includes('east') && sides.includes('west') ? 9.6 : 5, 0.035, 0.12, shade(color, 0.8), sides.includes('east') ? (sides.includes('west') ? 0 : 2.5) : -2.5, 0, o).castShadow = false;
    }
    rim(g, ctx, ctx.spec.rim ?? 'fence', 'oak');
    scatter(ctx, 2, 1, (x, z, r) => {
      const species = speciesOf(ctx.spec.trees, 'oak', r);
      if (species) tree(g, ctx, species, x, z, 0.9 + r() * 0.5);
    }, true);
    scatter(ctx, 3, 0.5, (x, z, r) => bush(g, x, z, 0.6 + r() * 0.5));
    scatter(ctx, 4, 0.5, (x, z, r) => stone(g, x, z, 0.4 + r() * 0.5));
    return outdoor(0.92, 1.05, ['#5a7a9a', '#161c2a']);
  },

  field(g, ctx) {
    const type = lay(g, ctx, 'dirt');
    paths(g, ctx, PATH[type] ?? 0xb89a70);
    // Rows of a crop on both sides of the path, in the colour the area file asks for.
    const crop = ctx.spec.tint ? hex(ctx.spec.tint, 0xd9b85a) : 0xd9b85a;
    const r = ctx.random;
    for (let z = -3.4; z <= 3.5; z += 0.62) {
      for (const [from, to] of [[-4.6, -1.4], [1.4, 4.6]] as const) {
        if (Math.abs(z) < 1.2 && (ctx.exits.includes('east') || ctx.exits.includes('west'))) continue;
        for (let x = from; x < to; x += 0.42) {
          if (!ctx.free(x, z, 0.1) && Math.hypot(x, z - 0.4) < 2.6) continue;
          if (ctx.taken(x, z, 0.6) || r() < 0.08 * (2 - growth(ctx))) continue;
          const h = 0.34 + r() * 0.2;
          const stalk = box(g, 0.2, h, 0.2, r() < 0.5 ? crop : shade(crop, 0.86), x, 0, z);
          stalk.castShadow = false;
        }
      }
    }
    rim(g, ctx, ctx.spec.rim ?? 'fence', 'oak');
    return outdoor(0.95, 1.08, ['#6a8aa8', '#181e2c']);
  },

  shore(g, ctx) {
    const type = lay(g, ctx, 'grass');
    paths(g, ctx, PATH[type] ?? 0xb89466);
    rim(g, ctx, ctx.spec.rim ?? 'water');
    scatter(ctx, 5, 0.5, (x, z, r) => stone(g, x, z, 0.5 + r() * 0.6, 0x9a979f));
    scatter(ctx, 3, 0.4, (x, z) => PIECE_BUILDERS.reeds(group(g, x, 0, z), ctx.parts, { piece: 'reeds', at: [x, z] }));
    scatter(ctx, 2, 1, (x, z, r) => {
      const species = speciesOf(ctx.spec.trees, 'willow', r);
      if (species) tree(g, ctx, species, x, z, 0.9 + r() * 0.4);
    }, true);
    return outdoor(0.9, 1, ['#4a7a9a', '#12202a']);
  },

  bridge(g, ctx) {
    const type = lay(g, ctx, 'grass');
    paths(g, ctx, PATH[type] ?? 0xb89466);
    // The water runs along the back of the floor; the bridge takes the north way over it.
    water(g, ctx.parts, 10, 2.1, 0, -2.45, 0x3f7f96);
    for (let x = -4.4; x <= 4.4; x += 1.1) {
      ctx.block(x, -2.45, 1.05);
      if (Math.abs(x) > 1.6 && ctx.random() < 0.5) stone(g, x, -1.3 + ctx.random() * 0.1, 0.4 + ctx.random() * 0.4, 0x9a979f);
    }
    const wood = ctx.spec.tint ? hex(ctx.spec.tint, 0x8a5a36) : 0x8a5a36;
    for (let z = -3.6; z <= -1.2; z += 0.3) box(g, 1.9, 0.1, 0.27, ctx.random() < 0.5 ? wood : shade(wood, 0.86), 0, 0.12, z);
    for (const x of [-0.95, 0.95]) {
      for (const z of [-3.6, -2.4, -1.25]) box(g, 0.12, 0.8, 0.12, shade(wood, 0.7), x, 0.1, z);
      box(g, 0.08, 0.08, 2.5, shade(wood, 0.8), x, 0.8, -2.4);
    }
    rim(g, ctx, ctx.spec.rim ?? 'reeds', 'willow');
    scatter(ctx, 2, 1, (x, z, r) => {
      const species = speciesOf(ctx.spec.trees, 'willow', r);
      if (species) tree(g, ctx, species, x, z, 0.9 + r() * 0.4);
    }, true);
    scatter(ctx, 3, 0.4, (x, z, r) => bush(g, x, z, 0.6 + r() * 0.4));
    return outdoor(0.9, 1, ['#4a7a9a', '#12202a']);
  },

  ruins(g, ctx) {
    const type = lay(g, ctx, 'grass');
    paths(g, ctx, PATH[type] ?? 0x9a9a7a);
    rim(g, ctx, ctx.spec.rim ?? 'ruin', 'oak');
    // What is left of a paved floor, and blocks where they fell.
    for (let i = 0; i < 16 * growth(ctx); i++) {
      const x = Math.round(-4 + ctx.random() * 8);
      const z = Math.round(-3 + ctx.random() * 6);
      if (ctx.taken(x, z, 0.4)) continue;
      box(g, 0.94, 0.04, 0.94, ctx.random() < 0.5 ? 0x9a979f : 0x86838c, x, 0, z).castShadow = false;
    }
    scatter(ctx, 4, 0.7, (x, z, r) => {
      const b = box(g, 0.7 + r() * 0.5, 0.4 + r() * 0.3, 0.5 + r() * 0.3, 0x8f8c96, x, 0, z);
      b.rotation.y = r() * 3;
    });
    scatter(ctx, 2, 0.6, (x, z, r) => {
      // A column, standing broken or lying.
      if (r() < 0.5) cyl(g, 0.3, 0.34, 0.8 + r() * 1.4, 0xb8b4aa, x, 0, z, 8);
      else {
        const c = cyl(g, 0.3, 0.3, 1.6, 0xb8b4aa, x, -0.5, z, 8);
        c.rotation.z = Math.PI / 2;
        c.rotation.y = r() * 3;
      }
    });
    scatter(ctx, 3, 0.5, (x, z, r) => bush(g, x, z, 0.6 + r() * 0.5, 0x4a7a45));
    return outdoor(0.88, 0.95, ['#4a6a6a', '#121a1c']);
  },

  graveyard(g, ctx) {
    const type = lay(g, ctx, 'grass');
    paths(g, ctx, PATH[type] ?? 0x8a8a6a);
    rim(g, ctx, ctx.spec.rim ?? 'fence', 'dead');
    // Rows of headstones on both sides of the way, each a little askew.
    const r = ctx.random;
    for (const z of [-2.6, -1.2, 1.9, 3.1]) {
      for (const x of [-3.9, -2.7, 2.6, 3.8]) {
        if (!ctx.free(x, z, 0.35) || r() < 0.25 * (2 - growth(ctx))) continue;
        const s = group(g, x + (r() - 0.5) * 0.3, 0, z + (r() - 0.5) * 0.2);
        s.rotation.y = (r() - 0.5) * 0.5;
        s.rotation.z = (r() - 0.5) * 0.16;
        const c = r() < 0.5 ? 0x9a979f : 0x86838c;
        if (r() < 0.6) {
          box(s, 0.5, 0.6, 0.14, c, 0, 0, 0);
          cyl(s, 0.25, 0.25, 0.14, c, 0, 0.6 - 0.07, 0, 8).rotation.x = Math.PI / 2;
        } else {
          box(s, 0.42, 0.9, 0.14, c, 0, 0, 0);
        }
        box(s, 0.6, 0.04, 1.1, 0x5a6a40, 0, 0.01, 0.65).castShadow = false;
        ctx.block(x, z, 0.5);
      }
    }
    scatter(ctx, 2, 1, (x, z, rr) => {
      const species = speciesOf(ctx.spec.trees, 'dead', rr);
      if (species) tree(g, ctx, species, x, z, 1 + rr() * 0.4);
    }, true);
    return outdoor(0.74, 0.8, ['#3e4a5a', '#101418']);
  },

  garden(g, ctx) {
    const type = lay(g, ctx, 'grass');
    // Paved walks instead of worn ground.
    const sides = ctx.spec.paths ?? ctx.exits;
    const paved = (x: number, z: number): void => {
      box(g, 0.7, 0.04, 0.7, ctx.random() < 0.5 ? 0xb8b0a0 : 0xa8a090, x, 0, z).castShadow = false;
    };
    for (let i = 1; i <= 4; i++) {
      if (sides.includes('north')) paved((ctx.random() - 0.5) * 0.2, -0.3 - i * 0.82);
      if (sides.includes('south')) paved((ctx.random() - 0.5) * 0.2, 0.5 + i * 0.82);
      if (sides.includes('east')) paved(0.4 + i * 0.95, (ctx.random() - 0.5) * 0.2);
      if (sides.includes('west')) paved(-0.4 - i * 0.95, (ctx.random() - 0.5) * 0.2);
    }
    paved(0, 0.1);
    void type;
    rim(g, ctx, ctx.spec.rim ?? 'hedge', 'oak');
    // Beds of flowers in the corners.
    const colors = [0xf28ea0, 0xf4d35e, 0xffffff, 0x9a8ae0, 0xe0603a];
    scatter(ctx, 4, 1, (x, z, r) => {
      const c = colors[Math.floor(r() * colors.length)]!;
      cyl(g, 0.8, 0.85, 0.1, 0x6a4a32, x, 0, z, 9).castShadow = false;
      for (let i = 0; i < 9; i++) {
        const a = r() * 6.28;
        const d = r() * 0.65;
        flower(g, x + Math.cos(a) * d, z + Math.sin(a) * d, r() < 0.75 ? c : 0xffffff);
      }
    });
    scatter(ctx, 2, 1, (x, z, r) => {
      const species = speciesOf(ctx.spec.trees, 'birch', r);
      if (species) tree(g, ctx, species, x, z, 0.9 + r() * 0.3);
    }, true);
    return outdoor(0.95, 1.05, ['#4f7a6a', '#121c1c']);
  },

  camp(g, ctx) {
    const type = lay(g, ctx, 'dirt');
    paths(g, ctx, PATH[type] ?? 0xb89a70);
    rim(g, ctx, ctx.spec.rim ?? 'palisade', 'pine');
    scatter(ctx, 3, 0.5, (x, z, r) => stone(g, x, z, 0.4 + r() * 0.4));
    scatter(ctx, 2, 0.5, (x, z, r) => {
      // Firewood stacked where it was dropped.
      for (let i = 0; i < 3; i++) beam(g, 0.8, 0.09, 0x7a5234, x + (r() - 0.5) * 0.1, 0.09 + (i === 2 ? 0.16 : 0), z + (i === 2 ? 0.1 : i * 0.2), 'x', 6);
    });
    return outdoor(0.84, 0.95, ['#5a5a4a', '#16140e']);
  },

  cliff(g, ctx) {
    const type = lay(g, ctx, 'rock');
    paths(g, ctx, PATH[type] ?? 0x6e6a78);
    rim(g, ctx, ctx.spec.rim ?? 'cliff', 'pine');
    scatter(ctx, 5, 0.7, (x, z, r) => stone(g, x, z, 0.7 + r() * 0.9, r() < 0.5 ? 0x7a7680 : 0x6a6670));
    scatter(ctx, 3, 0.5, (x, z, r) => bush(g, x, z, 0.5 + r() * 0.4, 0x5a7a4a));
    scatter(ctx, 1, 1, (x, z, r) => {
      const species = speciesOf(ctx.spec.trees, 'pine', r);
      if (species) tree(g, ctx, species, x, z, 0.8 + r() * 0.3);
    }, true);
    return outdoor(0.86, 1, ['#5a6a8a', '#14161e']);
  },

  dock(g, ctx) {
    // Planks over water: the whole floor is a pier, with the water showing along the two far edges.
    lay(g, ctx, 'planks');
    water(g, ctx.parts, 10, 1.5, 0, -3.25, 0x356e86, 0.03);
    water(g, ctx.parts, 1.5, 6.5, -4.25, 0.75, 0x356e86, 0.03);
    for (let x = -4.4; x <= 4.4; x += 1.1) ctx.block(x, -3.25, 0.8);
    for (let z = -2.4; z <= 3.6; z += 1.1) ctx.block(-4.25, z, 0.8);
    // Mooring posts with rope round them.
    for (const [x, z] of [[-3.4, -2.4], [-0.2, -2.45], [3.2, -2.4], [-3.45, 0.8], [-3.4, 3.2]] as const) {
      if (ctx.taken(x, z, 0.6)) continue;
      cyl(g, 0.16, 0.18, 0.9, 0x5a3a26, x, 0, z, 7);
      cyl(g, 0.2, 0.2, 0.12, 0xc9b48a, x, 0.5, z, 7);
    }
    rim(g, ctx, ctx.spec.rim ?? 'none');
    return outdoor(0.9, 1, ['#3f6f8f', '#101c26']);
  },

  rampart(g, ctx) {
    // The walk on top of a wall: the parapet at the back, and the open air beyond it.
    lay(g, ctx, 'slab');
    const c = ctx.spec.tint ? hex(ctx.spec.tint, 0x8f8c96) : 0x8f8c96;
    box(g, 10, 1, 0.6, c, 0, 0, -3.7);
    for (let x = -4.6; x <= 4.6; x += 1.15) box(g, 0.6, 0.6, 0.6, shade(c, ctx.random() < 0.5 ? 0.94 : 1.05), x, 1, -3.7);
    box(g, 0.6, 1, 8, c, -4.7, 0, 0);
    for (let z = -3.4; z <= 3.5; z += 1.15) box(g, 0.6, 0.6, 0.6, shade(c, ctx.random() < 0.5 ? 0.94 : 1.05), -4.7, 1, z);
    for (let x = -4.4; x <= 4.4; x += 1.1) ctx.block(x, -3.7, 0.6);
    // A tower rises at the far corner.
    box(g, 2, 3.6, 2, shade(c, 0.94), -4, 0, -3);
    for (const [x, z] of [[-4.75, -3.75], [-3.25, -3.75], [-4.75, -2.25], [-3.25, -2.25]] as const) box(g, 0.5, 0.5, 0.5, c, x, 3.6, z);
    box(g, 0.4, 0.8, 0.06, 0x23252e, -3.5, 2.2, -1.98);
    ctx.block(-4, -3, 1.6);
    return outdoor(0.9, 1.05, ['#5a7aa8', '#161c2c']);
  },

  cave(g, ctx) {
    lay(g, ctx, 'rock');
    walls(g, ctx, 'cave');
    scatter(ctx, 5, 0.7, (x, z, rr) => {
      cone(g, 0.3 * (0.6 + rr() * 0.6), 1.1 * (0.6 + rr() * 0.6), 0x6a6575, x, 0, z, 5);
    });
    scatter(ctx, 3, 0.5, (x, z, rr) => stone(g, x, z, 0.5 + rr() * 0.5, 0x55515c));
    return { ambient: 0.62, sun: 0.36, bg: ['#2a2838', '#0c0c14'], indoor: true, door: 'none' };
  },

  mine(g, ctx) {
    lay(g, ctx, 'dirt');
    walls(g, ctx, 'cave', ctx.spec.tint ? hex(ctx.spec.tint, 0x5a4e44) : 0x5a4e44);
    // Timber frames hold the rock up, and ore shows in it here and there.
    for (const x of [-3.2, 0, 3.2]) {
      if (x === 0 && ctx.exits.includes('north')) continue;
      if (ctx.taken(x, -3.3, 1)) continue;
      box(g, 0.24, 2.9, 0.24, 0x7a5234, x - 1, 0, -3.1);
      box(g, 0.24, 2.9, 0.24, 0x6a4428, x + 1, 0, -3.1);
      box(g, 2.6, 0.26, 0.3, 0x8a5a36, x, 2.9, -3.1);
    }
    const ore = ctx.spec.tint ? 0xd9b04a : [0xd9b04a, 0x6ac0d0, 0xc07a4a][Math.floor(ctx.random() * 3)]!;
    for (let i = 0; i < 9; i++) box(g, 0.14, 0.14, 0.06, ore, -4.4 + ctx.random() * 8.8, 0.5 + ctx.random() * 2, -3.22 + ctx.random() * 0.1, true);
    scatter(ctx, 4, 0.5, (x, z, rr) => stone(g, x, z, 0.4 + rr() * 0.5, 0x6a5e54));
    return { ambient: 0.6, sun: 0.38, bg: ['#30281e', '#0e0b08'], indoor: true, door: 'none' };
  },

  grotto(g, ctx) {
    lay(g, ctx, 'rock');
    walls(g, ctx, 'cave', ctx.spec.tint ? hex(ctx.spec.tint, 0x3e4658) : 0x3e4658);
    // Still water fills the back of the cave.
    const deep = 0x2a5a7a;
    pool(g, ctx.parts, 2.5, -2.4, -1.9, deep);
    pool(g, ctx.parts, 1.9, 0.6, -2.5, deep);
    pool(g, ctx.parts, 1.6, -3.4, 0.6, deep);
    for (const [x, z, rad] of [[-2.4, -1.9, 2.3], [0.6, -2.5, 1.7], [-3.4, 0.6, 1.4]] as const) ctx.block(x, z, rad);
    // Pale crystals at the water's edge give a little light of their own.
    for (const [x, z] of [[2.6, -3], [-0.4, -0.3], [-4.2, 2.3]] as const) {
      if (ctx.taken(x, z, 0.6)) continue;
      for (let i = 0; i < 3; i++) cone(g, 0.1, 0.4 + ctx.random() * 0.4, 0x9ae0e8, x + (ctx.random() - 0.5) * 0.4, 0, z + (ctx.random() - 0.5) * 0.4, 4, true);
    }
    lumeLight(g, ctx.parts, -1.6, 1.2, -1.6, 3.5);
    scatter(ctx, 3, 0.5, (x, z, rr) => stone(g, x, z, 0.5 + rr() * 0.5, 0x4a5262));
    return { ambient: 0.58, sun: 0.34, bg: ['#1e2c40', '#080c14'], indoor: true, door: 'none' };
  },

  dungeon(g, ctx) {
    lay(g, ctx, 'slab');
    walls(g, ctx, ctx.spec.walls ?? 'dark', ctx.spec.tint ? undefined : 0x5f6474);
    wallTorches(g, ctx, 8);
    if (!ctx.taken(-4.9, 2.2, 1.3) && growth(ctx) > 0) for (let i = 0; i < 7; i++) cyl(g, 0.05, 0.05, 2.3, 0x2c2f3a, -4.9, 0, 1.2 + i * 0.32, 6);
    return indoor(0.6, 0.34, ['#232a40', '#0a0c14']);
  },

  crypt(g, ctx) {
    lay(g, ctx, 'slab');
    walls(g, ctx, ctx.spec.walls ?? 'dark', ctx.spec.tint ? undefined : 0x4f4a5e);
    wallTorches(g, ctx, 9);
    // Burial niches in the left wall.
    for (let i = 0; i < 3; i++) {
      if (ctx.taken(-4.9, -2.4 + i * 2.2, 0.9) || (i === 1 && ctx.exits.includes('west'))) continue;
      box(g, 0.1, 0.7, 1.5, 0x26222e, -4.97, 0.5, -2.4 + i * 2.2);
      ball(g, 0.13, 0xe8e2d0, -4.86, 0.65, -2.6 + i * 2.2);
    }
    return indoor(0.58, 0.32, ['#30243e', '#0b0812'], 'hole');
  },
};
