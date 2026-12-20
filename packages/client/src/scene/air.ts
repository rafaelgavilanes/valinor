import type { SceneAir } from '@aurinor/shared';
import * as THREE from 'three';
import { rng } from './build';

/**
 * Small things that move in the air of a room: fireflies, dust in a shaft of light, embers, falling leaves.
 * Each kind is one instanced mesh, so a whole swarm costs the phone a single draw.
 */

interface Swarm {
  mesh: THREE.InstancedMesh;
  /** Where each one starts, and a number of its own to keep it out of step with the others. */
  seeds: Array<{ x: number; y: number; z: number; k: number }>;
  move(s: { x: number; y: number; z: number; k: number }, t: number, out: THREE.Object3D): void;
}

export interface Air {
  update(t: number): void;
  dispose(): void;
}

const wrap = (v: number, span: number): number => ((v % span) + span) % span;

interface Recipe {
  count: number;
  geo: () => THREE.BufferGeometry;
  color: number;
  opacity: number;
  add: boolean;
  /** Height of the band they live in. */
  low: number;
  high: number;
  move: Swarm['move'];
}

const RECIPES: Record<SceneAir, Recipe> = {
  fireflies: {
    count: 14,
    geo: () => new THREE.IcosahedronGeometry(0.055, 0),
    color: 0xfff3a0,
    opacity: 1,
    add: true,
    low: 0.4,
    high: 2.2,
    move(s, t, o) {
      o.position.set(s.x + 0.7 * Math.sin(t * 0.5 + s.k * 9), s.y + 0.35 * Math.sin(t * 0.8 + s.k * 5), s.z + 0.7 * Math.cos(t * 0.4 + s.k * 7));
      o.scale.setScalar(Math.max(0.01, 0.4 + 0.9 * Math.sin(t * 1.7 + s.k * 30)));
    },
  },
  dust: {
    count: 26,
    geo: () => new THREE.IcosahedronGeometry(0.028, 0),
    color: 0xfff6e0,
    opacity: 0.55,
    add: false,
    low: 0.3,
    high: 3,
    move(s, t, o) {
      o.position.set(s.x + 0.3 * Math.sin(t * 0.3 + s.k * 9), 0.3 + wrap(s.y - t * 0.05 * (0.5 + s.k), 2.7), s.z + 0.3 * Math.cos(t * 0.25 + s.k * 7));
      o.scale.setScalar(1);
    },
  },
  embers: {
    count: 16,
    geo: () => new THREE.IcosahedronGeometry(0.04, 0),
    color: 0xff9a3c,
    opacity: 1,
    add: true,
    low: 0.2,
    high: 3.4,
    move(s, t, o) {
      const y = wrap(s.y + t * (0.35 + s.k * 0.4), 3.2);
      o.position.set(s.x * 0.45 + 0.25 * Math.sin(t * 1.3 + s.k * 20) * (y / 2), 0.3 + y, s.z * 0.45 + 0.25 * Math.cos(t * 1.1 + s.k * 11) * (y / 2));
      o.scale.setScalar(Math.max(0.01, 1 - y / 3.2));
    },
  },
  spores: {
    count: 18,
    geo: () => new THREE.IcosahedronGeometry(0.045, 0),
    color: 0x9af0d0,
    opacity: 0.9,
    add: true,
    low: 0.2,
    high: 2.6,
    move(s, t, o) {
      o.position.set(s.x + 0.2 * Math.sin(t * 0.4 + s.k * 9), 0.2 + wrap(s.y + t * 0.07 * (0.4 + s.k), 2.4), s.z + 0.2 * Math.cos(t * 0.35 + s.k * 7));
      o.scale.setScalar(0.6 + 0.4 * Math.sin(t * 1.1 + s.k * 30));
    },
  },
  leaves: {
    count: 12,
    geo: () => new THREE.BoxGeometry(0.13, 0.012, 0.08),
    color: 0xd9822e,
    opacity: 1,
    add: false,
    low: 0.2,
    high: 4,
    move(s, t, o) {
      const y = 4 - wrap(4 - s.y + t * (0.32 + s.k * 0.2), 3.9);
      o.position.set(s.x + 0.5 * Math.sin(t * 0.9 + s.k * 12) + (4 - y) * 0.15, y, s.z + 0.3 * Math.cos(t * 0.7 + s.k * 5));
      o.rotation.set(t * 1.7 + s.k * 9, t * 0.9, Math.sin(t * 2 + s.k * 4));
      o.scale.setScalar(1);
    },
  },
  snow: {
    count: 44,
    geo: () => new THREE.IcosahedronGeometry(0.035, 0),
    color: 0xffffff,
    opacity: 0.9,
    add: false,
    low: 0.1,
    high: 4.2,
    move(s, t, o) {
      o.position.set(s.x + 0.25 * Math.sin(t * 0.8 + s.k * 12), 4.2 - wrap(4.2 - s.y + t * (0.4 + s.k * 0.25), 4.1), s.z + 0.2 * Math.cos(t * 0.6 + s.k * 5));
      o.scale.setScalar(1);
    },
  },
  rain: {
    count: 48,
    geo: () => new THREE.BoxGeometry(0.014, 0.36, 0.014),
    color: 0xb4c8dc,
    opacity: 0.55,
    add: false,
    low: 0.2,
    high: 4.6,
    move(s, t, o) {
      const y = 4.6 - wrap(4.6 - s.y + t * (5.5 + s.k * 2), 4.4);
      o.position.set(s.x - (4.6 - y) * 0.08, y, s.z);
      o.rotation.set(0, 0, 0.08);
      o.scale.setScalar(1);
    },
  },
  smoke: {
    count: 8,
    geo: () => new THREE.IcosahedronGeometry(0.26, 1),
    color: 0xb8b4b0,
    opacity: 0.3,
    add: false,
    low: 1,
    high: 4,
    move(s, t, o) {
      const y = wrap(s.y + t * (0.3 + s.k * 0.15), 3.2);
      o.position.set(s.x * 0.2 + y * 0.18 + 0.15 * Math.sin(t + s.k * 9), 1.2 + y, s.z * 0.2 + 0.15 * Math.cos(t * 0.8 + s.k * 5));
      o.scale.setScalar(0.5 + y * 0.35);
    },
  },
  mist: {
    count: 8,
    geo: () => new THREE.CylinderGeometry(1.7, 1.7, 0.02, 10),
    color: 0xe8f0ee,
    opacity: 0.13,
    add: false,
    low: 0.12,
    high: 0.7,
    move(s, t, o) {
      o.position.set(-5.5 + wrap(s.x + 5.5 + t * (0.1 + s.k * 0.1), 11), s.y, s.z + 0.3 * Math.sin(t * 0.2 + s.k * 9));
      o.scale.set(1 + 0.3 * Math.sin(t * 0.3 + s.k * 7), 1, 0.55);
    },
  },
};

/**
 * Starts the swarms a room asks for. `sources` are the fires of the room, in the room's own coordinates:
 * embers and smoke rise from them when there are any.
 */
export function makeAir(parent: THREE.Object3D, kinds: SceneAir[], seed: number, sources: Array<[number, number]>): Air {
  const swarms: Swarm[] = [];
  const dummy = new THREE.Object3D();
  for (const kind of new Set(kinds)) {
    const recipe = RECIPES[kind];
    const r = rng(seed + kind.length * 101);
    const material = new THREE.MeshBasicMaterial({
      color: recipe.color,
      transparent: recipe.opacity < 1 || recipe.add,
      opacity: recipe.opacity,
      depthWrite: false,
      blending: recipe.add ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    const mesh = new THREE.InstancedMesh(recipe.geo(), material, recipe.count);
    mesh.frustumCulled = false;
    mesh.userData.keep = true;
    const fromFire = (kind === 'embers' || kind === 'smoke') && sources.length > 0;
    const seeds = Array.from({ length: recipe.count }, (_, i) => {
      const source = fromFire ? sources[i % sources.length]! : null;
      return {
        x: source ? source[0] / (kind === 'embers' ? 0.45 : 0.2) : -4.6 + r() * 9.2,
        y: recipe.low + r() * (recipe.high - recipe.low),
        z: source ? source[1] / (kind === 'embers' ? 0.45 : 0.2) : -3.6 + r() * 7.2,
        k: r(),
      };
    });
    parent.add(mesh);
    swarms.push({ mesh, seeds, move: recipe.move });
  }
  return {
    update(t) {
      for (const swarm of swarms) {
        swarm.seeds.forEach((s, i) => {
          dummy.rotation.set(0, 0, 0);
          swarm.move(s, t, dummy);
          dummy.updateMatrix();
          swarm.mesh.setMatrixAt(i, dummy.matrix);
        });
        swarm.mesh.instanceMatrix.needsUpdate = true;
      }
    },
    dispose() {
      for (const swarm of swarms) {
        swarm.mesh.parent?.remove(swarm.mesh);
        swarm.mesh.geometry.dispose();
        (swarm.mesh.material as THREE.Material).dispose();
      }
    },
  };
}
