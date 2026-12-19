import type { MobDef, Tables } from '../data/schema';
import { mobDamage, mobHp } from '../engine/rules';
import { capitalize } from '../text/pt';
import { affectMod, hasFlag, type Affect } from './affects';
import type { Being } from './being';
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

  constructor(
    /** Global id of the definition: "area:mob". */
    readonly key: string,
    readonly def: MobDef,
    public room: Room,
    /** Which reset of its area keeps this creature alive. */
    readonly resetIndex: number,
    tables: Tables,
  ) {
    this.maxHp = def.hp ?? mobHp(tables, def.level);
    this.hp = this.maxHp;
    this.baseAttack = def.attack ?? def.level + 1;
    this.baseDefense = def.defense ?? def.level + 2;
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
