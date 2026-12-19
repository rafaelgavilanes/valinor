import type { EntityView, ItemIcon, MiniBody, MiniHat, MiniHeld, MiniSpec } from '@aurinor/shared';
import * as THREE from 'three';
import { ball, box, cone, cyl, group, hex, shade, type Parent } from './build';

/** What race, class and weapon do to a player's miniature. Unknown ids fall back to a plain figure. */
const RACE_LOOK: Record<string, { skin: number; tall: number; wide: number; ears?: boolean }> = {
  human: { skin: 0xe7b98f, tall: 1, wide: 1 },
  dwarf: { skin: 0xd9a57e, tall: 0.82, wide: 1.22 },
  elf: { skin: 0xf0d9c0, tall: 1.13, wide: 0.9, ears: true },
  halfling: { skin: 0xe2b58c, tall: 0.76, wide: 0.9 },
  'half-elf': { skin: 0xecc9a6, tall: 1.06, wide: 0.95, ears: true },
  gnome: { skin: 0xe0b090, tall: 0.68, wide: 1.02 },
  'half-orc': { skin: 0x8fa56c, tall: 1.1, wide: 1.18 },
};

const CLASS_LOOK: Record<string, { color: number; accent: number; hat: MiniHat; held: MiniHeld }> = {
  warrior: { color: 0xb8322e, accent: 0x8a94a4, hat: 'helm', held: 'sword' },
  mage: { color: 0x3a5a9a, accent: 0xc9a24a, hat: 'wizard', held: 'staff' },
  cleric: { color: 0xe2dccb, accent: 0xc9a24a, hat: 'hood', held: 'mace' },
  thief: { color: 0x3f4a44, accent: 0x6a452a, hat: 'hood', held: 'dagger' },
  paladin: { color: 0xc9cfd8, accent: 0xc9a24a, hat: 'helm', held: 'sword' },
  ranger: { color: 0x3f6a3a, accent: 0x6a452a, hat: 'hood', held: 'sword' },
  druid: { color: 0x7a6238, accent: 0x5a8a4a, hat: 'hood', held: 'staff' },
  barbarian: { color: 0x8a5a36, accent: 0x3a2a1a, hat: 'hair', held: 'mace' },
};

const WEAPON_HELD: Record<string, MiniHeld> = { sword: 'sword', dagger: 'dagger', mace: 'mace', staff: 'staff', spear: 'spear', hammer: 'hammer' };

/** Colour of the round base: tells at a glance what kind of thing this is. */
const BASE_COLOR = { self: 0xe8c170, player: 0x3a78c2, npc: 0x7a5a3a, mob: 0x6a2a2a, item: 0x4a4a52, corpse: 0x3a3a44 } as const;

function base(g: Parent, color: number, r = 0.4): void {
  cyl(g, r, r, 0.07, color, 0, 0, 0, 14);
}

function hat(g: Parent, kind: MiniHat, color: number, accent: number): number {
  switch (kind) {
    case 'hair':
      ball(g, 0.215, accent, 0, 0.94, -0.04).scale.set(1, 0.8, 1);
      return 1.3;
    case 'bun':
      ball(g, 0.215, accent, 0, 0.93, -0.04).scale.set(1, 0.8, 1);
      ball(g, 0.12, accent, 0, 1.12, -0.1);
      return 1.4;
    case 'cap':
      cyl(g, 0.2, 0.22, 0.12, accent, 0, 0.98, 0, 8);
      box(g, 0.26, 0.04, 0.16, accent, 0, 0.98, 0.2);
      return 1.3;
    case 'hood':
      ball(g, 0.25, shade(color, 0.8), 0, 0.92, -0.05).scale.set(1, 0.95, 1);
      cone(g, 0.12, 0.2, shade(color, 0.8), 0, 1.08, -0.1, 5);
      return 1.4;
    case 'helm':
      cyl(g, 0.23, 0.23, 0.16, 0x6d7684, 0, 0.98, 0, 8);
      cone(g, 0.08, 0.2, 0x6d7684, 0, 1.14, 0, 6);
      return 1.5;
    case 'wizard':
      cyl(g, 0.34, 0.34, 0.04, color, 0, 1.02, 0, 10);
      cone(g, 0.2, 0.55, color, 0, 1.04, 0, 8);
      return 1.75;
    case 'crown':
      cyl(g, 0.2, 0.17, 0.12, 0xe8c170, 0, 1.04, 0, 6);
      return 1.4;
    default:
      return 1.25;
  }
}

function held(g: Parent, kind: MiniHeld): void {
  const x = 0.32;
  switch (kind) {
    case 'sword':
      box(g, 0.05, 0.6, 0.05, 0xd0d4dc, x, 0.35, 0.05);
      box(g, 0.18, 0.04, 0.05, 0x8a5a36, x, 0.5, 0.05);
      break;
    case 'dagger':
      box(g, 0.04, 0.3, 0.04, 0xd0d4dc, x, 0.42, 0.08);
      box(g, 0.12, 0.04, 0.05, 0x3a3a44, x, 0.42, 0.08);
      break;
    case 'mace':
      box(g, 0.05, 0.5, 0.05, 0x6a452a, x, 0.3, 0.05);
      ball(g, 0.1, 0x8a8f9a, x, 0.86, 0.05);
      break;
    case 'staff':
      cyl(g, 0.03, 0.03, 1.5, 0x6a452a, x, 0.07, 0, 5);
      ball(g, 0.08, 0xffe9a8, x, 1.62, 0, true);
      break;
    case 'spear':
      cyl(g, 0.03, 0.03, 1.7, 0x6a452a, x, 0.07, 0, 5);
      cone(g, 0.07, 0.24, 0xd0d4dc, x, 1.77, 0, 4);
      break;
    case 'hammer':
      box(g, 0.06, 0.5, 0.06, 0x6a452a, x, 0.3, 0);
      box(g, 0.2, 0.14, 0.14, 0x55555f, x, 0.8, 0);
      break;
    case 'shield':
      cyl(g, 0.2, 0.2, 0.05, 0x8a94a4, -x, 0.45, 0.12, 8).rotation.x = Math.PI / 2;
      break;
    case 'book':
      box(g, 0.2, 0.26, 0.07, 0x8a3a3a, x - 0.06, 0.4, 0.2);
      box(g, 0.16, 0.22, 0.08, 0xf1ead8, x - 0.06, 0.42, 0.2);
      break;
    case 'broom':
      cyl(g, 0.025, 0.025, 1.3, 0x8a5a36, x, 0.25, 0, 5);
      cone(g, 0.12, 0.3, 0xd8b45a, x, 0.07, 0, 6).rotation.x = Math.PI;
      break;
    case 'ladle':
      cyl(g, 0.025, 0.025, 0.8, 0x8a5a36, x, 0.3, 0.05, 5);
      ball(g, 0.09, 0x8a8f9a, x, 1.12, 0.05);
      break;
    default:
  }
}

function humanoid(g: Parent, spec: MiniSpec): number {
  const race = spec.race ? RACE_LOOK[spec.race] : undefined;
  const cls = spec.cls ? CLASS_LOOK[spec.cls] : undefined;
  const color = hex(spec.color, cls?.color ?? 0x7a6a5a);
  const accent = hex(spec.accent, cls?.accent ?? 0x4a3a2a);
  const skin = hex(spec.skin, race?.skin ?? 0xe7b98f);
  const figure = group(g);
  figure.scale.set(race?.wide ?? 1, race?.tall ?? 1, race?.wide ?? 1);
  cyl(figure, 0.17, 0.29, 0.62, color, 0, 0.07, 0, 8);
  cyl(figure, 0.24, 0.26, 0.07, accent, 0, 0.3, 0, 8);
  ball(figure, 0.21, skin, 0, 0.88, 0);
  ball(figure, 0.03, 0x1a1a22, -0.08, 0.9, 0.19, true);
  ball(figure, 0.03, 0x1a1a22, 0.08, 0.9, 0.19, true);
  if (race?.ears) {
    cone(figure, 0.05, 0.2, skin, -0.22, 0.86, 0, 4).rotation.z = 1.1;
    cone(figure, 0.05, 0.2, skin, 0.22, 0.86, 0, 4).rotation.z = -1.1;
  }
  const top = hat(figure, spec.hat ?? cls?.hat ?? 'none', color, accent);
  held(figure, spec.held ?? (spec.weapon ? WEAPON_HELD[spec.weapon] : undefined) ?? cls?.held ?? 'none');
  return top * (race?.tall ?? 1);
}

function quadruped(g: Parent, spec: MiniSpec): number {
  const c = hex(spec.color, 0x8a8f9a);
  const eye = hex(spec.accent, 0x1a1a22);
  box(g, 0.85, 0.36, 0.36, c, 0, 0.25, 0);
  box(g, 0.32, 0.3, 0.3, shade(c, 1.15), 0.5, 0.36, 0);
  for (const [a, b] of [[-0.3, -0.12], [-0.3, 0.12], [0.3, -0.12], [0.3, 0.12]] as const) box(g, 0.09, 0.25, 0.09, shade(c, 0.8), a, 0.02, b);
  cone(g, 0.06, 0.16, c, 0.48, 0.66, -0.1, 4);
  cone(g, 0.06, 0.16, c, 0.48, 0.66, 0.1, 4);
  box(g, 0.3, 0.08, 0.08, c, -0.55, 0.5, 0).rotation.z = -0.5;
  ball(g, 0.035, eye, 0.66, 0.54, -0.09, true);
  ball(g, 0.035, eye, 0.66, 0.54, 0.09, true);
  return 1.0;
}

function goblin(g: Parent, spec: MiniSpec): number {
  const skin = hex(spec.skin, 0x7fae45);
  cyl(g, 0.14, 0.22, 0.42, hex(spec.color, 0x6a4a2a), 0, 0.07, 0, 7);
  ball(g, 0.2, skin, 0, 0.64, 0);
  cone(g, 0.06, 0.26, skin, -0.26, 0.56, 0, 4).rotation.z = 1.3;
  cone(g, 0.06, 0.26, skin, 0.26, 0.56, 0, 4).rotation.z = -1.3;
  ball(g, 0.04, 0xffe27a, 0.09, 0.68, 0.17, true);
  ball(g, 0.04, 0xffe27a, -0.09, 0.68, 0.17, true);
  if (spec.hat === 'crown') cyl(g, 0.16, 0.14, 0.12, 0xe8c170, 0, 0.82, 0, 6);
  if (spec.accent) box(g, 0.4, 0.5, 0.05, hex(spec.accent, 0xa0282e), 0, 0.1, -0.2);
  held(g, spec.held ?? 'dagger');
  return 1.05;
}

function skeleton(g: Parent, spec: MiniSpec): number {
  const bone = hex(spec.color, 0xe8e2d0);
  box(g, 0.26, 0.5, 0.14, bone, 0, 0.12, 0);
  ball(g, 0.19, shade(bone, 1.05), 0, 0.84, 0);
  ball(g, 0.045, 0x1a1a22, 0.07, 0.86, 0.16, true);
  ball(g, 0.045, 0x1a1a22, -0.07, 0.86, 0.16, true);
  box(g, 0.06, 0.45, 0.06, bone, -0.2, 0.15, 0);
  box(g, 0.06, 0.45, 0.06, bone, 0.2, 0.15, 0);
  held(g, spec.held ?? 'sword');
  return 1.3;
}

function spider(g: Parent, spec: MiniSpec): number {
  const c = hex(spec.color, 0x2e2a36);
  ball(g, 0.3, c, -0.15, 0.36, 0).scale.set(1.2, 0.9, 1);
  ball(g, 0.18, shade(c, 1.3), 0.3, 0.32, 0);
  for (let i = 0; i < 4; i++) {
    for (const side of [-1, 1]) {
      const leg = box(g, 0.05, 0.5, 0.05, shade(c, 0.8), -0.2 + i * 0.16, 0.05, side * 0.36);
      leg.rotation.x = side * 0.7;
    }
  }
  for (const z of [-0.07, 0.07]) ball(g, 0.035, hex(spec.accent, 0xd94a3a), 0.45, 0.38, z, true);
  return 0.9;
}

function serpent(g: Parent, spec: MiniSpec): number {
  const c = hex(spec.color, 0x5a7a3a);
  const belly = hex(spec.accent, shade(c, 1.4));
  for (let i = 0; i < 7; i++) {
    ball(g, 0.14 - i * 0.008, i % 2 ? c : belly, -0.5 + i * 0.16, 0.14, Math.sin(i * 1.1) * 0.18);
  }
  ball(g, 0.15, c, 0.62, 0.42, 0);
  cyl(g, 0.1, 0.12, 0.3, c, 0.56, 0.14, 0.02, 6);
  ball(g, 0.03, 0xffe27a, 0.72, 0.46, -0.07, true);
  ball(g, 0.03, 0xffe27a, 0.72, 0.46, 0.07, true);
  return 0.85;
}

function blob(g: Parent, spec: MiniSpec): number {
  const c = hex(spec.color, 0x5aa06a);
  ball(g, 0.42, c, 0, 0.3, 0).scale.set(1, 0.72, 1);
  ball(g, 0.2, shade(c, 1.2), 0.2, 0.52, 0.05).scale.set(1, 0.7, 1);
  ball(g, 0.05, 0x1a1a22, 0.1, 0.42, 0.34, true);
  ball(g, 0.05, 0x1a1a22, -0.14, 0.42, 0.32, true);
  return 0.9;
}

function wisp(g: Parent, spec: MiniSpec): number {
  const c = hex(spec.color, 0x9fe8ff);
  const core = group(g, 0, 0.75, 0);
  ball(core, 0.2, c, 0, 0, 0, true);
  ball(core, 0.1, 0xffffff, 0, 0, 0, true);
  ball(core, 0.07, c, 0.26, 0.12, 0, true);
  ball(core, 0.05, c, -0.22, -0.14, 0.1, true);
  core.userData.float = true;
  return 1.2;
}

const BODIES: Record<MiniBody, (g: Parent, spec: MiniSpec) => number> = { humanoid, quadruped, goblin, skeleton, spider, serpent, blob, wisp };

/** Bodies drawn along the x axis: they face where the nose points, not where the chest does. */
const SIDEWAYS: ReadonlySet<MiniBody> = new Set(['quadruped', 'spider', 'serpent']);

export interface Mini {
  root: THREE.Group;
  /** The figure without its base: what lies down, hops and tilts. */
  figure: THREE.Group;
  /** Height at which the label floats. */
  height: number;
  sideways: boolean;
}

/** Small shapes for what lies on a floor. Each returns the height of its label. */
const ITEMS: Record<ItemIcon, (g: Parent) => number> = {
  sack(g) {
    ball(g, 0.2, 0x8a6a42, 0, 0.2, 0).scale.set(1, 0.9, 1);
    cyl(g, 0.05, 0.09, 0.1, 0x6a4a2a, 0, 0.34, 0, 6);
    return 0.6;
  },
  weapon(g) {
    const blade = box(g, 0.07, 0.03, 0.6, 0xd0d4dc, 0, 0.08, 0);
    blade.rotation.y = 0.6;
    box(g, 0.22, 0.04, 0.06, 0x8a5a36, -0.12, 0.08, -0.18).rotation.y = 0.6;
    return 0.45;
  },
  armor(g) {
    box(g, 0.34, 0.3, 0.2, 0x7a6a5a, 0, 0.07, 0);
    box(g, 0.12, 0.2, 0.16, 0x6a5a4a, -0.22, 0.14, 0);
    box(g, 0.12, 0.2, 0.16, 0x6a5a4a, 0.22, 0.14, 0);
    return 0.6;
  },
  food(g) {
    ball(g, 0.15, 0xc9a06a, 0, 0.16, 0).scale.set(1.3, 0.7, 1);
    return 0.45;
  },
  drink(g) {
    ball(g, 0.16, 0x7a4a2a, 0, 0.2, 0).scale.set(1, 1.1, 0.8);
    cyl(g, 0.04, 0.06, 0.12, 0x3a2a1a, 0, 0.36, 0, 6);
    return 0.65;
  },
  potion(g) {
    cyl(g, 0.11, 0.13, 0.2, 0x9fe8ff, 0, 0.07, 0, 7, true);
    cyl(g, 0.04, 0.05, 0.1, 0xd8d0c0, 0, 0.27, 0, 6);
    return 0.6;
  },
  scroll(g) {
    const roll = cyl(g, 0.06, 0.06, 0.4, 0xf1ead8, 0, 0.07, 0, 7);
    roll.rotation.z = Math.PI / 2;
    box(g, 0.05, 0.14, 0.14, 0xb23a2e, 0, 0.07, 0);
    return 0.4;
  },
  light(g) {
    const stick = cyl(g, 0.03, 0.03, 0.5, 0x6a452a, 0, 0.07, 0, 5);
    stick.rotation.z = 1.1;
    ball(g, 0.07, 0x3a2a1a, 0.2, 0.2, 0);
    return 0.5;
  },
  key(g) {
    cyl(g, 0.08, 0.08, 0.03, 0xe8c170, -0.1, 0.07, 0, 8);
    box(g, 0.26, 0.03, 0.04, 0xe8c170, 0.08, 0.07, 0);
    return 0.4;
  },
  gem(g) {
    ball(g, 0.11, 0x8ad4a0, 0, 0.18, 0, true);
    return 0.5;
  },
  coins(g) {
    for (const [x, z, h] of [[0, 0, 0.1], [0.12, 0.06, 0.06], [-0.1, 0.08, 0.04]] as const) cyl(g, 0.08, 0.08, h, 0xe8c170, x, 0.07, z, 8);
    return 0.4;
  },
  chest(g) {
    box(g, 0.44, 0.26, 0.3, 0x7a4a2a, 0, 0.07, 0);
    box(g, 0.46, 0.06, 0.32, 0xc9a24a, 0, 0.3, 0);
    return 0.6;
  },
  corpse(g) {
    box(g, 0.62, 0.14, 0.3, 0x6a6470, 0.05, 0.07, 0);
    ball(g, 0.15, 0xd8d0c0, -0.38, 0.2, 0);
    box(g, 0.3, 0.1, 0.1, 0x5a5460, 0.45, 0.07, 0.1);
    box(g, 0.3, 0.1, 0.1, 0x5a5460, 0.45, 0.07, -0.1);
    return 0.6;
  },
};

/** An object on the floor: no pedestal, only a faint disc so that a thumb finds it. */
function buildItem(entity: EntityView): Mini {
  const root = new THREE.Group();
  cyl(root, 0.42, 0.42, 0.03, entity.kind === 'corpse' ? 0x2a2630 : 0x2e3140, 0, 0, 0, 12);
  const figure = group(root);
  const height = (ITEMS[entity.icon ?? 'sack'] ?? ITEMS.sack)(figure);
  return { root, figure, height, sideways: false };
}

export function buildMini(entity: EntityView): Mini {
  if (entity.kind === 'item' || entity.kind === 'corpse') return buildItem(entity);
  const spec = entity.mini;
  const root = new THREE.Group();
  const scale = spec.scale ?? 1;
  const baseColor = entity.self ? BASE_COLOR.self : BASE_COLOR[entity.kind];
  base(root, baseColor, SIDEWAYS.has(spec.body) ? 0.5 * Math.max(0.7, scale) : 0.4 * Math.max(0.8, scale));
  if (entity.self) cyl(root, 0.5, 0.5, 0.03, 0xffe9a8, 0, 0, 0, 16, true);
  const figure = group(root);
  figure.scale.setScalar(scale);
  const height = (BODIES[spec.body] ?? humanoid)(figure, spec) * scale;
  return { root, figure, height, sideways: SIDEWAYS.has(spec.body) };
}
