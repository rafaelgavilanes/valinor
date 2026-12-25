import type { MobDef, Tables } from '../data/schema';
import { mobAttack, mobDamage, mobDefense, mobHp } from '../engine/rules';
import { capitalize } from '../text/pt';
import { affectMod, hasFlag, type Affect } from './affects';
import type { Being } from './being';
import type { Player } from './player';
import type { Room } from './world';

let nextId = 1;

/** A creature or townsperson in the world right now. Its nature comes from the area file. */
export class Mob {
  readonly id = nextId++;
  readonly maxHp: number;
  hp: number;
  /** Attack, defense and damage as the creature was born with. Effects in force change what it fights with. */
  private readonly baseAttack: number;
  private readonly baseDefense: number;
  private readonly baseDamage: [number, number, number];
  fighting: Being | null = null;
  affects: Affect[] = [];
  /** Rounds this creature loses, knocked down. */
  dazed = 0;
  /** A thief has already been through its pockets. */
  robbed = false;
  /** Rounds in which it cannot be knocked down again: it has just got up. */
  steady = 0;
  /** Who has hurt it, by the character's id: who fought gets a whole part of what its death is worth. */
  readonly blows = new Set<string>();
  /** The share of its health, from 0 to 1, already paid in experience, blow by blow. */
  paid = 0;
  /** Who it is after, how many steps it still has in it, and the place it goes back to. */
  hunting: Player | null = null;
  huntSteps = 0;
  strayed = false;
  readonly home: Room;
  /** Rounds of the fight it is in. */
  fightRounds = 0;
  /** Rounds left before each of its own blows is ready again, by the blow's name. */
  readonly cooldowns = new Map<string, number>();
  /** A chief: the health marks at which it has already called for help. */
  readonly called = new Set<number>();
  /** A chief in its last stretch, hitting harder. */
  enraged = false;
  /** The chief that called this guard into the fight. */
  calledBy: Mob | null = null;

  constructor(
    /** Global id of the definition: "area:mob". */
    readonly key: string,
    readonly def: MobDef,
    public room: Room,
    /** Which reset of its area keeps this creature alive. */
    readonly resetIndex: number,
    tables: Tables,
  ) {
    this.home = room;
    this.maxHp = def.hp ?? mobHp(tables, def.level);
    this.hp = this.maxHp;
    this.baseAttack = def.attack ?? mobAttack(tables, def.level);
    this.baseDefense = def.defense ?? mobDefense(def.level);
    this.baseDamage = def.damage ?? mobDamage(tables, def.level);
  }

  get attack(): number {
    return this.baseAttack + affectMod(this, 'hit');
  }
  get defense(): number {
    return this.baseDefense + affectMod(this, 'armor');
  }
  /** [dice, sides, bonus] */
  get damage(): [number, number, number] {
    const [n, sides, bonus] = this.baseDamage;
    return [n, sides, bonus + affectMod(this, 'dam')];
  }
  /** What its blows are multiplied by: a chief in a rage hits harder. */
  get rage(): number {
    return this.enraged ? (this.def.boss?.enrage?.damage ?? 1) : 1;
  }

  /** What each blow keeps of its damage: who hits several times in a round hits lighter, and still a quarter more in all for each. */
  get blowShare(): number {
    const more = this.def.blows ?? 0;
    return (1 + 0.25 * more) / (1 + more);
  }

  /** Put to sleep by a spell: it neither acts nor defends until something hurts it. */
  get asleep(): boolean {
    return hasFlag(this, 'sleep');
  }

  get name(): string {
    return this.def.name;
  }

  get level(): number {
    return this.def.level;
  }

  get areaId(): string {
    return this.key.slice(0, this.key.indexOf(':'));
  }

  has(flag: MobDef['flags'][number]): boolean {
    return this.def.flags.includes(flag);
  }

  get isNpc(): boolean {
    return this.has('npc');
  }

  /** The name at the start of a sentence. */
  get Name(): string {
    return capitalize(this.def.name);
  }

  /** Short label for the miniature: the name without its article. */
  get label(): string {
    return this.def.label ?? capitalize(this.def.name.replace(/^(um|uma|o|a|os|as)\s+/i, ''));
  }

  /** First keyword, used to build the commands a tap offers. */
  get handle(): string {
    return this.def.keywords[0]!;
  }
}
