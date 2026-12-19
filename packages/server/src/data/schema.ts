import { DIRECTIONS, FLOOR, MINI_BODIES, MINI_HATS, MINI_HELD, PIECES, SCENE_KINDS } from '@aurinor/shared';
import { z } from 'zod';

const slug = z.string().regex(/^[a-z][a-z0-9-]*$/, 'use letras minúsculas, números e hífen');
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
  })
  .strict();

const exitSchema = z.union([
  z.string(),
  z.object({ to: z.string(), door: z.boolean().optional(), locked: z.boolean().optional(), key: z.string().optional() }).strict(),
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
    safe: z.boolean().default(false),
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

export const MOB_FLAGS = ['npc', 'sentinel', 'wander', 'aggressive', 'assist', 'wimpy'] as const;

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
    /** What the creature says to FALAR, one entry at a time, in order. */
    talk: z.array(z.string().min(1)).default([]),
  })
  .strict();
export type MobDef = z.infer<typeof mobSchema>;

const resetSchema = z
  .object({
    mob: slug,
    room: slug,
    /** How many of this creature the reset keeps alive. */
    max: z.number().int().positive().max(20).default(1),
  })
  .strict();
export type ResetDef = z.infer<typeof resetSchema>;

export const areaSchema = z
  .object({
    id: slug,
    name: z.string().min(1),
    levels: z.tuple([z.number().int(), z.number().int()]),
    reset: z.object({ everyTicks: z.number().int().positive() }).strict().optional(),
    rooms: z.record(slug, roomSchema),
    mobs: z.record(slug, mobSchema).default({}),
    resets: z.array(resetSchema).default([]),
    objects: z.record(slug, z.unknown()).default({}),
    // Filled in by later milestones. Declared so that area files can already carry them.
    shops: z.array(z.unknown()).default([]),
    quests: z.array(z.unknown()).default([]),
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
    perk: z.string(),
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
    mana: range,
    attackFactor: z.number().positive(),
    guild: z.string(),
    /** Suggested split of the creation points, offered as a one-tap choice. */
    suggested: z.partialRecord(attr, z.number().int().nonnegative()),
  })
  .strict();
export type ClassDef = z.infer<typeof classSchema>;
export const classesSchema = z.record(slug, classSchema);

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
        startRoom: z.string(),
      })
      .strict(),
    charactersPerAccount: z.number().int().positive(),
    xpToNext: z.object({ cubic: z.number(), square: z.number(), linear: z.number() }).strict(),
    mobXp: z.object({ base: z.number(), linear: z.number(), square: z.number() }).strict(),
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

export interface GameData {
  races: Record<string, RaceDef>;
  classes: Record<string, ClassDef>;
  tables: Tables;
  help: HelpTopic[];
  areas: AreaDef[];
}
