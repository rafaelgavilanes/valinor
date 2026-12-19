import { DIRECTIONS, EXIT_SPOTS, FLOOR, PASSABLE_PIECES, PLAYER_SPOT, type Direction, type EntityView, type ExitView, type FxMsg, type RoomMsg } from '@aurinor/shared';
import * as THREE from 'three';
import { ball, box, cone, emptyParts, group, hashString, rng, type SceneParts } from './build';
import { KIND_BUILDERS, type Env } from './kinds';
import { buildMini, type Mini } from './minis';
import { buildPiece } from './pieces';

export interface StageEvents {
  /** A tap that maps to exactly one command: an exit, a sign. */
  command(cmd: string): void;
  /** A tap on a creature or person; the page decides how to offer its actions. */
  entity(entity: EntityView, at: { x: number; y: number }): void;
}

const DIR_LABEL: Record<Direction, string> = { north: 'norte', south: 'sul', east: 'leste', west: 'oeste', up: 'cima', down: 'baixo' };

/** Which way the arrow of each exit points. Where it sits comes from the shared EXIT_SPOTS. */
const ARROW_ROT: Record<Direction, number> = { north: Math.PI, south: 0, east: Math.PI / 2, west: -Math.PI / 2, up: 0, down: 0 };
const ARROWS = Object.fromEntries(DIRECTIONS.map((d) => [d, { x: EXIT_SPOTS[d][0], z: EXIT_SPOTS[d][1], rot: ARROW_ROT[d] }])) as Record<
  Direction,
  { x: number; z: number; rot: number }
>;

/** Point just outside the floor through which someone enters or leaves by each side. */
const EDGE: Record<Direction, [number, number]> = {
  north: [0, -4.6],
  south: [0, 4.8],
  east: [5.8, 0],
  west: [-5.6, 0],
  up: [3.9, -3],
  down: [3.7, 2.9],
};

/** Standing places, in order of preference. Creatures take the back of the room, players the front. */
// Chosen so that neighbours differ on screen either sideways (x − z) or in depth (x + z): labels need the room.
const SLOTS_BACK: Array<[number, number]> = [[2.1, -2.0], [-2.0, -1.4], [0.3, -2.8], [-3.6, 0.4], [3.7, 0.4], [-3.4, -2.6], [2.9, -3.0], [-0.6, -1.0], [3.9, -1.9], [-1.9, -3.2]];
const SLOTS_FRONT: Array<[number, number]> = [[1.9, 1.5], [-2.3, 1.7], [-0.6, 3.1], [3.3, 2.7], [-3.9, 3.0], [1.3, 3.3], [3.9, 1.2], [-3.9, 1.2], [0.9, -0.4], [-1.6, 0.2]];
/** Where things on the floor lie: around the player's feet, clear of the standing places. */
const SLOTS_FLOOR: Array<[number, number]> = [[-1.2, 2.2], [1.3, 2.4], [-2.9, 0.6], [2.8, 0.2], [0.2, 2.9], [-1.0, -0.3], [1.2, -1.2], [-3.0, 2.3], [3.0, 2.0], [0.4, -1.8]];
const SELF_SPOT: [number, number] = [PLAYER_SPOT[0], PLAYER_SPOT[1]];

/** What makes a miniature look the way it does. When none of it changed, only the name tag is rewritten. */
const lookOf = (v: EntityView): string => JSON.stringify([v.kind, v.mini, v.pose ?? '', v.icon ?? '', v.self ?? false]);
const isThing = (v: EntityView): boolean => v.kind === 'item' || v.kind === 'corpse';

interface Actor {
  view: EntityView;
  mini: Mini;
  label: HTMLDivElement;
  slot: [number, number];
  /** Remaining hop, from 1 to 0. */
  hop: number;
  /** Walk in progress: from → to over `walk` (1 → 0). */
  walk: number;
  from: [number, number];
  to: [number, number];
  leaving: boolean;
  /** Remaining lunge toward `aim`, from 1 to 0. */
  lunge: number;
  aim: [number, number];
  /** Remaining fall, from 1 to 0. At 0 the miniature is gone. */
  dying: number;
}

interface Spark {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
}

interface ExitMark {
  dir: Direction;
  obj: THREE.Object3D;
  label: HTMLDivElement;
  height: number;
}

/** What the tag of an exit reads and what a tap on it sends: a shut door asks to be opened first. */
function exitText(exit: ExitView): { text: string; cmd: string; shut: boolean } {
  const name = DIR_LABEL[exit.dir];
  if (exit.door === 'locked') return { text: `${name} · trancada`, cmd: `abrir ${name}`, shut: true };
  if (exit.door === 'closed') return { text: `${name} · fechada`, cmd: `abrir ${name}`, shut: true };
  return { text: name, cmd: name, shut: false };
}

/**
 * The diorama of the current room. It draws only what the server describes:
 * the scenery from the room message, and one miniature per entity.
 */
export class Stage {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera(-8, 8, 6, -6, 0.1, 100);
  private ambient = new THREE.HemisphereLight(0xffffff, 0x3a3550, 1);
  private sun = new THREE.DirectionalLight(0xfff0dc, 1);
  private pivot = new THREE.Group();
  private roomGroup: THREE.Group | null = null;
  private parts: SceneParts = emptyParts();
  private actors = new Map<string, Actor>();
  private exits: ExitMark[] = [];
  private sparks: Spark[] = [];
  private blocked: Array<[number, number, number]> = [];
  private roomId = '';
  private still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  private frame = 0;
  private lastFrame = 0;
  private disposed = false;
  private drag: { x: number; y: number; moved: boolean; rot: number } | null = null;

  constructor(
    private host: HTMLElement,
    private canvas: HTMLCanvasElement,
    private labels: HTMLElement,
    private events: StageEvents,
  ) {
    // Throws when WebGL is not available; the page then keeps its plain panel.
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.camera.position.set(14, 12.5, 14);
    this.camera.lookAt(0, 0.9, 0);
    this.sun.position.set(7, 14, 9);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    Object.assign(this.sun.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10, near: 1, far: 40 });
    this.sun.shadow.bias = -0.0015;
    this.scene.add(this.ambient, this.sun, this.pivot);

    new ResizeObserver(() => this.resize()).observe(host);
    this.resize();
    host.addEventListener('pointerdown', this.onDown);
    host.addEventListener('pointermove', this.onMove);
    addEventListener('pointerup', this.onUp);
    addEventListener('pointercancel', this.onCancel);
    this.frame = requestAnimationFrame(this.loop);
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frame);
    this.host.removeEventListener('pointerdown', this.onDown);
    this.host.removeEventListener('pointermove', this.onMove);
    removeEventListener('pointerup', this.onUp);
    removeEventListener('pointercancel', this.onCancel);
    this.clearRoom();
    this.renderer.dispose();
  }

  // ------------------------------------------------------------ room

  setRoom(room: RoomMsg): void {
    const same = room.id === this.roomId;
    this.clearRoom();
    this.roomId = room.id;
    const g = new THREE.Group();
    this.roomGroup = g;
    this.pivot.add(g);
    // Coming back to the same room (a plain "olhar") keeps the angle the player chose.
    if (!same) this.pivot.rotation.y = 0;

    const exits = room.exits.map((e) => e.dir);
    const props = room.scene.props ?? [];
    this.blocked = props.filter((p) => !PASSABLE_PIECES.includes(p.piece)).map((p) => [p.at[0], p.at[1], 0.75 * (p.scale ?? 1)]);
    const pathSides = room.scene.paths ?? exits;
    const random = rng((room.scene.seed ?? 0) * 7919 + hashString(room.id));
    const free = (x: number, z: number, radius = 0.6): boolean => {
      if (Math.abs(x) > FLOOR.halfWidth - 0.3 || Math.abs(z) > FLOOR.halfDepth - 0.3) return false;
      // The middle of the room belongs to the miniatures.
      if (Math.hypot(x, (z - 0.4) * 1.15) < 2.9 + radius) return false;
      if (pathSides.includes('north') && Math.abs(x) < 1 + radius && z < 0) return false;
      if (pathSides.includes('south') && Math.abs(x) < 1 + radius && z > 0) return false;
      if (pathSides.includes('east') && Math.abs(z) < 1 + radius && x > 0) return false;
      if (pathSides.includes('west') && Math.abs(z) < 1 + radius && x < 0) return false;
      for (const dir of exits) if (Math.hypot(x - ARROWS[dir].x, z - ARROWS[dir].z) < 1.3 + radius) return false;
      return this.blocked.every(([bx, bz, br]) => Math.hypot(x - bx, z - bz) > br + radius);
    };

    const builder = KIND_BUILDERS[room.scene.kind] ?? KIND_BUILDERS.street;
    const env = builder(g, { parts: this.parts, spec: room.scene, exits, random, free });
    for (const prop of props) buildPiece(g, this.parts, prop);
    for (const exit of room.exits) this.addExit(g, exit, env);
    this.applyLight(env, room.dark);
  }

  /** A door of the room the player is in opened or shut: only the exit tags change. */
  setExits(room: RoomMsg): boolean {
    if (room.id !== this.roomId || room.exits.length !== this.exits.length) return false;
    for (const exit of room.exits) {
      const mark = this.exits.find((e) => e.dir === exit.dir);
      if (!mark) return false;
      const { text, cmd, shut } = exitText(exit);
      mark.obj.userData.cmd = cmd;
      mark.label.textContent = text;
      mark.label.classList.toggle('shut', shut);
    }
    return true;
  }

  private applyLight(env: Env, dark: boolean): void {
    // Tuned by eye against the prototype, for the renderer's physical light units.
    this.ambient.intensity = env.ambient * (dark ? 1.1 : 2.3);
    this.sun.intensity = env.sun * (dark ? 0.5 : 2.4);
    this.host.style.background = dark
      ? 'radial-gradient(ellipse at 50% 42%, #14131c, #050508 78%)'
      : `radial-gradient(ellipse at 50% 42%, ${env.bg[0]}, ${env.bg[1]} 78%)`;
  }

  private addExit(g: THREE.Group, exit: ExitView, env: Env): void {
    const dir = exit.dir;
    const { text, cmd, shut } = exitText(exit);
    const spot = ARROWS[dir];
    const a = group(g, spot.x, 0, spot.z);
    a.userData.cmd = cmd;
    this.parts.taps.push(a);
    let height = 0.5;
    if (dir === 'up') {
      for (let i = 0; i < 4; i++) box(a, 1.4, 0.25, 0.4, 0x6a6575, 0, i * 0.25, 0.6 - i * 0.4);
      const tip = cone(a, 0.26, 0.55, 0xe8c170, 0, 1.6, 0, 4, true);
      this.parts.floaters.push(tip);
      height = 2.3;
    } else if (dir === 'down') {
      box(a, 1.5, 0.03, 1.5, 0x08080c, 0, 0, 0, true);
      box(a, 1.5, 0.12, 0.3, 0x3a3742, 0, 0, 0.6);
      box(a, 1.5, 0.06, 0.3, 0x2a2832, 0, 0, 0.3);
      const tip = cone(a, 0.26, 0.55, 0xe8c170, 0, 0.9, 0, 4, true);
      tip.rotation.x = Math.PI;
      this.parts.floaters.push(tip);
      height = 1.6;
    } else {
      a.position.y = 0.06;
      a.rotation.y = spot.rot;
      const geo = new THREE.ConeGeometry(0.34, 0.75, 4);
      geo.rotateX(Math.PI / 2);
      const tip = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xe8c170 }));
      tip.position.y = 0.12;
      a.add(tip);
      this.parts.floaters.push(tip);
      // A generous invisible pad, so that a thumb finds the arrow.
      const pad = box(a, 1.6, 0.5, 1.6, 0, 0, -0.1, 0, true);
      pad.visible = false;
      pad.userData.pad = true;
      if (env.indoor && env.door !== 'none' && (dir === 'north' || dir === 'west')) this.addDoor(g, dir, env.door);
    }
    const label = this.makeLabel(text, shut ? 'exit shut' : 'exit');
    this.exits.push({ dir, obj: a, label, height });
  }

  private addDoor(g: THREE.Group, dir: 'north' | 'west', kind: 'wood' | 'hole'): void {
    if (dir === 'north') {
      box(g, 1.4, 2.1, 0.08, 0x1a1412, 0, 0, -3.97);
      if (kind === 'wood') box(g, 1.15, 1.9, 0.08, 0x7a4a2a, 0, 0, -3.93);
    } else {
      box(g, 0.08, 2.1, 1.4, 0x1a1412, -4.97, 0, 0);
      if (kind === 'wood') box(g, 0.08, 1.9, 1.15, 0x7a4a2a, -4.93, 0, 0);
    }
  }

  private clearRoom(): void {
    if (this.roomGroup) {
      this.pivot.remove(this.roomGroup);
      this.roomGroup.traverse((o) => {
        if (o instanceof THREE.Mesh) o.geometry.dispose();
      });
      this.roomGroup = null;
    }
    for (const a of this.actors.values()) a.label.remove();
    for (const e of this.exits) e.label.remove();
    this.sparks = [];
    this.actors.clear();
    this.exits = [];
    this.parts = emptyParts();
  }

  // ------------------------------------------------------------ entities

  /** The whole list of who and what is in the room. Whoever is already drawn stays where it is. */
  setEntities(list: EntityView[]): void {
    const ids = new Set(list.map((v) => v.id));
    for (const [id, actor] of [...this.actors]) if (!ids.has(id) && !actor.dying) this.removeActor(id);
    for (const view of list) {
      if (this.actors.has(view.id)) this.update(view);
      else this.addActor(view);
    }
  }

  enter(view: EntityView, from?: Direction): void {
    if (this.actors.has(view.id)) return this.update(view);
    const actor = this.addActor(view);
    if (!actor || this.still) return;
    if (from) {
      actor.from = EDGE[from];
      actor.to = actor.slot;
      actor.walk = 1;
    } else {
      actor.hop = 1;
    }
  }

  leave(id: string, toward?: Direction): void {
    const actor = this.actors.get(id);
    // Whoever is falling dead leaves when the fall ends.
    if (!actor || actor.dying) return;
    if (!toward || this.still) return this.removeActor(id);
    actor.from = [actor.mini.root.position.x, actor.mini.root.position.z];
    actor.to = EDGE[toward];
    actor.walk = 1;
    actor.leaving = true;
  }

  update(view: EntityView): void {
    const old = this.actors.get(view.id);
    if (!old) return void this.addActor(view);
    if (old.dying) return;
    if (lookOf(old.view) === lookOf(view)) {
      // Same figure: only the tag over it changes (health, state, how many in the pile).
      old.view = view;
      this.writeLabel(old.label, view);
      return;
    }
    // Rebuild in place: the look changed (pose, weapon), the spot does not.
    const slot = old.slot;
    this.removeActor(view.id);
    this.addActor(view, slot);
  }

  /** Plays what the server says happened: a blow, a miss, a death, a cure, a new level. */
  fx(msg: FxMsg): void {
    const subject = this.actors.get(msg.id);
    if (!subject || this.still) {
      if (subject && msg.fx === 'die') this.removeActor(msg.id);
      return;
    }
    const at = subject.mini.root.position;
    const by = msg.by ? this.actors.get(msg.by) : undefined;
    if (by && (msg.fx === 'hit' || msg.fx === 'miss')) {
      by.lunge = 1;
      by.aim = [at.x, at.z];
    }
    switch (msg.fx) {
      case 'hit':
        subject.hop = Math.max(subject.hop, 0.6);
        this.burst(at.x, subject.mini.height * 0.6, at.z, 0xff5a4a, 7);
        break;
      case 'die':
        subject.dying = 1;
        subject.label.remove();
        this.burst(at.x, subject.mini.height * 0.5, at.z, 0xd8d0c0, 9);
        break;
      case 'heal':
        this.burst(at.x, subject.mini.height * 0.7, at.z, 0x8ad4a0, 8);
        break;
      case 'level':
        subject.hop = 1;
        this.burst(at.x, subject.mini.height, at.z, 0xffe9a8, 14);
        break;
      case 'cast':
        subject.hop = Math.max(subject.hop, 0.4);
        this.burst(at.x, subject.mini.height * 1.05, at.z, 0x8fb4ff, 10);
        break;
      default:
    }
  }

  /** A puff of glowing crumbs flying out of a point. */
  private burst(x: number, y: number, z: number, color: number, count: number): void {
    if (!this.roomGroup) return;
    for (let i = 0; i < count; i++) {
      const mesh = ball(this.roomGroup, 0.07, color, x, y, z, true);
      const angle = (i / count) * Math.PI * 2;
      this.sparks.push({ mesh, vx: Math.cos(angle) * 1.6, vy: 1.4 + (i % 3) * 0.5, vz: Math.sin(angle) * 1.6, life: 1 });
    }
  }

  /** A short hop: the entity did or suffered something. */
  bump(id: string): void {
    const actor = this.actors.get(id);
    if (actor && !this.still) actor.hop = 1;
  }

  private addActor(view: EntityView, keep?: [number, number]): Actor | null {
    if (!this.roomGroup) return null;
    const mini = buildMini(view);
    const slot = keep ?? this.pickSlot(view);
    mini.root.position.set(slot[0], 0, slot[1]);
    if (isThing(view)) mini.root.rotation.y = (hashString(view.id) % 60) / 10;
    else this.face(mini, slot);
    this.pose(mini, view);
    mini.root.userData.entity = view.id;
    this.roomGroup.add(mini.root);
    this.parts.taps.push(mini.root);
    const label = this.makeLabel('', view.self ? 'self' : view.kind);
    this.writeLabel(label, view);
    const actor: Actor = { view, mini, label, slot, hop: 0, walk: 0, from: slot, to: slot, leaving: false, lunge: 0, aim: slot, dying: 0 };
    this.actors.set(view.id, actor);
    return actor;
  }

  private removeActor(id: string): void {
    const actor = this.actors.get(id);
    if (!actor) return;
    this.roomGroup?.remove(actor.mini.root);
    actor.mini.root.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry.dispose();
    });
    this.parts.taps = this.parts.taps.filter((t) => t !== actor.mini.root);
    actor.label.remove();
    this.actors.delete(id);
  }

  /** Name, state and, for whoever is hurt or fighting, a thin bar of health. */
  private writeLabel(label: HTMLDivElement, view: EntityView): void {
    label.textContent = view.state ? `${view.name} · ${view.state}` : view.name;
    label.classList.toggle('fighting', view.fighting === true);
    label.classList.toggle('grouped', view.grouped === true);
    if (view.quest) {
      // Somebody with a quest to give wears a "!"; somebody a quest step ends with, a "?".
      const mark = document.createElement('b');
      mark.className = `quest ${view.quest}`;
      mark.textContent = view.quest === 'offer' ? '!' : '?';
      label.prepend(mark);
    }
    if (view.hp === undefined) return;
    const bar = document.createElement('i');
    bar.className = 'hp';
    const fill = document.createElement('b');
    fill.style.width = `${view.hp}%`;
    bar.appendChild(fill);
    label.appendChild(bar);
  }

  private pickSlot(view: EntityView): [number, number] {
    if (view.self) return SELF_SPOT;
    const taken = [...this.actors.values()].map((a) => a.slot);
    const ok = (s: [number, number]): boolean =>
      taken.every((t) => Math.hypot(t[0] - s[0], t[1] - s[1]) > 0.9) && this.blocked.every(([bx, bz, br]) => Math.hypot(bx - s[0], bz - s[1]) > br + 0.35);
    const order = isThing(view) ? [...SLOTS_FLOOR, ...SLOTS_FRONT] : view.kind === 'player' ? [...SLOTS_FRONT, ...SLOTS_BACK] : [...SLOTS_BACK, ...SLOTS_FRONT];
    const found = order.find(ok);
    if (found) return found;
    // A crowded room: anywhere near the middle that is not on top of somebody.
    const r = rng(hashString(view.id));
    for (let i = 0; i < 30; i++) {
      const s: [number, number] = [-3.5 + r() * 7, -2.5 + r() * 5.5];
      if (taken.every((t) => Math.hypot(t[0] - s[0], t[1] - s[1]) > 0.7)) return s;
    }
    return [-3.5 + r() * 7, -2.5 + r() * 5.5];
  }

  /** Everyone looks at the middle of the room, where the player stands. */
  private face(mini: Mini, at: [number, number]): void {
    const dx = SELF_SPOT[0] - at[0];
    const dz = SELF_SPOT[1] - at[1];
    if (Math.hypot(dx, dz) < 0.1) {
      mini.root.rotation.y = mini.sideways ? -Math.PI / 4 : Math.PI / 4;
      return;
    }
    const angle = Math.atan2(dx, dz);
    mini.root.rotation.y = mini.sideways ? angle - Math.PI / 2 : angle;
  }

  private pose(mini: Mini, view: EntityView): void {
    const f = mini.figure;
    switch (view.pose) {
      case 'sit':
        f.scale.y *= 0.8;
        break;
      case 'rest':
        f.rotation.x = -0.45;
        f.scale.y *= 0.85;
        break;
      case 'sleep':
        f.rotation.z = Math.PI / 2;
        f.position.set(-0.45, 0.32, 0);
        mini.height = 0.75;
        break;
      default:
    }
  }

  private makeLabel(text: string, cls: string): HTMLDivElement {
    const el = document.createElement('div');
    el.className = `label ${cls}`;
    el.textContent = text;
    this.labels.appendChild(el);
    return el;
  }

  // ------------------------------------------------------------ camera and taps

  private resize(): void {
    const w = this.host.clientWidth;
    const h = this.host.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    const aspect = w / h;
    let halfH = 5.4;
    let halfW = halfH * aspect;
    if (halfW < 7) {
      halfW = 7;
      halfH = halfW / aspect;
    }
    this.camera.left = -halfW;
    this.camera.right = halfW;
    this.camera.top = halfH + 0.5;
    this.camera.bottom = -halfH + 0.5;
    this.camera.updateProjectionMatrix();
  }

  private onDown = (e: PointerEvent): void => {
    if ((e.target as HTMLElement).closest('button')) return;
    this.drag = { x: e.clientX, y: e.clientY, moved: false, rot: this.pivot.rotation.y };
  };

  private onMove = (e: PointerEvent): void => {
    if (!this.drag) return;
    const dx = e.clientX - this.drag.x;
    if (Math.abs(dx) > 6) this.drag.moved = true;
    // Drag to turn the diorama, up to 40 degrees each way.
    if (this.drag.moved) this.pivot.rotation.y = Math.max(-0.7, Math.min(0.7, this.drag.rot + dx * 0.006));
  };

  private onCancel = (): void => {
    this.drag = null;
  };

  private onUp = (e: PointerEvent): void => {
    const drag = this.drag;
    this.drag = null;
    if (!drag || drag.moved) return;
    const rect = this.canvas.getBoundingClientRect();
    const point = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(point, this.camera);
    // What is drawn wins; then a name tag under the finger; then the wide invisible pad around an arrow.
    let pad: string | null = null;
    for (const hit of ray.intersectObjects(this.parts.taps, true)) {
      let o: THREE.Object3D | null = hit.object;
      while (o && !o.userData.cmd && !o.userData.entity) o = o.parent;
      if (!o) continue;
      if (o.userData.cmd) {
        if (!hit.object.userData.pad) return this.events.command(o.userData.cmd as string);
        pad ??= o.userData.cmd as string;
        continue;
      }
      const actor = this.actors.get(o.userData.entity as string);
      if (actor && !actor.leaving) return this.events.entity(actor.view, { x: e.clientX, y: e.clientY });
    }
    const under = (label: HTMLElement): boolean => {
      const r = label.getBoundingClientRect();
      return e.clientX >= r.left - 4 && e.clientX <= r.right + 4 && e.clientY >= r.top - 4 && e.clientY <= r.bottom + 4;
    };
    for (const a of this.actors.values()) {
      if (!a.leaving && under(a.label)) return this.events.entity(a.view, { x: e.clientX, y: e.clientY });
    }
    for (const x of this.exits) {
      if (under(x.label)) return this.events.command(x.obj.userData.cmd as string);
    }
    // A thumb is wide: a near miss on a figure still means that figure, not the arrow behind it.
    const host = this.host.getBoundingClientRect();
    for (const a of this.actors.values()) {
      const head = this.placed.find((p) => p.label === a.label);
      if (!head || a.leaving) continue;
      const dx = e.clientX - host.left - head.x;
      const dy = e.clientY - host.top - head.y;
      // A tag pushed up by its neighbours leaves a gap over the head: the gap belongs to the figure too.
      const gap = Math.max(12, host.top + head.y - a.label.getBoundingClientRect().bottom + 4);
      if (Math.abs(dx) < 24 && dy > -gap && dy < 44) return this.events.entity(a.view, { x: e.clientX, y: e.clientY });
    }
    if (pad) this.events.command(pad);
  };

  // ------------------------------------------------------------ frame

  private placed: Array<{ label: HTMLDivElement; x: number; y: number }> = [];

  /** Writes the labels to the page, nudging up the ones that would cover another. */
  private spreadLabels(w: number, h: number): void {
    const boxes = this.placed.map((p) => ({ ...p, w: p.label.offsetWidth, h: p.label.offsetHeight })).sort((a, b) => b.y - a.y);
    for (let i = 0; i < boxes.length; i++) {
      const a = boxes[i]!;
      // Lower labels are settled first; this one moves up until it clears them.
      for (let pass = 0; pass < 4; pass++) {
        const hit = boxes.slice(0, i).find((b) => Math.abs(a.x - b.x) < (a.w + b.w) / 2 + 2 && a.y > b.y - b.h - 1 && a.y - a.h < b.y + 1);
        if (!hit) break;
        a.y = hit.y - hit.h - 2;
      }
      const x = Math.max(a.w / 2 + 2, Math.min(w - a.w / 2 - 2, a.x));
      const y = Math.max(a.h + 2, Math.min(h - 2, a.y));
      a.label.style.transform = `translate(-50%, -100%) translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    }
  }

  private loop = (ms: number): void => {
    if (this.disposed) return;
    this.frame = requestAnimationFrame(this.loop);
    // Thirty frames a second is plenty for a diorama and kinder to a phone battery.
    if (ms - this.lastFrame < 30 || this.host.offsetParent === null) return;
    const dt = Math.min(0.1, (ms - this.lastFrame) / 1000);
    this.lastFrame = ms;
    const t = this.still ? 0 : ms / 1000;
    const w = this.host.clientWidth;
    const h = this.host.clientHeight;

    this.parts.fires.forEach((f, i) => {
      f.scale.y = 1 + 0.18 * Math.sin(t * 9 + i * 2) + 0.1 * Math.sin(t * 17 + i);
      f.rotation.y = t * 1.5;
    });
    this.parts.lights.forEach((l, i) => {
      l.intensity = (l.userData.base as number) * (1 + 0.12 * Math.sin(t * 11 + i * 3));
    });
    this.parts.floaters.forEach((o, i) => {
      o.userData.y0 ??= o.position.y;
      o.position.y = (o.userData.y0 as number) + 0.08 * Math.sin(t * 3 + i);
    });

    const v = new THREE.Vector3();
    this.placed.length = 0;
    const place = (obj: THREE.Object3D, label: HTMLDivElement, height: number): void => {
      obj.getWorldPosition(v);
      v.y += height + 0.15;
      v.project(this.camera);
      this.placed.push({ label, x: (v.x * 0.5 + 0.5) * w, y: (-v.y * 0.5 + 0.5) * h });
    };

    for (const [id, a] of this.actors) {
      const root = a.mini.root;
      if (a.walk > 0) {
        a.walk = Math.max(0, a.walk - dt / 0.45);
        const k = 1 - a.walk;
        const ease = k * k * (3 - 2 * k);
        root.position.x = a.from[0] + (a.to[0] - a.from[0]) * ease;
        root.position.z = a.from[1] + (a.to[1] - a.from[1]) * ease;
        root.position.y = 0.12 * Math.abs(Math.sin(k * Math.PI * 3));
        if (a.walk === 0 && a.leaving) {
          this.removeActor(id);
          continue;
        }
      } else if (a.dying > 0) {
        // Topples over, sinks and is gone.
        a.dying = Math.max(0, a.dying - dt / 0.7);
        const k = 1 - a.dying;
        a.mini.figure.rotation.z = Math.min(1, k * 2) * (Math.PI / 2);
        root.scale.setScalar(Math.max(0.01, 1 - Math.max(0, k - 0.5) * 2));
        if (a.dying === 0) this.removeActor(id);
        continue;
      } else if (a.lunge > 0) {
        // A short step toward the opponent and back.
        a.lunge = Math.max(0, a.lunge - dt / 0.32);
        const reach = Math.sin(a.lunge * Math.PI) * 0.35;
        const dx = a.aim[0] - a.slot[0];
        const dz = a.aim[1] - a.slot[1];
        const len = Math.max(0.01, Math.hypot(dx, dz));
        root.position.x = a.slot[0] + (dx / len) * Math.min(len * 0.5, 1.6) * reach * 2;
        root.position.z = a.slot[1] + (dz / len) * Math.min(len * 0.5, 1.6) * reach * 2;
      } else if (a.hop > 0) {
        a.hop = Math.max(0, a.hop - dt / 0.5);
        root.position.y = 0.35 * Math.sin(a.hop * Math.PI);
      } else if (isThing(a.view)) {
        root.position.y = 0;
      } else if (a.view.pose !== 'sleep') {
        root.position.y = 0.03 * Math.sin(t * 2.2 + root.position.x);
      }
      a.mini.figure.traverse((o) => {
        if (o.userData.float) o.position.y = 0.75 + 0.12 * Math.sin(t * 2.6 + root.position.x);
      });
      place(root, a.label, a.mini.height);
    }
    for (const e of this.exits) place(e.obj, e.label, e.height);
    this.sparks = this.sparks.filter((sp) => {
      sp.life -= dt / 0.55;
      if (sp.life <= 0) {
        sp.mesh.parent?.remove(sp.mesh);
        sp.mesh.geometry.dispose();
        return false;
      }
      sp.vy -= 6 * dt;
      sp.mesh.position.x += sp.vx * dt;
      sp.mesh.position.y = Math.max(0.05, sp.mesh.position.y + sp.vy * dt);
      sp.mesh.position.z += sp.vz * dt;
      sp.mesh.scale.setScalar(Math.max(0.1, sp.life));
      return true;
    });
    this.spreadLabels(w, h);
    this.renderer.render(this.scene, this.camera);
  };
}
