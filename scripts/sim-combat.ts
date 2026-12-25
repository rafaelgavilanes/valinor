/**
 * Balance check: each class fights creatures around its level many times, on the real engine, using
 * the skills and spells it has by then, and the table shows how often it wins, how long it takes,
 * what is left of its health and mana and how many kills a level costs.
 * Characters are humans with the suggested attributes, average health, every skill of their level
 * at 85% (SIM_KNOWN=n changes it; 0 leaves what the master alone teaches) and the best gear the data files sell or drop for that level.
 * Usage: npm run sim:combat [fights per row] [class]
 */
import type { MobDef } from '../packages/server/src/data/schema';
import { killXp, mobXp, xpToNext } from '../packages/server/src/engine/rules';
import { Mob } from '../packages/server/src/world/mob';
import { buff, create, game, prepare, restore, turn, up, type Fighter } from './sim-lib';

const FIGHTS = Number(process.argv[2] ?? 300);
const ONLY = process.argv[3];
const { tables, classes } = game.data;
const say = console.log;

const WOLF: MobDef = { ...game.data.areas.find((a) => a.id === 'school')!.mobs['cellar-rat']!, name: 'um lobo de teste', label: undefined, keywords: ['lobo'], hp: undefined, gold: undefined, loot: [], flags: [] };

interface Outcome {
  won: boolean;
  rounds: number;
  hp: number;
  mana: number;
}

/** One fight to the death. The character plays as a sensible player would: prepares, opens, heals when it hurts. */
function fight(f: Fighter, mobLevel: number): Outcome {
  const { p } = f;
  const room = game.world.rooms.get('school:yard')!;
  restore(f);
  if (p.room !== room) game.world.place(p, room);
  for (const other of [...room.mobs]) room.mobs.delete(other);
  for (const other of [...room.players]) if (other !== p) game.world.place(other, game.world.rooms.get('valdoren:temple')!);
  room.items = [];
  const mob = new Mob('school:sim-wolf', { ...WOLF, level: mobLevel }, room, 999, tables);
  room.mobs.add(mob);
  const startMana = p.maxMana;
  const deaths = p.data.deaths;
  buff(f);
  let rounds = 0;
  for (; rounds < 120; rounds++) {
    if (!room.mobs.has(mob) || mob.hp <= 0 || p.data.deaths > deaths || !up(p)) break;
    turn(f, mob);
    game.round();
  }
  const won = p.data.deaths === deaths && up(p) && !room.mobs.has(mob);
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
  say('O equipamento é o melhor que as lojas e as áreas de caça dão a cada nível.\n');

  for (const cls of Object.keys(classes)) {
    if (ONLY && ONLY !== cls) continue;
    const p = await create(`Sim${cls}`, cls);
    say(`${classes[cls]!.name}`);
    say('  nív  vida  mana    -1    =   +1  rodadas  sobra: vida  mana  abates  arma');
    for (const level of [1, 2, 3, 5, 7, 10, 12, 15]) {
      const f = prepare(p, cls, level);
      const { snapshot, items } = f;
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
          const r = fight(f, Math.max(1, level + diff));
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
