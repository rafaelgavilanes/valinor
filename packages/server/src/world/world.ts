import { DIRECTIONS, type Direction, type EntityView, type RoomMsg, type SceneSpec, type TextClass, type VitalsMsg } from '@aurinor/shared';
import { exitTarget, roomRef } from '../data/loader';
import type { GameData, RoomDef } from '../data/schema';
import { xpToNext } from '../engine/rules';
import { normalize } from '../text/pt';
import type { Player } from './player';

export interface Exit {
  to: string;
  door: boolean;
}

export class Room {
  readonly players = new Set<Player>();

  constructor(
    readonly id: string,
    readonly areaId: string,
    readonly areaName: string,
    public def: RoomDef,
    public exits: Partial<Record<Direction, Exit>>,
  ) {}

  get name(): string {
    return this.def.name;
  }

  exitDirs(): Direction[] {
    return DIRECTIONS.filter((d) => this.exits[d]);
  }
}

const POSITION_TEXT: Record<string, string> = {
  standing: 'em pé',
  sitting: 'sentado',
  resting: 'descansando',
  sleeping: 'dormindo',
  fighting: 'lutando',
};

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
      for (const [local, def] of Object.entries(area.rooms)) {
        const id = `${area.id}:${local}`;
        const exits: Partial<Record<Direction, Exit>> = {};
        for (const dir of DIRECTIONS) {
          const raw = def.exits[dir];
          const target = exitTarget(raw);
          if (target) exits[dir] = { to: roomRef(area.id, target), door: typeof raw === 'object' && raw.door === true };
        }
        const room = new Room(id, area.id, area.name, def, exits);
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

  toRoom(room: Room, c: TextClass, s: string, except: Player[] = []): void {
    for (const p of room.players) if (!except.includes(p)) p.line(c, s);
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
      scene: (room.def.scene ?? { kind: 'street' }) as SceneSpec,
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
      ...(subject.linkDeadAt ? { state: 'sem conexão' } : {}),
      actions: self ? [{ cmd: 'ficha', label: 'Ficha' }] : [{ cmd: `olhar ${subject.name}`, label: 'Olhar' }],
    };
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
      position: POSITION_TEXT[d.position] ?? d.position,
    };
  }

  /** Sends the structured picture of the room: what the client draws. */
  sendScene(p: Player): void {
    p.send(this.roomView(p.room));
    p.send({ t: 'entities', list: [...p.room.players].map((o) => this.entityView(o, p)) });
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
