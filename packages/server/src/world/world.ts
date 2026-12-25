import { DIRECTIONS, type Direction, type EntityView, type FxMsg, type MapMark, type MapMsg, type Pose, type QuestsMsg, type RoomMsg, type SkillsMsg, type TapAction, type TextClass, type VitalsMsg } from '@aurinor/shared';
import { exitTarget, roomRef } from '../data/loader';
import type { GameData, ObjectDef, RoomDef, ShopDef } from '../data/schema';
import { isWarning, needIndex, needName, NEEDS } from '../engine/needs';
import { mindNote } from '../engine/mind';
import { refKey, subjectOf, subjectsTaught, xpToNext } from '../engine/rules';
import { matchesKeywords, parseTarget } from '../commands/parser';
import { OPPOSITE, capitalize, g, normalize, type Gender } from '../text/pt';
import { groupView } from '../engine/group';
import { hasFlag } from './affects';
import { entityId, hpPercent, type Being } from './being';
import { CORPSE_KEY, corpseDef, Item, type SavedItem } from './item';
import { layoutArea, type Cell } from './layout';
import { Mob } from './mob';
import type { Player } from './player';

export interface Exit {
  to: string;
  door: boolean;
  /** State of the door right now. Without a door, always false. */
  closed: boolean;
  locked: boolean;
  /** Global key of the object that locks and unlocks it. */
  key?: string;
  /** Not shown among the exits to whoever has never been through it. */
  hidden?: boolean;
  /** Leads to where each character wakes, and not to `to`. */
  home?: boolean;
  oneWay?: boolean;
  /** Said once before letting anybody through. `unless` is the full key of a quest. */
  warn?: { text: string; unless?: string };
}

export class Room {
  readonly players = new Set<Player>();
  readonly mobs = new Set<Mob>();
  /** Objects on the floor, oldest first. */
  items: Item[] = [];
  /** Ticks left of a campfire somebody lit here. */
  fire = 0;
  /** What lies under the ground here, out of sight, until somebody digs. */
  buried: Item[] = [];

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

  /** The exits in sight. A hidden one shows only to whoever has already been on its other side. */
  exitDirs(viewer?: Player): Direction[] {
    return DIRECTIONS.filter((d) => this.sees(d, viewer));
  }

  sees(dir: Direction, viewer?: Player): boolean {
    const exit = this.exits[dir];
    return exit !== undefined && (!exit.hidden || viewer?.data.visited.includes(exit.to) === true);
  }
}

/** A shop as the game runs it: who tends it, what it stocks, what it takes. */
export interface Shop {
  def: ShopDef;
  /** Global keys of the objects always in stock. */
  stock: string[];
}

const POSE: Record<string, Pose> = { sitting: 'sit', resting: 'rest', sleeping: 'sleep', fainted: 'sleep' };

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
    case 'fainted':
      return g(gender, 'desmaiado', 'desmaiada');
    case 'fighting':
      return 'lutando';
    default:
      return position;
  }
}

/** Picks from a list by a target word: "pao", "2.pao", "tudo", "tudo.pao". */
export function pickItems(list: readonly Item[], word: string): Item[] {
  const target = parseTarget(word);
  if (target.all) return target.keyword ? list.filter((i) => matchesKeywords(i.def.keywords, [target.keyword])) : [...list];
  // A whole word beats a beginning: PA is the shovel, not the bread ("pao") that happens to come first.
  const whole = target.index === 1 ? list.find((i) => i.def.keywords.some((k) => normalize(k) === normalize(target.keyword))) : undefined;
  if (whole) return [whole];
  let n = 0;
  for (const item of list) {
    if (matchesKeywords(item.def.keywords, [target.keyword]) && ++n === target.index) return [item];
  }
  return [];
}

/** The live state of the game: rooms and who and what is in them. Rules live in the commands and the engine. */
export class World {
  readonly rooms = new Map<string, Room>();
  /** Characters in the world, by character id. */
  readonly players = new Map<string, Player>();
  /** Object definitions, by global key ("area:object"). */
  readonly objects = new Map<string, ObjectDef>();
  /** Shops, by the global key of the keeper. */
  readonly shops = new Map<string, Shop>();
  /** Per room, the people who live there (the ones that stay put) and what they offer: what the map marks. */
  private residents = new Map<string, { mobs: string[]; marks: MapMark[] }>();
  /** Called whenever a character is put in a room, however it got there. */
  onPlace: ((player: Player, room: Room) => void) | null = null;
  /** What a creature has for a character, as the quest engine sees it. */
  questMark: ((viewer: Player, mobKey: string) => 'offer' | 'step' | undefined) | null = null;
  /** The animal at a character's heels, as the scene draws it. Set by the game, which knows the kinds. */
  petView: ((owner: Player, viewer: Player) => EntityView | null) | null = null;
  /** True for a prize this character already found once: to it, the object is not there. Set by the game. */
  foundBy: ((viewer: Player, item: Item) => boolean) | null = null;
  /** The quest list of a character, for its screen. */
  questsView: ((p: Player) => QuestsMsg) | null = null;

  constructor(public data: GameData) {
    this.build(data);
  }

  /** (Re)builds rooms from data. Players keep their place when the room still exists. */
  build(data: GameData): void {
    const old = new Map(this.rooms);
    this.rooms.clear();
    this.objects.clear();
    this.shops.clear();
    this.data = data;
    for (const area of data.areas) {
      for (const [local, def] of Object.entries(area.objects)) this.objects.set(`${area.id}:${local}`, def);
      for (const shop of area.shops) {
        this.shops.set(`${area.id}:${shop.keeper}`, { def: shop, stock: shop.sells.map((ref) => roomRef(area.id, ref)) });
      }
      const layout = layoutArea(area);
      for (const [local, def] of Object.entries(area.rooms)) {
        const id = `${area.id}:${local}`;
        const exits: Partial<Record<Direction, Exit>> = {};
        for (const dir of DIRECTIONS) {
          const raw = def.exits[dir];
          const target = exitTarget(raw);
          if (!target) continue;
          const door = typeof raw === 'object' && raw.door === true;
          const locked = door && typeof raw === 'object' && raw.locked === true;
          const key = typeof raw === 'object' && raw.key ? roomRef(area.id, raw.key) : undefined;
          // A door starts shut. The area's reset shuts and locks it again.
          const hidden = typeof raw === 'object' && raw.hidden === true;
          const warn = typeof raw === 'object' ? raw.warn : undefined;
          const passage = {
            ...(typeof raw === 'object' && raw.home ? { home: true } : {}),
            ...(typeof raw === 'object' && raw.oneWay ? { oneWay: true } : {}),
            ...(warn ? { warn: { text: warn.text, ...(warn.unless ? { unless: roomRef(area.id, warn.unless) } : {}) } } : {}),
          };
          exits[dir] = { to: roomRef(area.id, target), door, closed: door, locked, ...(key ? { key } : {}), ...(hidden ? { hidden } : {}), ...passage };
        }
        const room = new Room(id, area.id, area.name, def, exits, layout.cells.get(local)!);
        const before = old.get(id);
        for (const p of before?.players ?? []) {
          room.players.add(p);
          p.room = room;
        }
        // What lies on the floor stays through a reload, as long as its definition does.
        room.items = (before?.items ?? []).filter((i) => i.corpse || this.objects.has(i.key));
        this.rooms.set(id, room);
      }
    }
    // Anyone whose room vanished goes to the temple, or to the start of the school when that is where it was, and nobody keeps fighting a creature that is gone.
    for (const p of this.players.values()) {
      p.fighting = null;
      if (p.data.position === 'fighting') p.data.position = 'standing';
      if (this.rooms.get(p.room.id) !== p.room) this.place(p, this.roomOr(p.room.id));
    }
    for (const area of data.areas) this.resetArea(area.id);
    this.residents.clear();
    for (const area of data.areas) {
      for (const reset of area.resets) {
        if (!('mob' in reset)) continue;
        const def = area.mobs[reset.mob];
        if (!def?.flags.includes('npc') || !def.flags.includes('sentinel')) continue;
        const key = `${area.id}:${reset.mob}`;
        const entry = this.residents.get(`${area.id}:${reset.room}`) ?? { mobs: [], marks: [] };
        entry.mobs.push(key);
        const marks: Array<[MapMark, boolean]> = [
          ['shop', this.shops.has(key)],
          ['bank', def.flags.includes('banker')],
          ['heal', def.heals !== undefined],
          ['inn', def.flags.includes('innkeeper')],
          ['master', def.teaches !== undefined],
          ['work', def.flags.includes('contracts')],
          ['pets', def.flags.includes('pets')],
        ];
        for (const [mark, has] of marks) if (has && !entry.marks.includes(mark)) entry.marks.push(mark);
        this.residents.set(`${area.id}:${reset.room}`, entry);
      }
    }
  }

  /** Brings an area back to what its resets describe: every missing creature and object returns. */
  resetArea(areaId: string): { mobs: Mob[]; rooms: Set<Room> } {
    const area = this.data.areas.find((a) => a.id === areaId);
    const born: Mob[] = [];
    const touched = new Set<Room>();
    if (!area) return { mobs: born, rooms: touched };
    // Doors go back to how the file describes them, unless somebody is standing next to one.
    for (const [local, def] of Object.entries(area.rooms)) {
      const room = this.rooms.get(`${areaId}:${local}`);
      if (!room || room.players.size) continue;
      for (const dir of DIRECTIONS) {
        const exit = room.exits[dir];
        const raw = def.exits[dir];
        if (!exit?.door || typeof raw !== 'object' || this.rooms.get(exit.to)?.players.size) continue;
        const locked = raw.locked === true;
        if (exit.closed && exit.locked === locked) continue;
        this.setDoor(room, dir, true, locked);
      }
    }
    // What the file buries goes back under the ground, once somebody has dug it out.
    for (const [local, def] of Object.entries(area.rooms)) {
      const room = this.rooms.get(`${areaId}:${local}`);
      for (const ref of (room && def.buried) || []) {
        const key = refKey(areaId, ref);
        const item = room!.buried.some((i) => i.key === key) ? null : this.makeItem(key);
        if (!item) continue;
        item.once = `${room!.id}>${key}`;
        room!.buried.push(item);
      }
    }
    area.resets.forEach((reset, index) => {
      const room = this.rooms.get(`${areaId}:${reset.room}`);
      if (!room) return;
      if ('object' in reset) {
        const key = `${areaId}:${reset.object}`;
        let there = room.items.filter((i) => i.key === key).length;
        for (; there < reset.max; there++) {
          const item = this.makeItem(key);
          if (!item) return;
          if (reset.once) item.once = `${room.id}>${key}`;
          room.items.push(item);
          touched.add(room);
        }
        return;
      }
      const def = area.mobs[reset.mob];
      if (!def) return;
      const key = `${areaId}:${reset.mob}`;
      let alive = 0;
      for (const r of this.rooms.values()) {
        if (r.areaId !== areaId) continue;
        for (const m of r.mobs) if (m.key === key && m.resetIndex === index) alive++;
      }
      for (; alive < reset.max; alive++) {
        const mob = new Mob(key, def, room, index, this.data.tables);
        room.mobs.add(mob);
        born.push(mob);
      }
    });
    return { mobs: born, rooms: touched };
  }

  /** Changes a door, on both sides of the wall, and shows it to whoever is looking. */
  setDoor(room: Room, dir: Direction, closed: boolean, locked: boolean): void {
    const exit = room.exits[dir];
    if (!exit?.door) return;
    exit.closed = closed;
    exit.locked = locked;
    const other = this.rooms.get(exit.to);
    const back = other?.exits[OPPOSITE[dir]];
    if (other && back?.door && back.to === room.id) {
      back.closed = closed;
      back.locked = locked;
    }
    for (const r of other && other !== room ? [room, other] : [room]) {
      for (const viewer of r.players) viewer.send(this.roomView(r, viewer));
    }
  }

  /** The room with this id; when the map lost it, the start for whoever was still there, and the temple for everybody else. */
  roomOr(id: string): Room {
    const start = this.startRoom();
    return this.rooms.get(id) ?? (id.split(':')[0] === start.areaId ? start : (this.rooms.get(this.data.tables.death.room) ?? start));
  }

  /** Where the character wakes when it dies. */
  homeId(p: Player): string {
    const chosen = p.data.home;
    return chosen && this.rooms.get(chosen)?.def.refuge ? chosen : this.data.tables.death.room;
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
    if (player.group) for (const m of player.group.members) m.groupDirty = true;
    this.onPlace?.(player, room);
  }

  add(player: Player): void {
    this.players.set(player.id, player);
    this.place(player, this.roomOr(player.data.roomId));
  }

  remove(player: Player): void {
    player.room.players.delete(player);
    this.players.delete(player.id);
    player.gone = true;
  }

  // ------------------------------------------------------------ objects

  /** A new object from its definition, or null when the definition is gone. */
  makeItem(key: string): Item | null {
    const def = this.objects.get(key);
    return def ? new Item(key, def) : null;
  }

  /** Rebuilds an object from a save. Whatever lost its definition is dropped. */
  loadItem(saved: SavedItem): Item | null {
    const item = this.makeItem(saved.key);
    if (!item) return null;
    if (saved.charge !== undefined) item.charge = saved.charge;
    item.wear = saved.wear ?? 0;
    item.contents = (saved.contents ?? []).map((s) => this.loadItem(s)).filter((i): i is Item => i !== null);
    return item;
  }

  makeCorpse(ofName: string, keywords: string[]): Item {
    const item = new Item(CORPSE_KEY, corpseDef(ofName, keywords));
    item.corpse = {};
    return item;
  }

  // ------------------------------------------------------------ finding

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

  /** The characters in a room that `viewer` can tell are there: whoever hides is left out. */
  visiblePlayers(room: Room, viewer: Player): Player[] {
    return [...room.players].filter((o) => o === viewer || !hasFlag(o, 'hidden'));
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

  /** The first creature in the room with a given service: a banker, an innkeeper. */
  findService(room: Room, flag: 'banker' | 'innkeeper'): Mob | null {
    for (const mob of room.mobs) if (mob.has(flag)) return mob;
    return null;
  }

  /** The shop tended by somebody in this room, with its keeper. */
  findShop(room: Room): { shop: Shop; keeper: Mob } | null {
    for (const mob of room.mobs) {
      const shop = this.shops.get(mob.key);
      if (shop) return { shop, keeper: mob };
    }
    return null;
  }

  // ------------------------------------------------------------ light

  /** True when the room has light of its own or somebody in it carries one. */
  isLit(room: Room): boolean {
    if (!room.def.dark) return true;
    for (const p of room.players) if (p.hasLight) return true;
    return false;
  }

  canSee(p: Player, room: Room = p.room): boolean {
    return this.isLit(room) || this.data.races[p.rec.race]?.traits.darkvision === true;
  }

  // ------------------------------------------------------------ telling

  /** What happens in a room. Whoever is asleep does not notice. */
  toRoom(room: Room, c: TextClass, s: string, except: Array<Being | null> = []): void {
    for (const p of room.players) if (!except.includes(p) && p.data.position !== 'sleeping') p.line(c, s);
  }

  toArea(areaId: string, c: TextClass, s: string, except: Player[] = []): void {
    for (const p of this.players.values()) if (p.room.areaId === areaId && !except.includes(p)) p.line(c, s);
  }

  toAll(c: TextClass, s: string, except: Player[] = []): void {
    for (const p of this.players.values()) if (!except.includes(p)) p.line(c, s);
  }

  /** Text and status bars written during the pulse go out together. */
  flushAll(): void {
    // The health of one is on the panel of all its companions.
    for (const p of this.players.values()) if (p.vitalsDirty && p.group) for (const m of p.group.members) m.groupDirty = true;
    for (const p of this.players.values()) {
      const wrote = p.flush(p.data.prompt ? this.promptLine(p) : undefined);
      if (p.vitalsDirty) {
        p.vitalsDirty = false;
        p.send(this.vitalsView(p));
      }
      if (p.groupDirty) {
        p.groupDirty = false;
        p.send(groupView(p));
      }
      // Something happened to a character on a quest: the count of what it carries may have moved.
      if (this.questsView && (p.questsDirty || (wrote && p.questsSent !== '[]'))) {
        p.questsDirty = false;
        const view = this.questsView(p);
        const text = JSON.stringify(view.list);
        if (text !== p.questsSent) {
          p.questsSent = text;
          p.send(view);
        }
      }
      if (p.skillsDirty) {
        p.skillsDirty = false;
        p.send(this.skillsView(p));
      }
    }
  }

  /** The status line of whoever asked for one: %h %H life, %m %M mana, %v %V movement, %x experience to the next level, %g gold. */
  promptLine(p: Player): string {
    const d = p.data;
    const values: Record<string, number> = {
      h: Math.max(0, d.hp),
      H: p.maxHp,
      m: d.mana,
      M: p.maxMana,
      v: d.move,
      V: p.maxMove,
      x: p.rec.level >= this.data.tables.levelCap ? 0 : Math.max(0, xpToNext(this.data.tables, p.rec.level) - d.xp),
      g: d.gold,
    };
    return (d.prompt ?? '').replace(/%([hHmMvVxg])/g, (_, k: string) => String(values[k]));
  }

  /** The skills and spells of the character's class that it has learned and uses by command. */
  learnedSkills(p: Player): Array<{ id: string; def: GameData['skills'][string] }> {
    return Object.entries(this.data.skills)
      .filter(([id, def]) => def.kind !== 'passive' && !def.craft && def.classes[p.rec.cls] !== undefined && (p.data.skills[id] ?? 0) > 0)
      .map(([id, def]) => ({ id, def }))
      .sort((a, b) => a.def.classes[p.rec.cls]! - b.def.classes[p.rec.cls]!);
  }

  skillsView(p: Player): SkillsMsg {
    return {
      t: 'skills',
      list: this.learnedSkills(p).map(({ id, def }) => ({
        id,
        name: capitalize(def.name),
        cmd: def.kind === 'spell' ? `conjurar ${normalize(def.name)}` : normalize(def.name),
        kind: def.kind === 'spell' ? ('spell' as const) : ('skill' as const),
        ...(def.cost.mana ? { mana: def.cost.mana } : {}),
        ...(def.cost.move ? { move: def.cost.move } : {}),
        target: def.target,
      })),
    };
  }

  /** What a tap offers the viewer to do with its own skills: on a creature, on a companion. */
  private skillActions(viewer: Player, target: 'enemy' | 'friend', handle: string): TapAction[] {
    return this.learnedSkills(viewer)
      .filter(({ def }) => def.target === target && !def.effects.some((e) => e.type === 'rescue'))
      .slice(-3)
      .map(({ def }) => ({ cmd: `${def.kind === 'spell' ? `conjurar ${normalize(def.name)}` : normalize(def.name)} ${handle}`, label: capitalize(def.name) }));
  }

  /** Something for the scene to animate, for everyone in the room who can see. */
  fx(room: Room, fx: FxMsg['fx'], subject: Being, by?: Being): void {
    const msg: FxMsg = { t: 'fx', fx, id: entityId(subject), ...(by ? { by: entityId(by) } : {}) };
    const hidden = subject instanceof Mob ? false : hasFlag(subject, 'hidden');
    for (const p of room.players) if (this.canSee(p) && (!hidden || p === subject)) p.send(msg);
  }

  // ------------------------------------------------------------ views sent to clients

  roomView(room: Room, viewer: Player): RoomMsg {
    return {
      t: 'room',
      id: room.id,
      name: room.name,
      area: room.areaName,
      exits: room.exitDirs(viewer).map((dir) => {
        const exit = room.exits[dir]!;
        return exit.door ? { dir, door: exit.locked ? ('locked' as const) : exit.closed ? ('closed' as const) : ('open' as const) } : { dir };
      }),
      scene: room.def.scene ?? { kind: 'street' },
      dark: !this.canSee(viewer, room),
      ...(room.def.dark && this.canSee(viewer, room) ? { gloom: true } : {}),
    };
  }

  entityView(subject: Player, viewer: Player): EntityView {
    const self = subject === viewer;
    const weapon = subject.equipment.wield;
    const hurt = subject.fighting !== null || subject.hp < subject.maxHp;
    return {
      id: `p:${subject.id}`,
      kind: 'player',
      name: subject.name,
      mini: {
        body: 'humanoid',
        race: subject.rec.race,
        cls: subject.rec.cls,
        // Bare hands show as bare hands: the class no longer lends its usual weapon.
        held: weapon ? (weapon.def.held ?? 'sword') : 'none',
      },
      ...(self ? { self: true } : {}),
      ...(POSE[subject.data.position] ? { pose: POSE[subject.data.position] } : {}),
      ...(subject.linkDeadAt
        ? { state: 'sem conexão' }
        : POSE[subject.data.position]
          ? { state: positionText(subject.data.position, subject.gender) }
          : hasFlag(subject, 'hidden')
            ? { state: g(subject.gender, 'escondido', 'escondida') }
            : {}),
      ...(hurt ? { hp: hpPercent(subject) } : {}),
      ...(subject.fighting ? { fighting: true } : {}),
      ...(!self && viewer.group !== null && viewer.group === subject.group ? { grouped: true } : {}),
      actions: self
        ? [{ cmd: 'ficha', label: 'Ficha' }, { cmd: 'pericias', label: 'Perícias' }, { cmd: 'inventario', label: 'Inventário' }, { cmd: 'equipamento', label: 'Equipamento' }, ...(viewer.group ? [{ cmd: 'grupo', label: 'Grupo' }] : [])]
        : [...this.skillActions(viewer, 'friend', subject.name), ...this.companyActions(viewer, subject), { cmd: `olhar ${subject.name}`, label: 'Olhar' }],
    };
  }

  /** What a tap on another character offers about walking and fighting together. */
  private companyActions(viewer: Player, subject: Player): TapAction[] {
    const actions: TapAction[] = [];
    const together = viewer.group !== null && viewer.group === subject.group;
    if (subject.fighting && !viewer.fighting && subject.fighting instanceof Mob) actions.push({ cmd: `ajudar ${subject.name}`, label: 'Ajudar na luta' });
    if (!together && subject.following === viewer) actions.push({ cmd: `agrupar ${subject.name}`, label: 'Pôr no grupo' });
    else if (!together && !viewer.following && (!viewer.group || viewer.group.leader === viewer)) actions.push({ cmd: `agrupar ${subject.name}`, label: 'Chamar para o grupo' });
    if (viewer.following !== subject) actions.push({ cmd: `seguir ${subject.name}`, label: 'Seguir' });
    else actions.push({ cmd: 'seguir eu', label: 'Parar de seguir' });
    actions.push({ cmd: `acenar ${subject.name}`, label: 'Acenar' });
    return actions;
  }

  /** Whether a master has anything for this character: its class, and a subject in which the class has something to learn. */
  private teachesSomething(mob: Mob, viewer: Player): boolean {
    const subjects = subjectsTaught(mob.def, viewer.rec.cls);
    return Object.values(this.data.skills).some((def) => def.classes[viewer.rec.cls] !== undefined && subjects.includes(subjectOf(def)));
  }

  mobView(mob: Mob, viewer?: Player): EntityView {
    const look = { cmd: `olhar ${mob.handle}`, label: 'Olhar' };
    const actions: TapAction[] = [];
    const mark = viewer ? this.questMark?.(viewer, mob.key) : undefined;
    // A resident with a quest for the viewer talks about it before anything else.
    if (mark) actions.push({ cmd: `falar ${mob.handle}`, label: mark === 'offer' ? 'Missão' : 'Falar da missão' });
    if (mob.def.teaches && (!viewer || this.teachesSomething(mob, viewer))) actions.push({ cmd: 'praticar', label: 'Aprender' });
    if (this.shops.has(mob.key)) actions.push({ cmd: 'lista', label: 'Ver a loja' });
    if (mob.def.mends) actions.push({ cmd: 'consertar', label: 'Consertar' });
    if (mob.has('contracts')) actions.push({ cmd: 'contrato', label: 'Contrato' });
    if (mob.has('pets')) actions.push({ cmd: 'mascote', label: 'Ver os bichos' });
    if (mob.has('banker')) actions.push({ cmd: 'saldo', label: 'Saldo' }, { cmd: 'bau', label: 'Baú' });
    // Whoever keeps a refuge also keeps a place for the character to wake in.
    if (viewer && mob.room.def.refuge && mob.isNpc && this.homeId(viewer) !== mob.room.id) actions.push({ cmd: 'abrigo aqui', label: 'Acordar aqui' });
    if (mob.has('innkeeper')) actions.push({ cmd: 'alugar', label: 'Alugar quarto' });
    if (mob.def.talk.length && !mark) actions.push({ cmd: `falar ${mob.handle}`, label: 'Falar' });
    if (!mob.isNpc) {
      actions.push({ cmd: `matar ${mob.handle}`, label: 'Atacar' });
      if (viewer) actions.push(...this.skillActions(viewer, 'enemy', mob.handle));
      actions.push({ cmd: `considerar ${mob.handle}`, label: 'Medir forças' });
    }
    const hurt = mob.fighting !== null || mob.hp < mob.maxHp;
    return {
      id: `m:${mob.id}`,
      kind: mob.isNpc ? 'npc' : 'mob',
      name: mob.label,
      mini: mob.def.mini,
      ...(mob.asleep ? { pose: 'sleep' as const, state: 'dormindo' } : {}),
      ...(hurt ? { hp: hpPercent(mob) } : {}),
      ...(mob.fighting ? { fighting: true } : {}),
      ...(mark ? { quest: mark } : {}),
      actions: [...actions, look],
    };
  }

  /** Objects on a floor as `viewer` sees it, with equal ones gathered in one pile. */
  floorPiles(room: Room, viewer: Player): Array<{ item: Item; count: number }> {
    const piles: Array<{ item: Item; count: number }> = [];
    for (const item of room.items) {
      if (this.foundBy?.(viewer, item)) continue;
      const pile = item.corpse || item.contents.length ? undefined : piles.find((p) => p.item.key === item.key && p.item.wear === item.wear && !p.item.corpse && !p.item.contents.length);
      if (pile) pile.count++;
      else piles.push({ item, count: 1 });
    }
    return piles;
  }

  private itemViews(room: Room, viewer: Player): EntityView[] {
    return this.floorPiles(room, viewer).map(({ item, count }) => {
      const look = { cmd: `olhar ${item.handle}`, label: 'Olhar' };
      const actions = item.corpse
        ? [{ cmd: 'pegar tudo corpo', label: 'Pegar tudo' }, ...(item.corpse.meat ? [{ cmd: `fatiar ${item.handle}`, label: 'Fatiar a carne' }] : []), look]
        : item.def.flags.includes('notake')
          ? [look]
          : [{ cmd: `pegar ${count > 1 ? 'tudo.' : ''}${item.handle}`, label: count > 1 ? 'Pegar todos' : 'Pegar' }, look];
      return {
        id: `i:${item.id}`,
        kind: item.corpse ? ('corpse' as const) : ('item' as const),
        name: count > 1 ? `${item.label} ×${count}` : item.label,
        mini: { body: 'humanoid' as const },
        icon: item.icon,
        actions,
      };
    });
  }

  /** The visited rooms of the area the player is in, for the minimap. */
  mapView(p: Player): MapMsg {
    const areaId = p.room.areaId;
    const rooms: MapMsg['rooms'] = [];
    const seen = new Set(p.data.visited);
    for (const id of seen) {
      const room = this.rooms.get(id);
      if (room?.areaId !== areaId) continue;
      const exits = room.exitDirs(p);
      const to: Partial<Record<Direction, string>> = {};
      const gate: Partial<Record<Direction, string>> = {};
      for (const dir of exits) {
        const dest = this.rooms.get(room.exits[dir]!.to);
        if (!dest || room.exits[dir]!.home) continue;
        if (dest.areaId !== areaId) gate[dir] = dest.areaName;
        else if (seen.has(dest.id)) to[dir] = dest.id;
      }
      const found = this.residents.get(id);
      const marks = [...(found?.marks ?? []), ...(this.homeId(p) === id ? ['wake' as const] : [])];
      const quests = (found?.mobs ?? []).map((key) => this.questMark?.(p, key));
      const quest = quests.includes('step') ? 'step' : quests.includes('offer') ? 'offer' : undefined;
      rooms.push({
        id,
        name: room.name,
        ...room.cell,
        exits,
        ...(Object.keys(to).length ? { to } : {}),
        ...(Object.keys(gate).length ? { gate } : {}),
        ...(marks.length ? { marks } : {}),
        ...(quest ? { quest } : {}),
      });
    }
    return { t: 'map', area: p.room.areaName, here: p.room.id, rooms };
  }

  vitalsView(p: Player): VitalsMsg {
    const d = p.data;
    const notes: string[] = [];
    for (const need of NEEDS) {
      const level = this.data.tables.needs[need][needIndex(this.data.tables, need, d[need])]!;
      if (isWarning(level)) notes.push(needName(p, level));
    }
    if (!this.canSee(p)) notes.push('no escuro');
    if (hasFlag(p, 'poison')) notes.push(g(p.gender, 'envenenado', 'envenenada'));
    const mind = mindNote(p);
    if (mind) notes.push(mind);
    if (d.position === 'fainted') notes.push(g(p.gender, 'desmaiado', 'desmaiada'));
    if (p.dazed > 0) notes.push('no chão');
    return {
      t: 'vitals',
      name: p.name,
      level: p.rec.level,
      hp: Math.max(0, d.hp),
      maxHp: p.maxHp,
      mana: d.mana,
      maxMana: p.maxMana,
      move: d.move,
      maxMove: p.maxMove,
      xp: d.xp,
      // Nothing left to climb at the last level of this phase.
      xpNext: p.rec.level >= this.data.tables.levelCap ? 0 : xpToNext(this.data.tables, p.rec.level),
      gold: d.gold,
      position: positionText(d.position, p.gender),
      ...(p.fighting ? { target: { name: p.fighting.name, hp: hpPercent(p.fighting) } } : {}),
      ...(notes.length ? { notes } : {}),
      ...(p.affects.length ? { affects: p.affects.map((a) => ({ name: a.name, ticks: a.ticks })) } : {}),
    };
  }

  /** Who and what the viewer can see in the room. In the dark, only themselves. */
  private entityList(room: Room, viewer: Player): EntityView[] {
    if (!this.canSee(viewer, room)) return [this.entityView(viewer, viewer)];
    const players = [...room.players].filter((o) => o === viewer || !hasFlag(o, 'hidden'));
    const pets = players.map((o) => this.petView?.(o, viewer)).filter((v): v is EntityView => !!v);
    return [...[...room.mobs].map((m) => this.mobView(m, viewer)), ...this.itemViews(room, viewer), ...players.map((o) => this.entityView(o, viewer)), ...pets];
  }

  /** Sends the structured picture of the room: what the client draws. */
  sendScene(p: Player): void {
    p.send(this.roomView(p.room, p));
    p.send({ t: 'entities', list: this.entityList(p.room, p) });
    p.send(this.mapView(p));
  }

  /** Sends everyone in the room the list of who and what is there: something on the floor or somebody's look changed. */
  refreshRoom(room: Room): void {
    for (const viewer of room.players) viewer.send({ t: 'entities', list: this.entityList(room, viewer) });
  }

  /** Sends one character the list of who and what is in its room: what the others have for it changed. */
  refreshRoomFor(viewer: Player): void {
    viewer.send({ t: 'entities', list: this.entityList(viewer.room, viewer) });
  }

  /** Light came or went: everyone in the room gets the whole picture again. */
  relight(room: Room): void {
    for (const viewer of room.players) {
      this.sendScene(viewer);
      viewer.vitalsDirty = true;
    }
  }

  /** Redraws a player for everyone in the room, the player included: a new pose, a new weapon. */
  refreshEntity(subject: Player): void {
    const hidden = hasFlag(subject, 'hidden');
    for (const viewer of subject.room.players) {
      if (viewer !== subject && (hidden || !this.canSee(viewer))) continue;
      viewer.send({ t: 'entity', op: 'update', id: `p:${subject.id}`, entity: this.entityView(subject, viewer) });
    }
  }

  /** Redraws a creature for everyone in the room: its health bar moved. */
  refreshMob(mob: Mob): void {
    for (const viewer of mob.room.players) {
      if (this.canSee(viewer)) viewer.send({ t: 'entity', op: 'update', id: `m:${mob.id}`, entity: this.mobView(mob, viewer) });
    }
  }

  refreshBeing(b: Being): void {
    if (b instanceof Mob) this.refreshMob(b);
    else this.refreshEntity(b);
  }

  /** Tells everyone in the room that a creature appeared or left. */
  announceMob(mob: Mob, op: 'enter' | 'leave', dir?: Direction, room: Room = mob.room): void {
    for (const viewer of room.players) {
      if (!this.canSee(viewer, room)) continue;
      viewer.send({ t: 'entity', op, id: `m:${mob.id}`, ...(op === 'enter' ? { entity: this.mobView(mob, viewer) } : {}), ...(dir ? { dir } : {}) });
    }
  }

  /** Tells everyone else in the room that an entity appeared, left or changed. */
  announceEntity(subject: Player, op: 'enter' | 'leave' | 'update', dir?: Direction, room: Room = subject.room): void {
    // Whoever hides is in nobody's picture. Leaving always goes out: it is how the others stop seeing the character.
    if (op !== 'leave' && hasFlag(subject, 'hidden')) return;
    for (const viewer of room.players) {
      if (viewer === subject || !this.canSee(viewer, room)) continue;
      viewer.send({
        t: 'entity',
        op,
        id: `p:${subject.id}`,
        ...(op !== 'leave' ? { entity: this.entityView(subject, viewer) } : {}),
        ...(dir ? { dir } : {}),
      });
      // The animal at its heels comes and goes with it.
      const pet = this.petView?.(subject, viewer);
      if (pet && op !== 'update') viewer.send({ t: 'entity', op, id: pet.id, ...(op === 'enter' ? { entity: pet } : {}), ...(dir ? { dir } : {}) });
    }
  }
}


