/**
 * What the balance simulators share: a game with no network, characters made through the real menus,
 * the best gear of each level and a player's common sense in a fight.
 */
import path from 'node:path';
import { PROTOCOL_VERSION } from '@aurinor/shared';
import { loadConfig } from '../packages/server/src/config';
import { loadGameData } from '../packages/server/src/data/loader';
import type { SkillDef } from '../packages/server/src/data/schema';
import { levelUp } from '../packages/server/src/engine/advance';
import { learnAt, weaponTypeOf } from '../packages/server/src/engine/rules';
import { classSkills } from '../packages/server/src/engine/skills';
import { Game } from '../packages/server/src/game';
import { DevAuth } from '../packages/server/src/net/auth';
import { Gateway } from '../packages/server/src/net/gateway';
import { FileStore } from '../packages/server/src/store/fileStore';
import type { CharData } from '../packages/server/src/store/types';
import { normalize } from '../packages/server/src/text/pt';
import { positionsFor, type Item } from '../packages/server/src/world/item';
import { Mob } from '../packages/server/src/world/mob';
import type { Player } from '../packages/server/src/world/player';

export const DATA_DIR = path.resolve('data');
const { data } = loadGameData(DATA_DIR);
// Characters are born in a room of the school where fights are allowed.
data.tables.creation.startRoom = 'school:yard';
export const game = new Game(data, new FileStore(), loadConfig({ AUTH_MODE: 'dev', DATA_DIR }));
const gateway = new Gateway(game, new DevAuth());
const settle = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));
let connections = 0;

/** Creates a character through the same menus a player goes through. */
export async function create(name: string, cls: string): Promise<Player> {
  const conn = gateway.open({ send: () => undefined, close: () => undefined }, `10.1.${Math.floor(connections / 200)}.${(connections++ % 200) + 1}`);
  const send = async (msg: object): Promise<void> => {
    // The gateway limits how fast a connection may send: the simulator waits its turn.
    await new Promise((resolve) => setTimeout(resolve, 140));
    gateway.receive(conn, JSON.stringify(msg));
    await settle();
    game.loop.step();
    await settle();
  };
  await send({ t: 'hello', protocol: PROTOCOL_VERSION, token: `dev:${name.toLowerCase()}@example.com` });
  for (const text of ['novo', name, 'ele', 'human', cls, 'recomendado', 'pronto', 'criar']) await send({ t: 'cmd', text });
  const p = game.world.findPlayer(name);
  if (!p) throw new Error(`could not create ${name}`);
  return p;
}

/** The best the data files offer a class at a level: one weapon and one piece for each place of the body. */
export function gear(cls: string, level: number): Item[] {
  const all = game.data.areas.flatMap((a) => Object.entries(a.objects).map(([id, def]) => ({ key: `${a.id}:${id}`, def })));
  const usable = all.filter((o) => o.def.level <= level && !o.def.notFor.includes(cls) && o.def.wear);
  const average = (o: (typeof all)[number]): number => (o.def.weapon ? (o.def.weapon.dice[0] * (o.def.weapon.dice[1] + 1)) / 2 + (o.def.mods?.dam ?? 0) + (o.def.mods?.hit ?? 0) * 0.3 : 0);
  // Whoever stabs in the back wants a point; everybody else wants the hardest blow.
  const stabs = classSkills(game, cls).some((s) => s.def.needs === 'pierce' && s.level <= level);
  // And with a family its class trains, when there is one to choose.
  const trains = (o: (typeof all)[number]): boolean => classSkills(game, cls).some((s) => s.def.weapon === weaponTypeOf(o.def) && s.level <= level);
  const suited = usable.filter((o) => o.def.weapon && stabs === (o.def.weapon.kind === 'pierce'));
  const weapons = (suited.some(trains) ? suited.filter(trains) : suited).sort((a, b) => average(b) - average(a));
  const best = new Map<string, (typeof all)[number]>();
  for (const o of usable) {
    if (o.def.type !== 'armor') continue;
    const now = best.get(o.def.wear!);
    if (!now || (o.def.armor ?? 0) > (now.def.armor ?? 0)) best.set(o.def.wear!, o);
  }
  return [weapons[0], ...best.values()].filter((o) => o !== undefined).map((o) => game.world.makeItem(o.key)!);
}

const attacks = (def: SkillDef): boolean => (def.target === 'enemy' || def.target === 'room') && def.effects.some((e) => e.type === 'damage' || e.type === 'daze');
const weakens = (def: SkillDef): boolean => def.target === 'enemy' && !attacks(def) && def.effects.some((e) => e.type === 'affect' && e.on === 'target' && !e.flags.includes('sleep'));
const heals = (def: SkillDef): boolean => def.effects.some((e) => e.type === 'heal') && def.target !== 'enemy';
const prepares = (def: SkillDef): boolean =>
  (def.target === 'self' || def.target === 'friend' || def.target === 'group') &&
  def.effects.some((e) => e.type === 'affect' && (e.mods || e.absorb || e.flags.includes('venom')) && !e.flags.includes('hidden') && !e.flags.includes('sneak'));
const command = (def: SkillDef): string => `${def.kind === 'spell' ? 'conjurar ' : ''}${normalize(def.name)}`;

/** A character of the simulator, frozen at one level: what it knows, what it wears and how it was when the row began. */
export interface Fighter {
  p: Player;
  cls: string;
  level: number;
  snapshot: CharData;
  items: Item[];
}

/** How well every skill is known, in percent. SIM_KNOWN changes it; 0 is what the lesson alone leaves. */
const KNOWN = Number(process.env.SIM_KNOWN ?? 85);

const newborn = new WeakMap<Player, { data: CharData; level: number }>();

/** Takes a character to a level with average rolls, every skill of the level at 85% and the best gear of the data files. */
export function prepare(p: Player, cls: string, level: number): Fighter {
  // Levels only go up in the game: to fight at a lower one, the character goes back to how it was born.
  const born = newborn.get(p) ?? { data: structuredClone(p.rec.data), level: p.rec.level };
  newborn.set(p, born);
  if (p.level > level) {
    p.rec.data = structuredClone(born.data);
    p.rec.level = born.level;
  }
  const rng = game.rng;
  game.rng = () => 0.5;
  while (p.level < level) levelUp(game, p);
  game.rng = rng;
  for (const s of classSkills(game, cls)) if (s.level <= level) p.data.skills[s.id] = KNOWN || learnAt(game.data.tables, p.attr('int'));
  p.data.affects = [];
  return { p, cls, level, snapshot: structuredClone(p.rec.data), items: gear(cls, level) };
}

/** Back to how the character was when the row began, rested and dressed. */
export function restore(f: Fighter): void {
  const { p } = f;
  p.rec.data = structuredClone(f.snapshot);
  p.rec.level = f.level;
  p.fighting = null;
  p.dazed = 0;
  p.wait = 0;
  p.cooldowns.clear();
  p.inventory = [];
  p.equipment = {};
  for (const item of f.items) p.equipment[positionsFor(item.def.wear!)[0]!] = item;
  p.data.hp = p.maxHp;
  p.data.mana = p.maxMana;
  p.data.move = p.maxMove;
  p.data.position = 'standing';
}

function usable(f: Fighter) {
  const { p } = f;
  const skills = classSkills(game, f.cls).filter((s) => s.level <= f.level && s.def.kind !== 'passive');
  const ready = (s: (typeof skills)[number]): boolean => !p.cooldowns.has(s.id) && p.data.mana >= (s.def.cost.mana ?? 0) && p.data.move >= (s.def.cost.move ?? 0);
  return { skills, ready };
}

/** Before the fight: every protection and blessing the class has, one a round. */
export function buff(f: Fighter): void {
  const { skills, ready } = usable(f);
  for (const s of skills) {
    if (!prepares(s.def) || !ready(s) || (s.def.needs && !f.p.equipment.wield)) continue;
    game.execute(f.p, command(s.def));
    game.round();
  }
}

/**
 * One round of a sensible player: heals whoever is hurt (itself or a companion), steps in front of a
 * companion in trouble, opens, weakens, hits with the best it has ready, or just attacks.
 */
export function act(f: Fighter, mob: Mob, party: Fighter[] = [f]): void {
  const { p } = f;
  if (p.hp <= 0 || p.room !== mob.room) return;
  const { skills, ready } = usable(f);
  const word = normalize(mob.def.keywords[0]!);
  const here = party.filter((m) => m.p.room === p.room && m.p.hp > 0);
  const weakest = [...here].sort((a, b) => a.p.hp / a.p.maxHp - b.p.hp / b.p.maxHp)[0]!;
  const hurt = weakest.p.hp < weakest.p.maxHp * 0.5;
  const cures = hurt ? skills.filter((s) => heals(s.def) && ready(s) && (weakest.p === p || s.def.target !== 'self')) : [];
  const cure = cures.at(-1);
  if (cure) return void game.execute(p, `${command(cure.def)}${cure.def.target === 'friend' ? ` ${weakest.p.name}` : ''}`);
  const rescue = skills.find((s) => s.def.effects.some((e) => e.type === 'rescue') && ready(s));
  const pressed = here.find((m) => m.p !== p && m.p.hp < m.p.maxHp * 0.6 && [...p.room.mobs].some((x) => x.fighting === m.p));
  if (rescue && pressed) return void game.execute(p, `${command(rescue.def)} ${pressed.p.name}`);
  const opener = !p.fighting ? skills.filter((s) => s.def.opener && attacks(s.def) && ready(s)).at(-1) : undefined;
  const curse = mob.hp > mob.maxHp * 0.5 ? skills.filter((s) => weakens(s.def) && ready(s) && !mob.affects.some((a) => a.id === s.id)).at(-1) : undefined;
  const blow = skills.filter((s) => attacks(s.def) && !s.def.opener && ready(s) && (!s.def.needs || p.equipment.wield)).at(-1);
  const pick = opener ?? curse ?? blow;
  if (pick) game.execute(p, `${command(pick.def)}${pick.def.target === 'enemy' ? ` ${word}` : ''}`);
  else if (!p.fighting) game.execute(p, `matar ${word}`);
}
