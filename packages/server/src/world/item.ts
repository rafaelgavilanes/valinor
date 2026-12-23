import type { ItemIcon } from '@aurinor/shared';
import type { ItemType, ObjectDef, WearSlot } from '../data/schema';
import { capitalize } from '../text/pt';

/** Places on the body. Every wear slot has one, except the finger, which has two. */
export const EQUIP_POSITIONS = ['light', 'head', 'neck', 'body', 'back', 'arms', 'hands', 'finger1', 'finger2', 'waist', 'legs', 'feet', 'shield', 'wield', 'hold'] as const;
export type EquipPos = (typeof EQUIP_POSITIONS)[number];

export const POSITION_LABEL: Record<EquipPos, string> = {
  light: 'como luz',
  head: 'na cabeça',
  neck: 'no pescoço',
  body: 'no tronco',
  back: 'nas costas',
  arms: 'nos braços',
  hands: 'nas mãos',
  finger1: 'no dedo',
  finger2: 'no outro dedo',
  waist: 'na cintura',
  legs: 'nas pernas',
  feet: 'nos pés',
  shield: 'como escudo',
  wield: 'empunhando',
  hold: 'segurando',
};

export function positionsFor(slot: WearSlot): EquipPos[] {
  return slot === 'finger' ? ['finger1', 'finger2'] : [slot];
}

const TYPE_ICON: Record<ItemType, ItemIcon> = {
  weapon: 'weapon',
  armor: 'armor',
  container: 'sack',
  food: 'food',
  drink: 'drink',
  potion: 'potion',
  scroll: 'scroll',
  light: 'light',
  key: 'key',
  treasure: 'gem',
  quest: 'gem',
  other: 'sack',
};

/** How an object is written into a character's save. */
export interface SavedItem {
  key: string;
  charge?: number;
  contents?: SavedItem[];
}

/** What marks a container as somebody's remains. */
export interface CorpseInfo {
  /** Character it belonged to. Absent for the corpse of a creature. */
  ownerId?: string;
  /** Id shared with the copy in the owner's save. */
  saveId?: string;
  /** The meat a blade can still take from the corpse of a creature: the key of the object. */
  meat?: string;
  /** Ticks left, for the corpse of a creature. */
  ticksLeft?: number;
  /** When it falls apart, as a timestamp, for the corpse of a character. */
  expiresAt?: number;
}

export const CORPSE_KEY = '#corpse';

let nextId = 1;

/** An object in the world right now: on a floor, in a bag, on somebody. Its nature comes from the area file. */
export class Item {
  readonly id = nextId++;
  contents: Item[] = [];
  /** Sips left in a drink container, ticks left in a light. */
  charge: number;
  /** Loose coins inside. Only corpses hold them. */
  gold = 0;
  corpse?: CorpseInfo;
  /** Ticks until it is swept away, while it lies on a floor because somebody dropped it. */
  litter?: number;
  /** Set on a prize the world puts back at every reset: the id by which each character finds it a single time. */
  once?: string;

  constructor(
    /** Global id of the definition: "area:object". */
    readonly key: string,
    readonly def: ObjectDef,
  ) {
    this.charge = def.sips ?? def.ticks ?? 0;
  }

  get name(): string {
    return this.def.name;
  }

  /** The name at the start of a sentence. */
  get Name(): string {
    return capitalize(this.def.name);
  }

  /** First keyword, used to build the commands a tap offers. */
  get handle(): string {
    return this.def.keywords[0]!;
  }

  /** Short label for the scene: the name without its article. */
  get label(): string {
    return capitalize(this.def.name.replace(/^(um|uma|uns|umas|o|a|os|as)\s+/i, ''));
  }

  get icon(): ItemIcon {
    return this.corpse ? 'corpse' : (this.def.icon ?? TYPE_ICON[this.def.type]);
  }

  /** Its own weight plus everything inside. */
  get weight(): number {
    return this.contents.reduce((sum, i) => sum + i.weight, this.def.weight);
  }

  /** True for a light that still burns. */
  get shines(): boolean {
    return this.def.type === 'light' && (this.def.ticks === undefined || this.charge > 0);
  }

  save(): SavedItem {
    return {
      key: this.key,
      ...(this.def.sips !== undefined || this.def.ticks !== undefined ? { charge: this.charge } : {}),
      ...(this.contents.length ? { contents: this.contents.map((i) => i.save()) } : {}),
    };
  }
}

/** The remains of somebody, as a container nobody can carry. */
export function corpseDef(ofName: string, keywords: string[]): ObjectDef {
  return {
    name: `o corpo de ${ofName}`,
    keywords: ['corpo', 'cadaver', ...keywords],
    room: `O corpo de ${ofName} está caído aqui.`,
    desc: `É o que sobrou de ${ofName}.`,
    type: 'container',
    weight: 100,
    value: 0,
    level: 1,
    capacity: 100000,
    notFor: [],
    flags: ['notake'],
  };
}
