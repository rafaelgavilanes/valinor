/**
 * Balance check: each class fights creatures around its level many times, on the real engine, using
 * the skills and spells it has by then, and the table shows how often it wins, how long it takes,
 * what is left of its health and mana and how many kills a level costs.
 * Characters are humans with the suggested attributes, average health, every skill of their level
 * at 85% and the best gear the data files sell or drop for that level.
 * Usage: npm run sim:combat [fights per row] [class]
 */
import path from 'node:path';
import { PROTOCOL_VERSION } from '@aurinor/shared';
import { loadConfig } from '../packages/server/src/config';
import { loadGameData } from '../packages/server/src/data/loader';
import type { MobDef, SkillDef } from '../packages/server/src/data/schema';
import { levelUp } from '../packages/server/src/engine/advance';
import { killXp, mobXp, xpToNext } from '../packages/server/src/engine/rules';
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

const FIGHTS = Number(process.argv[2] ?? 300);
const ONLY = process.argv[3];
const DATA_DIR = path.resolve('data');
const { data } = loadGameData(DATA_DIR);
const { tables, classes } = data;
// The arena: a room of the school where fights are allowed.
data.tables.creation.startRoom = 'school:yard';
const game = new Game(data, new FileStore(), loadConfig({ AUTH_MODE: 'dev', DATA_DIR }));
const gateway = new Gateway(game, new DevAuth());
const settle = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));
const say = console.log;

/** Creates a character through the same menus a player goes through. */
async function create(name: string, cls: string): Promise<Player> {
  const conn = gateway.open({ send: () => undefined, close: () => undefined }, `10.1.0.${Object.keys(classes).indexOf(cls) + 1}`);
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
function gear(cls: string, level: number): Item[] {
  const all = data.areas.flatMap((a) => Object.entries(a.objects).map(([id, def]) => ({ key: `${a.id}:${id}`, def })));
  const usable = all.filter((o) => o.def.level <= level && !o.def.notFor.includes(cls) && o.def.wear);
  const average = (o: (typeof all)[number]): number => (o.def.weapon ? (o.def.weapon.dice[0] * (o.def.weapon.dice[1] + 1)) / 2 + (o.def.mods?.dam ?? 0) + (o.def.mods?.hit ?? 0) * 0.3 : 0);
  // Whoever stabs in the back wants a point; everybody else wants the hardest blow.
  const stabs = classSkills(game, cls).some((s) => s.def.needs === 'pierce' && s.level <= level);
  const weapons = usable.filter((o) => o.def.weapon && stabs === (o.def.weapon.kind === 'pierce')).sort((a, b) => average(b) - average(a));
  const best = new Map<string, (typeof all)[number]>();
  for (const o of usable) {
    if (o.def.type !== 'armor') continue;
    const now = best.get(o.def.wear!);
    if (!now || (o.def.armor ?? 0) > (now.def.armor ?? 0)) best.set(o.def.wear!, o);
  }
  return [weapons[0], ...best.values()].filter((o) => o !== undefined).map((o) => game.world.makeItem(o.key)!);
}

const WOLF: MobDef = { ...data.areas.find((a) => a.id === 'school')!.mobs['cellar-rat']!, name: 'um lobo de teste', label: undefined, keywords: ['lobo'], hp: undefined, gold: undefined, loot: [], flags: [] };

const attacks = (def: SkillDef): boolean => (def.target === 'enemy' || def.target === 'room') && def.effects.some((e) => e.type === 'damage' || e.type === 'daze');
const weakens = (def: SkillDef): boolean => def.target === 'enemy' && !attacks(def) && def.effects.some((e) => e.type === 'affect' && e.on === 'target' && !e.flags.includes('sleep'));
const heals = (def: SkillDef): boolean => def.effects.some((e) => e.type === 'heal') && def.target !== 'enemy';
const prepares = (def: SkillDef): boolean =>
  (def.target === 'self' || def.target === 'friend' || def.target === 'group') &&
  def.effects.some((e) => e.type === 'affect' && (e.mods || e.absorb || e.flags.includes('venom')) && !e.flags.includes('hidden') && !e.flags.includes('sneak'));
const command = (def: SkillDef): string => `${def.kind === 'spell' ? 'conjurar ' : ''}${normalize(def.name)}`;

interface Outcome {
  won: boolean;
  rounds: number;
  hp: number;
  mana: number;
}

/** One fight to the death. The character plays as a sensible player would: prepares, opens, heals when it hurts. */
function fight(p: Player, snapshot: CharData, level: number, cls: string, mobLevel: number, items: Item[]): Outcome {
  const room = game.world.rooms.get('school:yard')!;
  // Back to how the character was when the row began.
  p.rec.data = structuredClone(snapshot);
  p.rec.level = level;
  p.fighting = null;
  p.dazed = 0;
  p.wait = 0;
  p.cooldowns.clear();
  p.inventory = [];
  p.equipment = {};
  for (const item of items) p.equipment[positionsFor(item.def.wear!)[0]!] = item;
  p.data.hp = p.maxHp;
  p.data.mana = p.maxMana;
  p.data.move = p.maxMove;
  if (p.room !== room) game.world.place(p, room);
  for (const other of [...room.mobs]) room.mobs.delete(other);
  for (const other of [...room.players]) if (other !== p) game.world.place(other, game.world.rooms.get('valdoren:temple')!);
  room.items = [];
  const mob = new Mob('school:sim-wolf', { ...WOLF, level: mobLevel }, room, 999, tables);
  room.mobs.add(mob);

  const skills = classSkills(game, cls).filter((s) => s.level <= level && s.def.kind !== 'passive');
  const ready = (s: (typeof skills)[number]): boolean => !p.cooldowns.has(s.id) && p.data.mana >= (s.def.cost.mana ?? 0) && p.data.move >= (s.def.cost.move ?? 0);
  const startMana = p.maxMana;
  const deaths = p.data.deaths;

  // Before the fight: every protection and blessing the class has, one a round.
  for (const s of skills) {
    if (!prepares(s.def) || !ready(s) || (s.def.needs && !p.equipment.wield)) continue;
    game.execute(p, command(s.def));
    game.round();
  }

  let rounds = 0;
  for (; rounds < 120; rounds++) {
    if (!room.mobs.has(mob) || mob.hp <= 0 || p.data.deaths > deaths) break;
    const hurt = p.data.hp < p.maxHp * 0.45;
    const cure = hurt ? skills.filter((s) => heals(s.def) && ready(s)).at(-1) : undefined;
    const opener = !p.fighting ? skills.filter((s) => s.def.opener && attacks(s.def) && ready(s)).at(-1) : undefined;
    const curse = mob.hp > mob.maxHp * 0.5 ? skills.filter((s) => weakens(s.def) && ready(s) && !mob.affects.some((a) => a.id === s.id)).at(-1) : undefined;
    const blow = skills.filter((s) => attacks(s.def) && !s.def.opener && ready(s) && (!s.def.needs || p.equipment.wield)).at(-1);
    const pick = cure ?? opener ?? curse ?? blow;
    if (pick) game.execute(p, `${command(pick.def)}${pick.def.target === 'enemy' ? ' lobo' : ''}`);
    else if (!p.fighting) game.execute(p, 'matar lobo');
    game.round();
  }
  const won = p.data.deaths === deaths && !room.mobs.has(mob);
  const out = { won, rounds, hp: won ? p.data.hp / p.maxHp : 0, mana: startMana ? p.data.mana / startMana : 1 };
  room.mobs.delete(mob);
  p.flush();
  return out;
}

async function main(): Promise<void> {
  const pad = (s: string | number, n: number): string => String(s).padStart(n);
  say(`${FIGHTS} lutas por linha, no motor do jogo, com as perícias e magias de cada nível.`);
  say('Vitórias em %, contra criatura um nível abaixo, do mesmo nível e um acima.');
  say('"sobra" é a vida e a mana que restam depois de vencer uma criatura do mesmo nível; "abates" é quantas dessas pagam o nível.');
  say('Ainda sem o equipamento das áreas de caça (marco 6): nos níveis altos a defesa de todos está abaixo do que vai ser.\n');

  for (const cls of Object.keys(classes)) {
    if (ONLY && ONLY !== cls) continue;
    const p = await create(`Sim${cls}`, cls);
    say(`${classes[cls]!.name}`);
    say('  nív  vida  mana    -1    =   +1  rodadas  sobra: vida  mana  abates  arma');
    for (const level of [1, 2, 3, 5, 7, 10, 12, 15]) {
      // Average rolls on the way up, real dice in the fights.
      game.rng = () => 0.5;
      while (p.level < level) levelUp(game, p);
      game.rng = Math.random;
      for (const s of classSkills(game, cls)) if (s.level <= level) p.data.skills[s.id] = 85;
      p.data.affects = [];
      const snapshot = structuredClone(p.rec.data);
      const items = gear(cls, level);
      const weapon = items.find((i) => i.def.weapon);
      const cells: string[] = [];
      let rounds = 0;
      let hp = 0;
      let mana = 0;
      let maxHp = 0;
      let maxMana = 0;
      for (const diff of [-1, 0, 1]) {
        let wins = 0;
        for (let i = 0; i < FIGHTS; i++) {
          const r = fight(p, snapshot, level, cls, Math.max(1, level + diff), items);
          if (r.won) wins++;
          if (diff !== 0) continue;
          rounds += r.rounds;
          if (r.won) {
            hp += r.hp;
            mana += r.mana;
          }
        }
        if (diff === 0) {
          hp = wins ? hp / wins : 0;
          mana = wins ? mana / wins : 0;
          maxHp = p.maxHp;
          maxMana = p.maxMana;
        }
        cells.push(pad(Math.round((wins / FIGHTS) * 100), 4));
      }
      p.rec.data = structuredClone(snapshot);
      p.rec.level = level;
      const kills = Math.ceil(xpToNext(tables, level) / Math.max(1, killXp(mobXp(tables, level), level, level)));
      say(
        `  ${pad(level, 3)}  ${pad(maxHp, 4)}  ${pad(maxMana, 4)}  ${cells.join(' ')}  ${pad((rounds / FIGHTS).toFixed(1), 7)}  ${pad(`${Math.round(hp * 100)}%`, 11)}  ${pad(`${Math.round(mana * 100)}%`, 4)}  ${pad(kills, 6)}  ${weapon?.name ?? 'mãos vazias'}`,
      );
    }
    say('');
  }
  process.exit(0);
}

void main();
