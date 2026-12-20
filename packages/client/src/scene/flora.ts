import type { SceneTrees } from '@aurinor/shared';
import { ball, box, cone, cyl, group, shade, type Parent, type SceneParts } from './build';

/**
 * Trees and what grows around them. Kinds plant them by themselves and area files place them as pieces;
 * both come here, so that an oak is the same oak everywhere. Every crown is a group of its own that the
 * wind moves a little.
 */

export type Species = 'pine' | 'oak' | 'birch' | 'willow' | 'dead' | 'autumn';

const BARK = 0x6a4a32;
const BARK_DARK = 0x4a3a2e;

/** Crown colours, light to dark, so that a wood is not one flat green. */
const LEAVES: Record<Exclude<Species, 'dead'>, number[]> = {
  pine: [0x3f7f4a, 0x356e42, 0x4a8a52],
  oak: [0x4f9a45, 0x3f8a3c, 0x64a84e],
  birch: [0x9cc45a, 0x86b44e, 0xb4d06a],
  willow: [0x7fae5a, 0x6f9e52, 0x8fba66],
  autumn: [0xd9822e, 0xc4562a, 0xe0a83a],
};

/** Plants one tree at the origin of `g`. `r` picks its small differences. */
export function plant(species: Species, g: Parent, parts: SceneParts, r: () => number = Math.random): void {
  const crown = group(g, 0, 0, 0);
  crown.userData.sway = 0.02 + r() * 0.02;
  crown.userData.phase = r() * 6.28;
  const pick = (list: number[]): number => list[Math.floor(r() * list.length)]!;
  if (species === 'pine') {
    cyl(g, 0.12, 0.17, 0.7, BARK, 0, 0, 0, 6);
    const tone = LEAVES.pine;
    const tiers = 3 + (r() < 0.4 ? 1 : 0);
    for (let i = 0; i < tiers; i++) {
      const k = 1 - i / (tiers + 0.6);
      cone(crown, 0.95 * k + 0.12, 1.05, tone[i % tone.length]!, 0, 0.5 + i * 0.62, 0, 6).rotation.y = r() * 3;
    }
  } else if (species === 'oak' || species === 'autumn') {
    const tone = LEAVES[species];
    cyl(g, 0.16, 0.24, 1.25, BARK, 0, 0, 0, 6);
    cyl(g, 0.07, 0.1, 0.7, BARK, 0.25, 0.85, 0.05, 5).rotation.z = -0.8;
    cyl(g, 0.07, 0.1, 0.6, BARK, -0.22, 0.95, -0.05, 5).rotation.z = 0.7;
    ball(crown, 0.95, pick(tone), 0, 2.05, 0).scale.y = 0.85;
    ball(crown, 0.68, pick(tone), 0.62, 1.75, 0.2);
    ball(crown, 0.62, pick(tone), -0.6, 1.8, -0.15);
    ball(crown, 0.55, pick(tone), 0.1, 2.55, -0.3);
  } else if (species === 'birch') {
    const tone = LEAVES.birch;
    cyl(g, 0.08, 0.11, 1.9, 0xe8e4d8, 0, 0, 0, 6);
    for (const y of [0.35, 0.8, 1.2, 1.55]) box(g, 0.2, 0.05, 0.2, 0x3a3632, 0, y, 0).rotation.y = r() * 3;
    ball(crown, 0.6, pick(tone), 0, 2.15, 0).scale.y = 1.25;
    ball(crown, 0.42, pick(tone), 0.3, 1.75, 0.15);
    ball(crown, 0.4, pick(tone), -0.28, 1.9, -0.1);
  } else if (species === 'willow') {
    const tone = LEAVES.willow;
    cyl(g, 0.18, 0.28, 1.4, BARK_DARK, 0, 0, 0, 6).rotation.z = 0.08;
    ball(crown, 0.9, pick(tone), 0, 2.0, 0).scale.y = 0.6;
    // The hanging curtain: long drops all round the crown.
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + r() * 0.3;
      const len = 1 + r() * 0.6;
      cone(crown, 0.2, len, tone[i % tone.length]!, Math.cos(a) * 0.78, 1.95 - len, Math.sin(a) * 0.78, 4).rotation.x = Math.PI;
    }
  } else {
    // Dead: a bare trunk and crooked branches.
    const s = 0.9 + r() * 0.3;
    cyl(g, 0.08 * s, 0.17 * s, 1.9 * s, 0x4a4038, 0, 0, 0, 5);
    cyl(crown, 0.04, 0.06, 0.9 * s, 0x4a4038, 0.24 * s, 1.15 * s, 0, 4).rotation.z = -0.9;
    cyl(crown, 0.04, 0.06, 0.7 * s, 0x4a4038, -0.2 * s, 1.5 * s, 0.05, 4).rotation.z = 0.8;
    cyl(crown, 0.03, 0.05, 0.5 * s, 0x4a4038, 0.05, 1.75 * s, -0.16 * s, 4).rotation.x = 0.7;
  }
  parts.sway.push(crown);
}

/** The species a scenery plants: one of them, or a seeded mix. */
export function speciesOf(trees: SceneTrees | undefined, fallback: Species, r: () => number): Species | null {
  const t = trees ?? fallback;
  if (t === 'none') return null;
  if (t === 'mixed') return (['pine', 'oak', 'birch', 'oak'] as const)[Math.floor(r() * 4)]!;
  return t;
}

export function bush(g: Parent, x: number, z: number, s: number, color = 0x4f8a45): void {
  ball(g, 0.42 * s, color, x, 0.3 * s, z).scale.y = 0.75;
  ball(g, 0.3 * s, shade(color, 1.14), x + 0.3 * s, 0.24 * s, z + 0.12 * s);
  ball(g, 0.26 * s, shade(color, 0.88), x - 0.28 * s, 0.2 * s, z - 0.1 * s);
}

export function stone(g: Parent, x: number, z: number, s: number, color = 0x8a8790): void {
  ball(g, 0.4 * s, color, x, 0.18 * s, z).scale.y = 0.65;
}

/** A clump of grass blades. Too small to throw a shadow worth paying for. */
export function tuft(g: Parent, x: number, z: number, s: number, color: number): void {
  for (const [dx, dz, h] of [[0, 0, 0.26], [0.09, 0.04, 0.18], [-0.07, 0.06, 0.2]] as const) {
    const blade = cone(g, 0.05 * s, h * s, color, x + dx * s, 0, z + dz * s, 4);
    blade.castShadow = false;
  }
}

export function flower(g: Parent, x: number, z: number, color: number): void {
  const stem = cyl(g, 0.015, 0.015, 0.16, 0x4f8a45, x, 0, z, 4);
  stem.castShadow = false;
  ball(g, 0.07, color, x, 0.2, z).castShadow = false;
}

export function toadstool(g: Parent, x: number, z: number, s = 1, cap = 0xd94a3a): void {
  cyl(g, 0.04 * s, 0.05 * s, 0.14 * s, 0xf1ead8, x, 0, z, 5).castShadow = false;
  ball(g, 0.1 * s, cap, x, 0.17 * s, z).scale.y = 0.6;
}
