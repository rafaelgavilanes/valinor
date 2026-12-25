import { DIRECTIONS, FLOOR, ITEM_ICONS, MINI_BODIES, MINI_HATS, MINI_HELD, PIECES, SCENE_AIR, SCENE_FLOORS, SCENE_KINDS, SCENE_MOODS, SCENE_RIMS, SCENE_TREES, SCENE_WALLS } from '@aurinor/shared';
import { z } from 'zod';

const slug = z.string().regex(/^[a-z][a-z0-9-]*$/, 'use letras minúsculas, números e hífen');

/** What there is to learn, and so what a master may teach: skills used by name, spells, and the handling of each family of weapons. */
export const SUBJECTS = ['skill', 'spell', 'weapon', 'craft'] as const;
/**
 * Trades: skills for outside a fight, open to every class.
 * carve: meat from the body of game. kindle: a campfire. cook: raw food into food, at a fire.
 * fish: with a rod, where the room has fish. mine: with a pick, where the room has ore. dig: what is buried in the room.
 */
export const CRAFTS = ['carve', 'kindle', 'cook', 'fish', 'mine', 'dig'] as const;
export type Craft = (typeof CRAFTS)[number];
/** What has to be in the hand for a trade. */
export const TOOLS = ['rod', 'pick', 'shovel'] as const;
export type Tool = (typeof TOOLS)[number];
export type Subject = (typeof SUBJECTS)[number];

/** The families of weapons. Each is a proficiency of its own. */
export const WEAPON_TYPES = ['sword', 'dagger', 'mace', 'staff', 'spear', 'hammer'] as const;
export type WeaponType = (typeof WEAPON_TYPES)[number];
const dir = z.enum(DIRECTIONS);

export const ATTRS = ['str', 'int', 'wis', 'dex', 'con'] as const;
export type Attr = (typeof ATTRS)[number];
export type Attrs = Record<Attr, number>;
const attr = z.enum(ATTRS);

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'use uma cor no formato #rrggbb');

export const sceneSchema = z
  .object({
    kind: z.enum(SCENE_KINDS),
    seed: z.number().int().optional(),
    paths: z.array(dir).optional(),
    props: z
      .array(
        z
          .object({
            piece: z.enum(PIECES),
            at: z.tuple([
              z.number().min(-FLOOR.halfWidth, 'fora do chão da cena').max(FLOOR.halfWidth, 'fora do chão da cena'),
              z.number().min(-FLOOR.halfDepth, 'fora do chão da cena').max(FLOOR.halfDepth, 'fora do chão da cena'),
            ]),
            scale: z.number().min(0.3).max(3).optional(),
            rot: z.number().min(-360).max(360).optional(),
            color: hex.optional(),
            tap: z.string().min(1).max(40).optional(),
          })
          .strict(),
      )
      .optional(),
    mood: z.enum(SCENE_MOODS).optional(),
    floor: z.enum(SCENE_FLOORS).optional(),
    walls: z.enum(SCENE_WALLS).optional(),
    tint: hex.optional(),
    trees: z.enum(SCENE_TREES).optional(),
    rim: z.enum(SCENE_RIMS).optional(),
    growth: z.number().min(0).max(2).optional(),
    air: z.array(z.enum(SCENE_AIR)).max(3).optional(),
  })
  .strict();

const exitSchema = z.union([
  z.string(),
  /** hidden: the way is not shown among the exits until the character has been through it once. */
  z
    .object({
      to: z.string(),
      door: z.boolean().optional(),
      locked: z.boolean().optional(),
      key: z.string().optional(),
      hidden: z.boolean().optional(),
      /** There is no way back from the other side, and that is on purpose. */
      oneWay: z.boolean().optional(),
      /** The end of the way of the dead: leads to where the character wakes. `to` is where that is until another place is chosen. */
      home: z.boolean().optional(),
      /** Said to whoever takes this way for the first time, who then has to ask again. Not said once the quest `unless` is done. */
      warn: z.object({ text: z.string().min(1), unless: z.string().min(1).optional() }).strict().optional(),
    })
    .strict(),
]);

const roomSchema = z
  .object({
    name: z.string().min(1),
    desc: z.string().min(1),
    exits: z.partialRecord(dir, exitSchema).default({}),
    scene: sceneSchema.optional(),
    /** Details that OLHAR <palavra> describes: a sign, a painting, an inscription. */
    extras: z.array(z.object({ keywords: z.array(z.string().min(1)).min(1), text: z.string().min(1) }).strict()).default([]),
    dark: z.boolean().default(false),
    /** Nobody fights here. */
    safe: z.boolean().default(false),
    /** There is water to drink and to fill a waterskin with: a fountain, a well. */
    water: z.boolean().default(false),
    /** A fire that is always lit, good to cook at: a hearth, a brazier. */
    fire: z.boolean().default(false),
    /** What a rod may pull out of the water here: "id" or "área:id". */
    fish: z.array(z.string().min(1)).min(1).optional(),
    /** What a pick may break loose from the rock here. */
    ore: z.array(z.string().min(1)).min(1).optional(),
    /** What lies buried here until somebody digs. The area's reset buries it again. */
    buried: z.array(z.string().min(1)).min(1).optional(),
    /** A rented room: only whoever paid the innkeeper comes in, and rest here counts double. */
    inn: z.boolean().default(false),
    /** A place a character can choose to wake in after dying (ABRIGO AQUI), for `cost` of gold per level. */
    refuge: z.object({ cost: z.number().int().nonnegative().default(0) }).strict().optional(),
  })
  .strict();

const miniSchema = z
  .object({
    body: z.enum(MINI_BODIES).default('humanoid'),
    color: hex.optional(),
    accent: hex.optional(),
    skin: hex.optional(),
    hat: z.enum(MINI_HATS).optional(),
    held: z.enum(MINI_HELD).optional(),
    scale: z.number().min(0.5).max(2.5).optional(),
  })
  .strict();

/**
 * npc: a townsperson, never attacked. sentinel: stays put. wander: walks around its area.
 * aggressive: attacks whoever it sees. assist: joins its own kind in a fight. wimpy: runs when badly hurt.
 * passive: never hits back (a training dummy). nocorpse: leaves no body, what it carried falls to the floor.
 * banker, innkeeper: offer that service where they stand. contracts: hands out the contracts of the guard. pets: sells animals.
 */
export const MOB_FLAGS = ['npc', 'sentinel', 'wander', 'aggressive', 'assist', 'wimpy', 'undead', 'boss', 'passive', 'nocorpse', 'banker', 'innkeeper', 'contracts', 'pets'] as const;

/**
 * What a creature is, for whoever is better against its kind. Left out of the area file, it follows the body of the figure:
 * see `kindOf`.
 */
export const CREATURE_KINDS = ['animal', 'goblin', 'people', 'undead', 'monster'] as const;
export type CreatureKind = (typeof CREATURE_KINDS)[number];
/** Kinds of damage: the three of the weapons, and the ones of spells. */
export const DAMAGE_KINDS = ['slash', 'pierce', 'blunt', 'fire', 'cold', 'lightning', 'energy', 'earth', 'poison', 'holy'] as const;
export type DamageKind = (typeof DAMAGE_KINDS)[number];
/** What a creature may know of fighting, besides hitting. */
export const MOB_MOVES = ['parry', 'dodge', 'trip', 'disarm'] as const;
export type MobMove = (typeof MOB_MOVES)[number];

/**
 * What a temporary effect does besides its numbers.
 * sleep: the creature neither acts nor defends until it is hurt. poison: recovery drops by half.
 * light: the character shines as a torch does. sneak: aggressive creatures may not notice the character.
 * hidden: nobody sees the character until it moves or acts. venom: its blows may poison.
 */
export const AFFECT_FLAGS = ['sleep', 'poison', 'light', 'sneak', 'hidden', 'venom'] as const;
export type AffectFlag = (typeof AFFECT_FLAGS)[number];

const int = z.number().int();
/** Dice as [how many, sides]: [2, 4] is 2d4. */
const dice = z.tuple([int.min(1).max(20), int.min(1).max(100)]);

export const ITEM_TYPES = ['weapon', 'armor', 'container', 'food', 'drink', 'potion', 'scroll', 'light', 'key', 'treasure', 'quest', 'other'] as const;
export type ItemType = (typeof ITEM_TYPES)[number];

/** Where on the body a piece goes. `finger` has two places; every other slot has one. */
export const WEAR_SLOTS = ['light', 'head', 'neck', 'body', 'back', 'arms', 'hands', 'finger', 'waist', 'legs', 'feet', 'shield', 'wield', 'hold'] as const;
export type WearSlot = (typeof WEAR_SLOTS)[number];

export const ITEM_MODS = ['hit', 'dam', 'armor', 'hp', 'mana', 'move', 'str', 'int', 'wis', 'dex', 'con'] as const;
export type ItemMod = (typeof ITEM_MODS)[number];

/** What drinking a potion or reciting a scroll does. Skills and spells add their own kinds in M4. */
const useSchema = z
  .object({
    heal: int.positive().optional(),
    mana: int.positive().optional(),
    move: int.positive().optional(),
    /** Takes the character back to the temple. */
    recall: z.literal(true).optional(),
    /** Ends what ails the character: every effect that carries one of these marks. An antidote is `cure: [poison]`. */
    cure: z.array(z.enum(AFFECT_FLAGS)).min(1).optional(),
  })
  .strict();

const objectSchema = z
  .object({
    /** As it reads in a sentence: "uma espada curta". */
    name: z.string().min(1),
    keywords: z.array(z.string().min(1)).min(1),
    /** The line the object adds to the room when it lies on the floor. */
    room: z.string().optional(),
    desc: z.string().optional(),
    type: z.enum(ITEM_TYPES),
    weight: z.number().min(0).max(500).default(1),
    /** Full price in a shop, in gold. */
    value: int.min(0).default(0),
    /** Lowest level that can wear or wield it. */
    level: int.min(1).max(60).default(1),
    wear: z.enum(WEAR_SLOTS).optional(),
    /** `type` is the family the wielder's proficiency counts for. Left out, it is what the miniature holds (`held`). */
    weapon: z.object({ dice, kind: z.enum(['slash', 'pierce', 'blunt']).default('slash'), type: z.enum(WEAPON_TYPES).optional() }).strict().optional(),
    /** Defense the piece adds while worn. */
    armor: int.min(0).max(30).optional(),
    /** Bonuses while worn, wielded or held. */
    mods: z.partialRecord(z.enum(ITEM_MODS), int).optional(),
    /** Container: how much weight fits inside. */
    capacity: z.number().positive().optional(),
    /** Food: how much hunger a bite kills. */
    fill: int.positive().optional(),
    /** Raw food: nobody eats it as it is, and cooking turns it into this object ("id" or "área:id"). */
    raw: z.string().min(1).optional(),
    /** Burns: one of these lights a campfire. */
    fuel: z.boolean().optional(),
    /** A tool of a trade, good while it is in the hand. */
    tool: z.enum(TOOLS).optional(),
    /** Drink container: how many sips it holds. */
    sips: int.positive().optional(),
    /** Light: ticks it burns for. Leave out for a light that never goes out. */
    ticks: int.positive().optional(),
    use: useSchema.optional(),
    /** Classes that cannot wear or wield it. */
    notFor: z.array(slug).default([]),
    /** What the wielder's miniature carries. */
    held: z.enum(MINI_HELD).optional(),
    /** Shape on the floor of the scene. Defaults by type. */
    icon: z.enum(ITEM_ICONS).optional(),
    /** notake: part of the room, nobody carries it away. */
    flags: z.array(z.enum(['notake'])).default([]),
  })
  .strict();
export type ObjectDef = z.infer<typeof objectSchema>;

const mobSchema = z
  .object({
    /** As it reads in a sentence: "Mestra Ilvara", "um lobo cinzento". */
    name: z.string().min(1),
    /** Short label over the miniature. Defaults to the name without its article. */
    label: z.string().min(1).max(18).optional(),
    keywords: z.array(z.string().min(1)).min(1),
    /** What OLHAR shows. */
    desc: z.string().optional(),
    /** The line the creature adds to the room description. Defaults to "<Name> está aqui." */
    room: z.string().optional(),
    level: z.number().int().min(1).max(60).default(1),
    flags: z.array(z.enum(MOB_FLAGS)).default([]),
    mini: miniSchema.default({ body: 'humanoid' }),
    /** What it is, when the body of the figure does not tell: a bat drawn as a wisp is an animal. */
    kind: z.enum(CREATURE_KINDS).optional(),
    /** What the creature says to FALAR, one entry at a time, in order. */
    talk: z.array(z.string().min(1)).default([]),
    // Health, attack, defense, damage and experience come from the level, by the tables. Write them only to stray from it.
    hp: int.positive().optional(),
    attack: int.optional(),
    defense: int.optional(),
    /** [dice, sides, bonus] */
    damage: z.tuple([int.min(1), int.min(1), int]).optional(),
    xp: int.min(0).optional(),
    /** What the room reads when it dies. Defaults to "<Name> tomba sem vida." */
    death: z.string().optional(),
    /** Damage it shrugs off part of, and damage that hurts it more. */
    resist: z.array(z.enum(DAMAGE_KINDS)).default([]),
    weak: z.array(z.enum(DAMAGE_KINDS)).default([]),
    /** Blows it gives each round beyond the first. Left out, it now and then finds time for one more, the more the higher its level. */
    blows: int.min(0).max(5).optional(),
    /** What it knows of fighting: turns blows aside, dodges, trips, knocks the weapon out of a hand. */
    moves: z.array(z.enum(MOB_MOVES)).default([]),
    /** A smith who mends worn gear: CONSERTAR. */
    mends: z.boolean().default(false),
    /** Gold it carries, as [least, most]. */
    gold: z.tuple([int.min(0), int.min(0)]).optional(),
    /** Game: the meat that carving its body gives ("id" or "área:id"). */
    meat: z.string().min(1).optional(),
    /** What it may leave in its corpse. `chance` is a percentage. */
    loot: z.array(z.object({ item: z.string().min(1), chance: z.number().min(0).max(100).default(100) }).strict()).default([]),
    /**
     * A healer: FALAR with it brings life back to full and takes poison away. With `upTo`, only for characters up to
     * that level; the others hear `tooStrong`. `say` is what it says while it works.
     */
    /**
     * Heals whoever talks to it. `upTo`: only up to this level. `cost`: gold per level of the character, charged above `freeUpTo`;
     * whoever has a body lying somewhere (just died) never pays.
     */
    heals: z
      .object({ upTo: int.positive().optional(), cost: int.positive().optional(), freeUpTo: int.positive().optional(), say: z.string().min(1).optional(), tooStrong: z.string().min(1).optional() })
      .strict()
      .optional(),
    /**
     * Somebody who hands out an object for free: FALAR with it gives one to whoever carries none.
     * With `upTo`, only to characters up to that level. `say` is what it says as it hands the thing over.
     */
    gives: z.object({ item: z.string().min(1), upTo: int.positive().optional(), say: z.string().min(1).optional() }).strict().optional(),
    /**
     * A master: what it teaches (`subjects`: skills, spells, the handling of weapons; every one when left out), to which classes
     * (every class when left out) and, when set, the highest skill level it knows.
     */
    teaches: z.object({ subjects: z.array(z.enum(SUBJECTS)).min(1).optional(), classes: z.array(slug).min(1).optional(), upTo: int.positive().optional() }).strict().optional(),
    /** Blows of its own, beyond the plain attack: a poisoned bite, a web, a curse, a healing chant. At most one a round. */
    attacks: z.array(z.lazy(() => mobAttackSchema)).default([]),
    /** What makes a chief more than a big creature. */
    boss: z
      .object({
        /** Rounds, counted from the first blow, in which nobody runs from the fight. */
        noFlee: int.nonnegative().default(0),
        /** Calls help each time its health drops to one of these percentages. */
        summon: z.object({ mob: slug, count: int.positive().max(6).default(1), at: z.array(int.min(1).max(99)).min(1), text: z.string().min(1).optional() }).strict().optional(),
        /** Below this percentage of health, its blows are multiplied by `damage`. */
        enrage: z.object({ below: int.min(1).max(99), damage: z.number().min(1).max(3).default(1.5), text: z.string().min(1).optional() }).strict().optional(),
      })
      .strict()
      .optional(),
  })
  .strict();
export type MobDef = z.infer<typeof mobSchema>;

const mods = z.partialRecord(z.enum(ITEM_MODS), z.number());

/** What a skill or spell does. A new skill that combines these needs no code. */
const effectSchema = z.discriminatedUnion('type', [
  /** Takes health: dice + perLevel × level. With `weapon`, the blow of the wielded weapon, `times` over. */
  z
    .object({
      type: z.literal('damage'),
      dice: dice.optional(),
      perLevel: z.number().default(0),
      weapon: z.boolean().default(false),
      /** Damage of a spell: [base, per level]. What it takes is anything from half to twice base + per level × level. */
      power: z.tuple([z.number().min(0), z.number().min(0)]).optional(),
      /** What kind of damage it is, for creatures that resist it or are weak to it. A weapon's blow is of the weapon's kind. */
      of: z.enum(DAMAGE_KINDS).optional(),
      /** A target of enough level takes only half. */
      save: z.boolean().default(false),
      times: z.number().positive().default(1),
      /** A stab from behind: `times` grows by an eighth for each level above a quarter of the victim's, two at least. */
      backstab: z.boolean().default(false),
      timesPerLevel: z.number().default(0),
    })
    .strict(),
  z.object({ type: z.literal('heal'), dice, perLevel: z.number().default(0) }).strict(),
  /** A temporary effect, on the target or on whoever uses the skill. */
  z
    .object({
      type: z.literal('affect'),
      on: z.enum(['target', 'self']).default('target'),
      /** As EFEITOS shows it: "bênção", "casca de pedra". */
      name: z.string().min(1),
      ticks: z.number().positive(),
      ticksPerLevel: z.number().default(0),
      mods: mods.optional(),
      /** Added to `mods`, times the level of whoever uses the skill. */
      modsPerLevel: mods.optional(),
      flags: z.array(z.enum(AFFECT_FLAGS)).default([]),
      /** Percentage taken off every blow received. */
      absorb: z.number().min(1).max(90).optional(),
      /** Health lost each tick, and what each level adds. */
      dot: z.number().optional(),
      dotPerLevel: z.number().default(0),
      /** A creature of higher level may shake it off. */
      resist: z.boolean().default(false),
      /** What the affected character reads when it ends. */
      wearOff: z.string().optional(),
    })
    .strict(),
  /** The target loses this many rounds. */
  z.object({ type: z.literal('daze'), rounds: int.min(1).max(5) }).strict(),
  /** Puts objects in the hands of whoever uses the skill. */
  z.object({ type: z.literal('create'), items: z.array(z.string().min(1)).min(1) }).strict(),
  /** Ends every effect that carries one of these marks. */
  z.object({ type: z.literal('cure'), flags: z.array(z.enum(AFFECT_FLAGS)).min(1) }).strict(),
  /** Back to the temple. */
  z.object({ type: z.literal('recall') }).strict(),
  /** Whoever was hitting the target turns to the one who uses the skill. */
  z.object({ type: z.literal('rescue') }).strict(),
  /** Brings back somebody who has fainted. */
  z.object({ type: z.literal('aid') }).strict(),
  /** The creature turns to the one who uses the skill. */
  z.object({ type: z.literal('taunt') }).strict(),
  /** Lifts gold from a creature. */
  z.object({ type: z.literal('steal') }).strict(),
  /** Opens the lock of a door without the key. */
  z.object({ type: z.literal('unlock') }).strict(),
]);
export type SkillEffect = z.infer<typeof effectSchema>;

/**
 * A creature's own blow. The effects are the ones of skills.yaml that make sense in a creature's hands:
 * damage (dice + perLevel × its level), heal, affect and daze.
 */
const mobAttackSchema = z
  .object({
    /** "mordida venenosa", "teia". Names the effect it leaves, too. */
    name: z.string().min(1),
    /** Chance of using it in a round, as a percentage. */
    chance: z.number().min(1).max(100).default(20),
    /** enemy: whoever it is fighting. all: every character fighting in the room. self: the creature itself. */
    target: z.enum(['enemy', 'all', 'self']).default('enemy'),
    /** Only when its own health is below this percentage. */
    below: int.min(1).max(100).optional(),
    /** Rounds before it uses the same blow again. */
    cooldown: int.min(0).default(3),
    effects: z.array(effectSchema).min(1),
    /** $n is the creature, $N the target. `room` is read by everybody else, `victim` by the target. */
    msg: z.object({ room: z.string().min(1), victim: z.string().min(1).optional() }).strict(),
  })
  .strict();
export type MobAttack = z.infer<typeof mobAttackSchema>;

const skillSchema = z
  .object({
    /** As the player types it: "chutar", "casca de pedra". */
    name: z.string().min(1),
    /** Other words for it, including the Diku family's English ones. */
    aliases: z.array(z.string().min(1)).default([]),
    /** skill: used by its own name, costs movement. spell: goes through CONJURAR, costs mana. passive: works by itself. */
    kind: z.enum(['skill', 'spell', 'passive']),
    /** Level at which each class can learn it. */
    classes: z.record(slug, int.min(1).max(60)),
    /** How well each class can ever know it, in percent. What is left out is `practice.cap`. */
    caps: z.record(slug, int.min(1).max(100)).default({}),
    cost: z.object({ mana: int.positive().optional(), move: int.positive().optional() }).strict().default({}),
    /** Seconds its user is busy with it before doing anything else. */
    wait: z.number().min(0).max(12).default(3),
    /**
     * enemy: a creature (the opponent, when none is named). self: whoever uses it. friend: a character in the room (oneself, when none is named).
     * room: every creature in the room. group: whoever uses it and its companions in the room. door: an exit.
     */
    target: z.enum(['enemy', 'self', 'friend', 'room', 'group', 'door']).default('self'),
    /** Only works to open a fight, never in the middle of one. With `fresh`, only on who is unhurt, or asleep. */
    opener: z.boolean().default(false),
    fresh: z.boolean().default(false),
    /** What has to be in the hand. */
    needs: z.enum(['weapon', 'pierce']).optional(),
    /** Levels above the user's make it harder, levels below make it easier. */
    contest: z.boolean().default(false),
    /** Which of the engine's passive checks this skill feeds. */
    passive: z.enum(['second-attack', 'third-attack', 'dual-wield', 'enhanced', 'dodge', 'parry']).optional(),
    /** A proficiency: the family of weapons this skill is the handling of. */
    weapon: z.enum(WEAPON_TYPES).optional(),
    /** A trade: what the engine does when the skill is used. Its words are the engine's, not `msg`. */
    craft: z.enum(CRAFTS).optional(),
    /** One or two lines for AJUDA and for the guild master's list. */
    desc: z.string().min(1),
    effects: z.array(effectSchema).default([]),
    /** $n is whoever uses it, $N is the target. `self` is read when the target is oneself. */
    msg: z
      .object({ you: z.string().optional(), self: z.string().optional(), victim: z.string().optional(), room: z.string().optional(), fail: z.string().optional() })
      .strict()
      .default({}),
  })
  .strict();
export type SkillDef = z.infer<typeof skillSchema>;
export const skillsSchema = z.record(slug, skillSchema);

const max = z.number().int().positive().max(20).default(1);
const resetSchema = z.union([
  /** Keeps `max` of this creature alive, born in `room`. */
  z.object({ mob: slug, room: slug, max }).strict(),
  /** Keeps `max` of this object on the floor of `room`. With `once`, each character finds it a single time. */
  z.object({ object: slug, room: slug, max, once: z.boolean().default(false) }).strict(),
]);
export type ResetDef = z.infer<typeof resetSchema>;

const shopSchema = z
  .object({
    /** The creature that tends the shop. The shop is wherever it stands. */
    keeper: slug,
    /** Objects always in stock: "bread", or "other-area:bread". */
    sells: z.array(z.string().min(1)).min(1),
    /** Types of object the keeper buys. Defaults to the types it sells. */
    buys: z.array(z.enum(ITEM_TYPES)).optional(),
  })
  .strict();
export type ShopDef = z.infer<typeof shopSchema>;

/** A reference to something of this area ("wolf") or of another ("old-woods:wolf"). */
const ref = z.string().regex(/^([a-z][a-z0-9-]*:)?[a-z][a-z0-9-]*$/, 'use "id" ou "área:id"');

/** What one step of a quest asks for. Exactly one kind per step. */
const goalSchema = z.union([
  /** Talk to somebody. */
  z.object({ talk: ref }).strict(),
  /** Kill this many of a creature. Kills by the group count for everyone in the room. */
  z.object({ kill: ref, count: int.positive().default(1) }).strict(),
  /** Take this many of an object to somebody, who keeps them. */
  z.object({ deliver: ref, count: int.positive().default(1), to: ref }).strict(),
  /** Set foot in a room. */
  z.object({ visit: ref }).strict(),
  /** Dig in a room. What comes out of the ground is `finds`, for whoever is at this step only. */
  z.object({ dig: ref, finds: ref }).strict(),
]);
export type QuestGoal = z.infer<typeof goalSchema>;

const questSchema = z
  .object({
    name: z.string().min(1),
    /** Who offers it. The offer comes up when a character that can take it talks to this creature. */
    giver: ref,
    /** Lowest level that can take it. */
    level: int.positive().default(1),
    /** Another quest that has to be finished first: "id" or "área:id". */
    after: ref.optional(),
    /** What the giver says when offering it. */
    intro: z.string().min(1),
    steps: z
      .array(
        z
          .object({
            /** The line of the diary: what to do now. */
            text: z.string().min(1),
            goal: goalSchema,
            /** What the character reads when the step is done. With a `talk` or `deliver` goal, it is what that creature says. */
            done: z.string().optional(),
            /** Objects put in the character's hands when the step begins: the letter to carry, the vial to fill. */
            gives: z.array(ref).default([]),
          })
          .strict(),
      )
      .min(1),
    /** Handed out when the last step is done. */
    reward: z
      .object({ xp: int.nonnegative().default(0), gold: int.nonnegative().default(0), practices: int.nonnegative().default(0), items: z.array(ref).default([]) })
      .strict()
      .default({ xp: 0, gold: 0, practices: 0, items: [] }),
  })
  .strict();
export type QuestDef = z.infer<typeof questSchema>;

export const areaSchema = z
  .object({
    id: slug,
    name: z.string().min(1),
    levels: z.tuple([z.number().int(), z.number().int()]),
    reset: z.object({ everyTicks: z.number().int().positive() }).strict().optional(),
    /** A place to learn: dying here costs no experience. */
    gentle: z.boolean().default(false),
    /** Whoever falls in this area wakes in this room of it, without the walk of the dead. */
    wake: slug.optional(),
    /** A place one goes through a single time: nothing outside may send anybody here, and what was left undone stays behind. */
    once: z.boolean().default(false),
    rooms: z.record(slug, roomSchema),
    mobs: z.record(slug, mobSchema).default({}),
    objects: z.record(slug, objectSchema).default({}),
    resets: z.array(resetSchema).default([]),
    shops: z.array(shopSchema).default([]),
    /** Quests handed out by the residents of this area, by id. */
    quests: z.record(slug, questSchema).default({}),
  })
  .strict();
export type AreaDef = z.infer<typeof areaSchema>;
export type RoomDef = z.infer<typeof roomSchema>;

const raceSchema = z
  .object({
    name: z.string(),
    /** Feminine form, for characters addressed as "ela". */
    nameF: z.string(),
    plural: z.string(),
    desc: z.string(),
    mods: z.partialRecord(attr, z.number().int()).default({}),
    extraPoints: z.number().int().default(0),
    /** What shops multiply their prices by for this people. */
    price: z.number().positive().default(1),
    perk: z.string(),
    /** What the perk does, for the engine. */
    traits: z
      .object({
        /** Sees in dark rooms without a light. */
        darkvision: z.boolean().optional(),
        /** Added to defense. */
        defense: z.number().int().optional(),
        /** Multiplies the mana gained at each level. */
        manaFactor: z.number().positive().optional(),
        /** Taken off the movement cost of each step, never below 1. */
        lightStep: z.number().int().optional(),
        /** One extra practice every this many levels. */
        practiceEvery: z.number().int().positive().optional(),
        /** Added to the health gained at each level. */
        hpPerLevel: z.number().int().optional(),
      })
      .strict()
      .default({}),
  })
  .strict();
export type RaceDef = z.infer<typeof raceSchema>;
export const racesSchema = z.record(slug, raceSchema);

const range = z.tuple([z.number().int(), z.number().int()]);
const classSchema = z
  .object({
    name: z.string(),
    /** Feminine form, for characters addressed as "ela". */
    nameF: z.string(),
    role: z.string(),
    desc: z.string(),
    primary: attr,
    hp: range,
    /** Whether it gains mana with each level. */
    mana: z.boolean(),
    /** How far from landing a blow it is at level 0 and at level 32, on the die of 20. Less is better. */
    aim: z.tuple([z.number(), z.number()]),
    /** What the experience of using a skill, and of mastering one, is multiplied by. */
    study: z.tuple([z.number().positive(), z.number().positive()]),
    /** Suggested split of the creation points, offered as a one-tap choice. */
    suggested: z.partialRecord(attr, z.number().int().nonnegative()),
  })
  .strict();
export type ClassDef = z.infer<typeof classSchema>;
export const classesSchema = z.record(slug, classSchema);

/**
 * One level of hunger or of thirst. `from` is the lowest value of the counter that still counts as this level.
 * `regen` multiplies recovery (hunger: life; thirst: mana and movement); `drain` is the life lost each tick, which can kill;
 * `warn` puts it on the screen. `enter` is said on falling into the level, `each` on every tick spent in it.
 */
const needLevelSchema = z
  .object({
    from: z.number().int(),
    name: z.string().min(1),
    nameF: z.string().min(1).optional(),
    regen: z.number().min(0),
    warn: z.boolean().optional(),
    drain: z.number().int().min(0).optional(),
    enter: z.string().optional(),
    each: z.string().optional(),
  })
  .strict();
const needLevelsSchema = z.array(needLevelSchema).min(2);
export type NeedLevel = z.infer<typeof needLevelSchema>;

const perValue = z.array(z.number()).length(26);
const restSchema = z.object({ resting: z.number(), sleeping: z.number() }).strict();

export const tablesSchema = z
  .object({
    levelCap: z.number().int().positive(),
    maxLevel: z.number().int().positive(),
    creation: z
      .object({
        baseAttribute: z.number().int(),
        points: z.number().int(),
        maxBeforeRace: z.number().int(),
        minAttribute: z.number().int(),
        startHp: z.number().int(),
        startMana: z.number().int(),
        startMove: z.number().int(),
        startGold: z.number().int(),
        startPractices: z.number().int().min(0),
        startRoom: z.string(),
        /** Objects every new character carries, and the ones each class adds. */
        kit: z.object({ all: z.array(z.string()).default([]), byClass: z.record(slug, z.array(z.string())).default({}) }).strict(),
      })
      .strict(),
    charactersPerAccount: z.number().int().positive(),
    xpToNext: z.object({ cubic: z.number(), square: z.number(), linear: z.number() }).strict(),
    mobXp: z.object({ base: z.number(), linear: z.number(), square: z.number() }).strict(),
    mobHp: z.object({ base: z.number(), linear: z.number(), square: z.number() }).strict(),
    /** A creature of level L hits for 1d(sides + sidesPerLevel*L) + bonusPerLevel*L. */
    mobDamage: z.object({ sides: z.number(), sidesPerLevel: z.number(), bonusPerLevel: z.number() }).strict(),
    /** Attack of a creature of level L, when its area file does not say: base + perLevel*L, rounded. */
    mobAttack: z.object({ base: z.number(), perLevel: z.number() }).strict(),
    /** Intelligence of each kind of creature. */
    mobInt: z.record(z.enum(CREATURE_KINDS), z.number().int()),
    /** What each value of an attribute gives. The place in the list is the value, from 0 to 25. */
    attributes: z
      .object({ strHit: perValue, strDam: perValue, dexArmor: perValue, conHp: perValue, intLearn: perValue, wisPractices: perValue })
      .strict(),
    combat: z
      .object({
        /** Points of defence worth one point of the die of 20. */
        armorStep: z.number().positive(),
        bareHands: z.tuple([z.number().int().positive(), z.number().int().positive()]),
        /** With less movement than this, extra blows hardly come. */
        tired: z.number().int().min(0),
      })
      .strict(),
    /** Running away: tries, each in a direction drawn from all ten; the shares of the level's experience it costs; COVARDIA. */
    flee: z
      .object({ tries: z.number().int().positive(), cost: z.number().min(0), failCost: z.number().min(0), failOdds: z.number().positive(), wimpy: z.number().min(0).max(1), wimpyMax: z.number().min(0).max(1) })
      .strict(),
    /** How many steps a creature hunts whoever ran from it. */
    hunt: z.object({ steps: z.number().int().positive() }).strict(),
    /**
     * Fainting at zero life. Down to `stun`, each round mends a point in `odds`% of the times (plus `perCon` for each point of
     * Constitution above 10, up to `oddsMax`) and costs one in the others. Below it one fades a point a round, and `bleed` from
     * `deep` down; past `floor` one dies. Aid works down to `aid`.
     */
    faint: z.object({ floor: z.number().int().max(0), stun: z.number().int().max(0), aid: z.number().int().max(0), deep: z.number().int().max(0), bleed: z.number().int().positive(), odds: z.number().min(0).max(100), perCon: z.number().min(0), oddsMax: z.number().min(0).max(100), seconds: z.number().int().positive() }).strict(),
    death: z
      .object({
        /** Where whoever dies wakes, until it chooses another place, and where the scroll of recall leads. */
        room: z.string(),
        /** First room of the walk of the dead. */
        path: z.string(),
        /** Fraction lost of the experience gained since the last level. */
        xpLoss: z.number(),
        /** Up to this level, dying costs no experience. */
        freeUntilLevel: z.number().int(),
        corpseMinutes: z.number().positive(),
        /** Ticks the corpse of a creature lasts. */
        mobCorpseTicks: z.number().int().positive(),
      })
      .strict(),
    /** What comes back each tick: almost nothing standing, and the attribute times these when resting or asleep. */
    regen: z
      .object({
        base: z.number(),
        moveBase: z.number(),
        hp: restSchema,
        mana: restSchema,
        move: restSchema,
        /** The share of what resting adds that sitting adds. */
        sitting: z.number(),
        poison: z.number(),
        inn: z.number(),
      })
      .strict(),
    /**
     * Hunger and thirst. `max` is ticks from full down to `floor`.
     * Each list of levels goes from the best to the worst.
     */
    needs: z
      .object({ max: z.number().int().positive(), floor: z.number().int().max(0), hunger: needLevelsSchema, thirst: needLevelsSchema })
      .strict()
      .superRefine((needs, ctx) => {
        for (const need of ['hunger', 'thirst'] as const) {
          const levels = needs[need];
          if (levels.some((level, i) => i > 0 && level.from >= levels[i - 1]!.from)) ctx.addIssue({ code: 'custom', path: [need], message: 'os níveis vão do melhor para o pior: cada "from" tem de ser menor que o anterior' });
          if (levels[0]!.from > needs.max) ctx.addIssue({ code: 'custom', path: [need, 0, 'from'], message: `o primeiro nível começa acima de max (${needs.max})` });
          if (levels.at(-1)!.from !== needs.floor) ctx.addIssue({ code: 'custom', path: [need], message: `o último nível tem de começar em floor (${needs.floor})` });
        }
      }),
    /** The state of the mind, from -100 to 100, best at 0. */
    mind: z
      .object({
        /** How far from 0 it can be without getting in the way. */
        calm: z.number().positive(),
        /** Points away from 0 that take one from the die, and what a clear head adds to it. */
        perHit: z.number().positive(),
        hitBonus: z.number(),
        /** What dying costs it. */
        death: z.number().min(0),
        /** What comes back each tick, by position, to who is fed and watered. */
        rest: z.object({ standing: z.number(), sitting: z.number(), resting: z.number(), sleeping: z.number() }).strict(),
      })
      .strict(),
    /** The most one can carry, and what movement is multiplied by from each share of it on, heaviest first. */
    carry: z.object({ base: z.number(), perStr: z.number(), steps: z.array(z.tuple([z.number(), z.number().min(1)])) }).strict(),
    levelUp: z.object({ attrMax: z.number().int().positive() }).strict(),
    /** Contracts of the guard: how many kills, of creatures how far below the character, and what they pay. */
    contracts: z
      .object({ kills: z.tuple([z.number().int().positive(), z.number().int().positive()]), levelsBelow: z.number().int().nonnegative(), goldPerLevel: z.number().positive(), xpFactor: z.number().nonnegative() })
      .strict(),
    /** The animals a character can keep: what each costs, how it bites and what else it does. */
    pets: z.record(
      z.string(),
      z
        .object({
          name: z.string().min(1),
          short: z.string().min(1),
          startName: z.string().min(1),
          price: z.number().int().positive(),
          verb: z.string().min(1),
          hit: z.number().min(0).max(100),
          damage: z.tuple([z.number().int().positive(), z.number().int().positive()]),
          perLevels: z.number().int().positive(),
          forage: z.number().min(0).max(100),
          blurb: z.string().min(1),
          mini: miniSchema,
        })
        .strict(),
    ),
    /** Renown: what pays it, and the name of each step. */
    renown: z
      .object({ contract: z.number().int(), boss: z.number().int(), ranks: z.array(z.object({ at: z.number().int().nonnegative(), name: z.string().min(1) }).strict()).min(1) })
      .strict(),
    /**
     * Learning. Each practice with a master teaches what the intelligence of who learns allows (`attributes.intLearn`), up to
     * `masterShare` of the class's cap. From there only use takes it further, right or wrong: see `lessonOfUse`. `right` is the
     * most that getting it right teaches and `slack` keeps the last points within reach. What is used at every blow (weapons and
     * passive skills) only speaks of its progress every `tellEvery` points. From `good` on, the lists show it in green.
     * `useXp`: experience, for each level of the skill, of a success that taught; `masterXp`: share of the level's for reaching the cap.
     */
    practice: z
      .object({
        masterShare: z.number().positive().max(1),
        cap: z.number().int().positive().max(100),
        right: z.number().int().positive(),
        slack: z.number().min(0),
        tellEvery: z.number().int().positive(),
        good: z.number(),
        useXp: z.number().min(0),
        masterXp: z.number().min(0).max(1),
      })
      .strict(),
    /** What divides how well a passive skill is known to give its chance; `enhanced` gives the share of damage added. `mobGuard`: chance per level of a creature that parries or dodges, up to `mobGuardMax`. */
    passives: z.object({ second: z.number().positive(), third: z.number().positive(), guard: z.number().positive(), enhanced: z.number().positive(), mobGuard: z.number(), mobGuardMax: z.number() }).strict(),
    /** Proficiency with a family of weapons, from level `from` on: (known - center) / step on the die, and that / `damage` on the damage. */
    weapons: z.object({ from: z.number().int(), center: z.number(), step: z.number().positive(), damage: z.number().positive() }).strict(),
    /** The share of a creature's experience paid blow by blow. The rest is paid when it dies. */
    fightXp: z.object({ blows: z.number().min(0).max(1) }).strict(),
    /** Killing the same creature over and over pays less each time, down to nothing at `limit`, and makes it easier to hit. */
    repeat: z.object({ limit: z.number().int().positive(), half: z.number().int(), third: z.number().int(), ease: z.number().positive(), forget: z.number().int().positive() }).strict(),
    /** Saving against an attack spell: chance in percent of taking half. */
    saves: z.object({ base: z.number(), perLevel: z.number(), min: z.number(), max: z.number(), veteran: z.number().int(), veteranEdge: z.number() }).strict(),
    /** What damage is multiplied by when a creature resists its kind or is weak to it, and what each kind of creature resists and fears. */
    damageKinds: z
      .object({
        resist: z.number().positive().max(1),
        weak: z.number().min(1),
        by: z.record(z.enum(CREATURE_KINDS), z.object({ resist: z.array(z.enum(DAMAGE_KINDS)).default([]), weak: z.array(z.enum(DAMAGE_KINDS)).default([]) }).strict()),
      })
      .strict(),
    /** Wear of what is worn, and the smith's price to mend it, by point, as a share of the piece's. */
    wear: z.object({ base: z.number(), perLevel: z.number(), chance: z.number(), weapon: z.number().int().positive(), broken: z.number().positive().max(1), cost: z.number().positive(), all: z.number().min(0) }).strict(),
    /** Trades. `fireTicks`: how long a campfire burns. `noShovel`: what digging with bare hands is worth, as a share of the chance. */
    crafts: z.object({ fireTicks: z.number().int().positive(), noShovel: z.number().positive().max(1) }).strict(),
    /** Chance in percent that a poisoned blade poisons with a blow. */
    venomChance: z.number(),
    /** Each member keeps the experience of its own blows, and the death is split evenly among who is there; `idle` is the share of who did not fight. */
    group: z.object({ maxSize: z.number().int().positive(), levels: z.number().int().positive(), idle: z.number().min(0).max(1) }).strict(),
    shop: z.object({ buyRate: z.number() }).strict(),
    inn: z.object({ costPerLevel: z.number(), minCost: z.number().int(), ticks: z.number().int().positive() }).strict(),
    /** The chest each character has at the bank: how many objects it holds. */
    vault: z.object({ slots: z.number().int().positive() }).strict(),
    /** Ticks an object dropped on the floor lasts. */
    litterTicks: z.number().int().positive(),
    /** Movement points a step costs, by the scenery of the room walked into. Anything not listed costs 1. */
    moveCost: z.partialRecord(z.enum(SCENE_KINDS), z.number().int().positive()).default({}),
  })
  .strict();
export type Tables = z.infer<typeof tablesSchema>;

const helpTopicSchema = z
  .object({
    id: slug,
    title: z.string(),
    /** Commands this topic documents. Every command must appear in exactly one topic. */
    commands: z.array(z.string()).default([]),
    admin: z.boolean().default(false),
    text: z.string().min(1),
  })
  .strict();
export type HelpTopic = z.infer<typeof helpTopicSchema>;
export const helpSchema = z.array(helpTopicSchema);

/** $n is whoever does it and $N the target; $o and $O are "o" or "a" by the gender of each ("cansad$o"). */
const socialSchema = z
  .object({
    aliases: z.array(z.string().min(1)).default([]),
    /** Done at nobody. */
    none: z.object({ you: z.string().min(1), room: z.string().min(1) }).strict(),
    /** Done at somebody in the room. Without it, the social takes no target. */
    target: z.object({ you: z.string().min(1), victim: z.string().min(1), room: z.string().min(1) }).strict().optional(),
  })
  .strict();
export type SocialDef = z.infer<typeof socialSchema>;
/** Socials by the word the player types, without accents. */
export const socialsSchema = z.record(slug, socialSchema);

export interface GameData {
  races: Record<string, RaceDef>;
  classes: Record<string, ClassDef>;
  skills: Record<string, SkillDef>;
  tables: Tables;
  help: HelpTopic[];
  socials: Record<string, SocialDef>;
  areas: AreaDef[];
}
