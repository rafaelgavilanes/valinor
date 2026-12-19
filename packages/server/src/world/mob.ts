import type { MobDef } from '../data/schema';
import { capitalize } from '../text/pt';
import type { Room } from './world';

let nextId = 1;

/** A creature or townsperson in the world right now. Its nature comes from the area file. */
export class Mob {
  readonly id = nextId++;

  constructor(
    /** Global id of the definition: "area:mob". */
    readonly key: string,
    readonly def: MobDef,
    public room: Room,
    /** Which reset of its area keeps this creature alive. */
    readonly resetIndex: number,
  ) {}

  get name(): string {
    return this.def.name;
  }

  get isNpc(): boolean {
    return this.def.flags.includes('npc');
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
