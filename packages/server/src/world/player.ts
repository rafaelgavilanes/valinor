import { LIMITS, type Card, type ServerMsg, type TapAction, type TextClass, type TextLine, type TextSpan } from '@aurinor/shared';
import type { Attr, ItemMod } from '../data/schema';
import type { Group } from '../engine/group';
import type { CharData, CharRecord, Role } from '../store/types';
import type { Gender } from '../text/pt';
import { affectMod, hasFlag, type Affect } from './affects';
import type { Being } from './being';
import { EQUIP_POSITIONS, type EquipPos, type Item } from './item';
import type { Room } from './world';

/** Whatever carries messages to a client. A WebSocket connection in production, an array in tests. */
export interface Sink {
  send(msg: ServerMsg): void;
}

/** A character that is in the world right now. */
export class Player {
  room!: Room;
  conn: Sink | null = null;
  /** Timestamp of the connection drop, while the character waits in the world for the player to return. */
  linkDeadAt: number | null = null;
  /** Commands waiting for their pulse. */
  /** What the player sent and has not run yet. `step` marks a step of a path, which is answered. */
  queue: Array<{ text: string; step?: number }> = [];
  /** Name of whoever last whispered to this player, for `responder`. */
  lastTell: string | null = null;
  /** Next line each talkative creature will say to this player, by creature definition. */
  readonly talked = new Map<string, number>();
  /** The last line the player sent, for REPETIR. */
  lastCommand = '';
  /** When the player last sent anything, and the last piece of advice the game gave. */
  lastInputAt = Date.now();
  lastTip = '';
  /** The way with a warning on it that was just tried: trying it again goes through. */
  warned = '';
  /** Who this character is trading blows with. */
  fighting: Being | null = null;
  inventory: Item[] = [];
  equipment: Partial<Record<EquipPos, Item>> = {};
  dirty = false;
  /** Set when hp, mana, movement, gold or the opponent changed: the status bar goes out when the pulse ends. */
  vitalsDirty = false;
  /** Rounds this character loses, knocked down. */
  dazed = 0;
  /** Pulses before the next command runs: the time a skill or spell takes. */
  wait = 0;
  /** Rounds in which it cannot be knocked down again: it has just got up. */
  steady = 0;
  /** Experience of the fight under way: what the blows have paid, and the fraction of a point still to pay. */
  fightXp = 0;
  xpRest = 0;
  /** Who brought it down, while it lies fainted. */
  fellTo: string | null = null;
  /** Set when what the character can use changed: a skill learned. */
  skillsDirty = true;
  /** Whom this character walks behind. */
  following: Player | null = null;
  /** The group this character is in, if any. */
  group: Group | null = null;
  /** Set when the group or the health of somebody in it changed: the group panel goes out when the pulse ends. */
  groupDirty = false;
  /** Ids of the characters this one called into its group and who have not followed yet. */
  readonly invited = new Set<string>();
  /** Key of the quest a resident last offered, waiting for ACEITAR. */
  offered: string | null = null;
  /** The quest list as last sent, to tell when it changed. */
  questsSent = '';
  /** Set when a quest was taken, moved on or ended. */
  questsDirty = true;
  /** Set once the character has left the world, so that late async work can tell. */
  gone = false;
  readonly enteredAt = Date.now();
  private out: TextLine[] = [];
  private history: TextLine[] = [];

  constructor(
    public rec: CharRecord,
    public role: Role,
  ) {}

  get id(): string {
    return this.rec.id;
  }
  get name(): string {
    return this.rec.name;
  }
  /** The name at the start of a sentence. Creatures need the capital; characters already have it. */
  get Name(): string {
    return this.rec.name;
  }
  get level(): number {
    return this.rec.level;
  }
  /** Grammatical gender for the texts about this character. */
  get gender(): Gender {
    return this.rec.data.gender ?? 'm';
  }
  get data(): CharData {
    return this.rec.data;
  }
  get isAdmin(): boolean {
    return this.role === 'admin';
  }

  // ------------------------------------------------------------ numbers, with what is worn

  get affects(): Affect[] {
    return this.data.affects;
  }

  /** Sum of a bonus over everything worn and every effect in force. `armor` also counts the defense each piece still gives. */
  mod(name: ItemMod): number {
    let total = affectMod(this, name);
    for (const pos of EQUIP_POSITIONS) {
      const item = this.equipment[pos];
      if (!item) continue;
      total += item.def.mods?.[name] ?? 0;
      if (name === 'armor') total += item.armor;
    }
    return total;
  }

  attr(a: Attr): number {
    return this.data.attrs[a] + this.mod(a);
  }

  get hp(): number {
    return this.data.hp;
  }
  set hp(value: number) {
    this.data.hp = value;
    this.dirty = true;
    this.vitalsDirty = true;
  }
  get maxHp(): number {
    return Math.max(1, this.data.maxHp + this.mod('hp'));
  }
  get maxMana(): number {
    return Math.max(0, this.data.maxMana + this.mod('mana'));
  }
  get maxMove(): number {
    return Math.max(1, this.data.maxMove + this.mod('move'));
  }

  /** Weight of everything carried and worn. */
  get load(): number {
    let total = 0;
    for (const item of this.inventory) total += item.weight;
    for (const pos of EQUIP_POSITIONS) total += this.equipment[pos]?.weight ?? 0;
    return Math.round(total * 10) / 10;
  }

  /** True when the character holds a light that still burns. */
  get hasLight(): boolean {
    return hasFlag(this, 'light') || EQUIP_POSITIONS.some((pos) => this.equipment[pos]?.shines);
  }

  /** Writes what is carried and worn into the save data. */
  sync(): void {
    this.data.inventory = this.inventory.map((i) => i.save());
    this.data.equipment = {};
    for (const pos of EQUIP_POSITIONS) {
      const item = this.equipment[pos];
      if (item) this.data.equipment[pos] = item.save();
    }
  }

  // ------------------------------------------------------------ text

  /** Lines written and not sent yet: lets a command tell whether a helper said anything. */
  get lineCount(): number {
    return this.out.length;
  }

  /** Queues a line of text. Lines go out together when the pulse ends. */
  line(c: TextClass, s: string, a?: TapAction[]): void {
    this.out.push(a?.length ? { c, s, a } : { c, s });
  }

  /** Queues a line made of pieces, each with its colour. Strings are pieces without one. */
  rich(c: TextClass, pieces: Array<TextSpan | string>, a?: TapAction[]): void {
    const r = pieces.map((piece) => (typeof piece === 'string' ? { s: piece } : piece)).filter((piece) => piece.s);
    const s = r.map((piece) => piece.s).join('');
    this.out.push(a?.length ? { c, s, r, a } : { c, s, r });
  }

  /** Queues a help page. `plain` says the same in lines of text, for whoever cannot show the page. */
  card(card: Card, plain: string[]): void {
    this.out.push({ c: 'plain', s: plain.join('\n'), card });
  }

  send(msg: ServerMsg): void {
    this.conn?.send(msg);
  }

  /** Sends what was written during the pulse. `prompt` is the status line that closes it, for whoever asked for one. */
  flush(prompt?: string): boolean {
    if (!this.out.length) return false;
    const lines = this.out;
    this.out = [];
    if (prompt) this.send({ t: 'text', lines: [...lines, { c: 'prompt', s: prompt }] });
    else this.send({ t: 'text', lines });
    // A help page is read once: it does not come back after a reconnection.
    this.history.push(...lines.filter((line) => !line.card));
    if (this.history.length > LIMITS.replayLines) this.history.splice(0, this.history.length - LIMITS.replayLines);
    return true;
  }

  /** Lines to show again after a reconnection, including what happened while away. */
  replay(): TextLine[] {
    this.flush();
    return this.history.slice();
  }
}


