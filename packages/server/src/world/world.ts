import { DIRECTIONS, type Direction, type EntityView, type MapMsg, type Pose, type RoomMsg, type TextClass, type VitalsMsg } from '@aurinor/shared';
import { exitTarget, roomRef } from '../data/loader';
import type { GameData, RoomDef } from '../data/schema';
import { xpToNext } from '../engine/rules';
import { matchesKeywords, parseTarget } from '../commands/parser';
import { g, normalize, type Gender } from '../text/pt';
import { layoutArea, type Cell } from './layout';
import { Mob } from './mob';
import type { Player } from './player';

export interface Exit {
  to: string;
  door: boolean;
}

export class Room {
  readonly players = new Set<Player>();
  readonly mobs = new Set<Mob>();

  constructor(
    readonly id: string,
    readonly areaId: string,
    readonly areaName: string,
    public def: RoomDef,
    public exits: Partial<Record<Direction, Exit>>,
    /** Where the room sits on the map of its area. */
    readonly cell: Cell,
  ) {}

  get name(): string {
    return this.def.name;
  }

  exitDirs(): Direction[] {
    return DIRECTIONS.filter((d) => this.exits[d]);
  }
}

const POSE: Record<string, Pose> = { sitting: 'sit', resting: 'rest', sleeping: 'sleep' };

/** How a position reads after "está": "sentado", "sentada". */
export function positionText(position: string, gender: Gender): string {
  switch (position) {
    case 'standing':
      return 'em pé';
    case 'sitting':
      return g(gender, 'sentado', 'sentada');
    case 'resting':
      return 'descansando';
    case 'sleeping':
      return 'dormindo';
    case 'fighting':
      return 'lutando';
    default:
      return position;
  }
}

/** The live state of the game: rooms and who is in them. Rules live in the commands and the engine. */
export class World {
  readonly rooms = new Map<string, Room>();
  /** Characters in the world, by character id. */
  readonly players = new Map<string, Player>();

  constructor(public data: GameData) {
    this.build(data);
  }

  /** (Re)builds rooms from data. Players keep their place when the room still exists. */
  build(data: GameData): void {
    const old = new Map(this.rooms);
    this.rooms.clear();
    this.data = data;
    for (const area of data.areas) {
      const layout = layoutArea(area);
      for (const [local, def] of Object.entries(area.rooms)) {
        const id = `${area.id}:${local}`;
        const exits: Partial<Record<Direction, Exit>> = {};
        for (const dir of DIRECTIONS) {
          const raw = def.exits[dir];
          const target = exitTarget(raw);
          if (target) exits[dir] = { to: roomRef(area.id, target), door: typeof raw === 'object' && raw.door === true };
        }
        const room = new Room(id, area.id, area.name, def, exits, layout.cells.get(local)!);
        for (const p of old.get(id)?.players ?? []) {
          room.players.add(p);
          p.room = room;
        }
        this.rooms.set(id, room);
      }
    }
    // Anyone whose room vanished goes back to the start.
    for (const p of this.players.values()) {
      if (this.rooms.get(p.room.id) !== p.room) this.place(p, this.startRoom());
    }
    for (const area of data.areas) this.resetArea(area.id);
  }

  /** Brings an area back to what its resets describe: every missing creature returns. */
  resetArea(areaId: string): Mob[] {
    const area = this.data.areas.find((a) => a.id === areaId);
    if (!area) return [];
    const born: Mob[] = [];
    area.resets.forEach((reset, index) => {
      const room = this.rooms.get(`${areaId}:${reset.room}`);
      const def = area.mobs[reset.mob];
      if (!room || !def) return;
      const key = `${areaId}:${reset.mob}`;
      let alive = 0;
      for (const r of this.rooms.values()) {
        if (r.areaId !== areaId) continue;
        for (const m of r.mobs) if (m.key === key && m.resetIndex === index) alive++;
      }
      for (; alive < reset.max; alive++) {
        const mob = new Mob(key, def, room, index);
        room.mobs.add(mob);
        born.push(mob);
      }
    });
    return born;
  }

  startRoom(): Room {
    return this.rooms.get(this.data.tables.creation.startRoom)!;
  }

  place(player: Player, room: Room): void {
    player.room?.players.delete(player);
    room.players.add(player);
    player.room = room;
    player.data.roomId = room.id;
    if (!player.data.visited.includes(room.id)) player.data.visited.push(room.id);
    player.dirty = true;
  }

  add(player: Player): void {
    this.players.set(player.id, player);
    this.place(player, this.rooms.get(player.data.roomId) ?? this.startRoom());
  }

  remove(player: Player): void {
    player.room.players.delete(player);
    this.players.delete(player.id);
    player.gone = true;
  }

  /** Finds a player in the world by name: exact match first, then by the start of the name. */
  findPlayer(query: string, among: Iterable<Player> = this.players.values()): Player | null {
    const q = normalize(query);
    if (!q) return null;
    let partial: Player | null = null;
    for (const p of among) {
      const n = normalize(p.name);
      if (n === q) return p;
      if (!partial && n.startsWith(q)) partial = p;
    }
    return partial;
  }

  /** Finds a creature in a room by keyword: "lobo", "2.lobo", "mestra ilvara". */
  findMob(room: Room, words: string[]): Mob | null {
    if (!words.length) return null;
    const target = parseTarget(words[0]!);
    const query = [target.keyword, ...words.slice(1).map(normalize)].filter(Boolean);
    let n = 0;
    for (const mob of room.mobs) {
      if (matchesKeywords(mob.def.keywords, query) && ++n === target.index) return mob;
    }
    return null;
  }

  /** What happens in a room. Whoever is asleep does not notice. */
  toRoom(room: Room, c: TextClass, s: string, except: Player[] = []): void {
    for (const p of room.players) if (!except.includes(p) && p.data.position !== 'sleeping') p.line(c, s);
  }

  toArea(areaId: string, c: TextClass, s: string, except: Player[] = []): void {
    for (const p of this.players.values()) if (p.room.areaId === areaId && !except.includes(p)) p.line(c, s);
  }

  toAll(c: TextClass, s: string, except: Player[] = []): void {
    for (const p of this.players.values()) if (!except.includes(p)) p.line(c, s);
  }

  flushAll(): void {
    for (const p of this.players.values()) p.flush();
  }

  // ------------------------------------------------------------ views sent to clients

  roomView(room: Room): RoomMsg {
    return {
      t: 'room',
      id: room.id,
      name: room.name,
      area: room.areaName,
      exits: room.exitDirs().map((dir) => ({ dir })),
      scene: room.def.scene ?? { kind: 'street' },
      dark: room.def.dark,
    };
  }

  entityView(subject: Player, viewer: Player): EntityView {
    const self = subject === viewer;
    return {
      id: `p:${subject.id}`,
      kind: 'player',
      name: subject.name,
      mini: { body: 'humanoid', race: subject.rec.race, cls: subject.rec.cls },
      ...(self ? { self: true } : {}),
      ...(POSE[subject.data.position] ? { pose: POSE[subject.data.position] } : {}),
      ...(subject.linkDeadAt
        ? { state: 'sem conexão' }
        : POSE[subject.data.position]
          ? { state: positionText(subject.data.position, subject.gender) }
          : {}),
      actions: self ? [{ cmd: 'ficha', label: 'Ficha' }] : [{ cmd: `olhar ${subject.name}`, label: 'Olhar' }],
    };
  }

  mobView(mob: Mob): EntityView {
    const look = { cmd: `olhar ${mob.handle}`, label: 'Olhar' };
    return {
      id: `m:${mob.id}`,
      kind: mob.isNpc ? 'npc' : 'mob',
      name: mob.label,
      mini: mob.def.mini,
      actions: mob.def.talk.length ? [{ cmd: `falar ${mob.handle}`, label: 'Falar' }, look] : [look],
    };
  }

  /** The visited rooms of the area the player is in, for the minimap. */
  mapView(p: Player): MapMsg {
    const areaId = p.room.areaId;
    const rooms: MapMsg['rooms'] = [];
    for (const id of p.data.visited) {
      const room = this.rooms.get(id);
      if (room?.areaId === areaId) rooms.push({ id, ...room.cell, exits: room.exitDirs() });
    }
    return { t: 'map', area: p.room.areaName, here: p.room.id, rooms };
  }

  vitalsView(p: Player): VitalsMsg {
    const d = p.data;
    return {
      t: 'vitals',
      name: p.name,
      level: p.rec.level,
      hp: d.hp,
      maxHp: d.maxHp,
      mana: d.mana,
      maxMana: d.maxMana,
      move: d.move,
      maxMove: d.maxMove,
      xp: d.xp,
      xpNext: xpToNext(this.data.tables, p.rec.level),
      gold: d.gold,
      position: positionText(d.position, p.gender),
    };
  }

  /** Sends the structured picture of the room: what the client draws. */
  sendScene(p: Player): void {
    p.send(this.roomView(p.room));
    p.send({
      t: 'entities',
      list: [...[...p.room.mobs].map((m) => this.mobView(m)), ...[...p.room.players].map((o) => this.entityView(o, p))],
    });
    p.send(this.mapView(p));
  }

  /** Redraws a player for everyone in the room, the player included: a new pose, a new weapon. */
  refreshEntity(subject: Player): void {
    for (const viewer of subject.room.players) {
      viewer.send({ t: 'entity', op: 'update', id: `p:${subject.id}`, entity: this.entityView(subject, viewer) });
    }
  }

  /** Tells everyone in the room that a creature appeared or left. */
  announceMob(mob: Mob, op: 'enter' | 'leave', dir?: Direction): void {
    for (const viewer of mob.room.players) {
      viewer.send({ t: 'entity', op, id: `m:${mob.id}`, ...(op === 'enter' ? { entity: this.mobView(mob) } : {}), ...(dir ? { dir } : {}) });
    }
  }

  /** Tells everyone else in the room that an entity appeared, left or changed. */
  announceEntity(subject: Player, op: 'enter' | 'leave' | 'update', dir?: Direction, room: Room = subject.room): void {
    for (const viewer of room.players) {
      if (viewer === subject) continue;
      viewer.send({
        t: 'entity',
        op,
        id: `p:${subject.id}`,
        ...(op !== 'leave' ? { entity: this.entityView(subject, viewer) } : {}),
        ...(dir ? { dir } : {}),
      });
    }
  }
}
