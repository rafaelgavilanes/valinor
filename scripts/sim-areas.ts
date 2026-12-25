/**
 * Balance check of the hunting grounds, on the real engine and with the creatures as the area files describe them,
 * special blows included.
 *
 * 1. Every creature against one character of each class at the creature's own level (and one below):
 *    how often the character wins and what is left of its health.
 * 2. Every chief in its own room, with whatever stands beside it, against a group: the group the chief was made
 *    for, and one character alone, who is supposed to lose.
 * 3. The fullest rooms of each area, all at once, against one warrior and against four.
 * 4. A rough count of the hours of play from level 1 to 15, from the fights measured in part 1.
 *
 * Usage: npm run sim:areas [fights per row] [area]
 */
import { killXp, mobXp, xpToNext } from '../packages/server/src/engine/rules';
import { Mob } from '../packages/server/src/world/mob';
import type { Room } from '../packages/server/src/world/world';
import { buff, create, game, prepare, restore, turn, up, type Fighter } from './sim-lib';

const FIGHTS = Number(process.argv[2] ?? 60);
const ONLY = process.argv[3];
const { tables, classes } = game.data;
const say = console.log;
const pad = (s: string | number, n: number): string => String(s).padStart(n);
const CLASSES = Object.keys(classes);
const temple = game.world.rooms.get('valdoren:temple')!;
const yard = game.world.rooms.get('school:yard')!;

/** One character of each class, reused from row to row. */
const cast = new Map<string, Awaited<ReturnType<typeof create>>[]>();
async function hero(cls: string) {
  const list = cast.get(cls) ?? [];
  cast.set(cls, list);
  if (!list.length) list.push(await create(`Sim${cls}`, cls));
  return list[0]!;
}

function clearRoom(room: Room): void {
  for (const m of [...room.mobs]) room.mobs.delete(m);
  for (const other of [...room.players]) game.world.place(other, temple);
  room.items = [];
}

/** A fight in `room` between a party and the creatures put there. Returns who won and how it ended. */
function battle(party: Fighter[], room: Room, mobs: Mob[], maxRounds: number): { won: boolean; rounds: number; alive: number; hp: number } {
  const lit = room.def;
  // The simulator carries no torch: the room is lit for the time of the fight.
  room.def = { ...room.def, dark: false, safe: false };
  for (const f of party) {
    restore(f);
    f.p.group = null;
    f.p.following = null;
    game.world.place(f.p, room);
  }
  const deaths = party.map((f) => f.p.data.deaths);
  const [leader, ...rest] = party;
  for (const f of rest) game.execute(f.p, `seguir ${leader!.p.name}`);
  if (rest.length) game.execute(leader!.p, 'agrupar tudo');
  for (const f of party) buff(f);
  for (const m of mobs) room.mobs.add(m);
  let rounds = 0;
  const standing = (): Fighter[] => party.filter((f, i) => f.p.data.deaths === deaths[i] && up(f.p) && f.p.room === room);
  for (; rounds < maxRounds; rounds++) {
    const foes = [...room.mobs].filter((m) => !m.isNpc && m.hp > 0);
    if (!foes.length || !standing().length) break;
    // Everybody on the same target: the one already being hit, the weakest first.
    const target = foes.find((m) => standing().some((f) => f.p.fighting === m)) ?? foes.sort((a, b) => a.maxHp - b.maxHp)[0]!;
    for (const f of standing()) turn(f, target, standing());
    game.round();
  }
  const left = standing();
  const won = left.length > 0 && ![...room.mobs].some((m) => !m.isNpc);
  const out = { won, rounds, alive: left.length, hp: left.length ? left.reduce((sum, f) => sum + f.p.hp / f.p.maxHp, 0) / left.length : 0 };
  clearRoom(room);
  for (const f of party) {
    f.p.group = null;
    f.p.following = null;
    f.p.flush();
  }
  room.def = lit;
  return out;
}

/** What the fights of part 1 cost, by creature level: rounds and share of the health gone, summed over the rows. */
const measured = new Map<number, { rounds: number; lost: number; rows: number }>();

const HUNTING = game.data.areas.filter((a) => Object.values(a.mobs).some((m) => !m.flags.includes('npc')) && a.id !== 'school');

async function creatures(): Promise<void> {
  say(`\n1. CRIATURAS — ${FIGHTS} lutas por classe, um personagem sozinho, do nível da criatura.`);
  say(`   "vence" é a média das ${CLASSES.length} classes; "pior" é a classe que mais perde; "um abaixo" é o personagem um nível abaixo da criatura.\n`);
  for (const area of HUNTING) {
    if (ONLY && ONLY !== area.id) continue;
    say(`${area.name}`);
    say('  nív  criatura                        vence   pior classe      sobra  rodadas  um abaixo  golpes próprios');
    const mobs = Object.entries(area.mobs)
      .filter(([, def]) => !def.flags.includes('npc') && !def.flags.includes('boss'))
      .sort((a, b) => a[1].level - b[1].level);
    for (const [id, def] of mobs) {
      const rows: Array<{ cls: string; wins: number; hp: number; rounds: number; under: number }> = [];
      for (const cls of CLASSES) {
        const p = await hero(cls);
        const row = { cls, wins: 0, hp: 0, rounds: 0, under: 0 };
        for (const [diff, key] of [[0, 'wins'], [-1, 'under']] as const) {
          const level = Math.max(1, Math.min(15, def.level + diff));
          const f = prepare(p, cls, level);
          for (let i = 0; i < FIGHTS; i++) {
            const r = battle([f], yard, [new Mob(`${area.id}:${id}`, def, yard, -1, tables)], 150);
            if (r.won) row[key]++;
            if (diff === 0) {
              row.rounds += r.rounds;
              if (r.won) row.hp += r.hp;
            }
          }
        }
        rows.push(row);
      }
      const wins = rows.reduce((s, r) => s + r.wins, 0) / (rows.length * FIGHTS);
      const under = rows.reduce((s, r) => s + r.under, 0) / (rows.length * FIGHTS);
      const worst = [...rows].sort((a, b) => a.wins - b.wins)[0]!;
      const won = rows.reduce((s, r) => s + r.wins, 0);
      const hp = won ? rows.reduce((s, r) => s + r.hp, 0) / won : 0;
      const rounds = rows.reduce((s, r) => s + r.rounds, 0) / (rows.length * FIGHTS);
      const m = measured.get(def.level) ?? { rounds: 0, lost: 0, rows: 0 };
      measured.set(def.level, { rounds: m.rounds + rounds, lost: m.lost + (1 - hp), rows: m.rows + 1 });
      say(
        `  ${pad(def.level, 3)}  ${def.name.padEnd(30).slice(0, 30)}  ${pad(Math.round(wins * 100), 4)}%   ${`${classes[worst.cls]!.name} ${Math.round((worst.wins / FIGHTS) * 100)}%`.padEnd(15)}  ${pad(Math.round(hp * 100), 4)}%  ${pad(rounds.toFixed(1), 7)}  ${pad(Math.round(under * 100), 8)}%  ${def.attacks.map((a) => a.name).join(', ')}`,
      );
    }
    say('');
  }
}

/** The room a chief is born in, with whoever the resets put beside it. */
function court(areaId: string, bossId: string): { room: Room; make: () => Mob[] } | null {
  const area = game.data.areas.find((a) => a.id === areaId)!;
  const home = area.resets.find((r) => 'mob' in r && r.mob === bossId);
  if (!home) return null;
  const room = game.world.rooms.get(`${areaId}:${home.room}`)!;
  const make = (): Mob[] =>
    area.resets.flatMap((r, index) => ('mob' in r && r.room === home.room && !area.mobs[r.mob]!.flags.includes('npc') ? Array.from({ length: r.max }, () => new Mob(`${areaId}:${r.mob}`, area.mobs[r.mob]!, room, index, tables)) : []));
  return { room, make };
}

async function chiefs(): Promise<void> {
  const fights = Math.max(10, Math.round(FIGHTS / 2));
  say(`\n2. CHEFES — ${fights} lutas por linha, na sala do chefe, com quem os resets põem ao lado dele.`);
  say('   Grupo de quatro: guerreiro, clérigo, mago e ladino. De dois: guerreiro e clérigo. Sozinho: guerreiro.\n');
  say('  chefe                              nív  grupo            vence  sobram  vida  rodadas');
  const parties: Array<[string, string[]]> = [
    ['sozinho', ['warrior']],
    ['dois', ['warrior', 'cleric']],
    ['quatro', ['warrior', 'cleric', 'mage', 'thief']],
  ];
  for (const area of HUNTING) {
    if (ONLY && ONLY !== area.id) continue;
    for (const [id, def] of Object.entries(area.mobs)) {
      if (!def.flags.includes('boss') || def.flags.includes('npc')) continue;
      const place = court(area.id, id);
      if (!place) continue;
      const top = Math.min(15, def.level);
      for (const level of [Math.max(1, top - 2), top]) {
        for (const [label, list] of parties) {
          const party: Fighter[] = [];
          for (const cls of list) party.push(prepare(await hero(cls), cls, level));
          let wins = 0;
          let alive = 0;
          let hp = 0;
          let rounds = 0;
          for (let i = 0; i < fights; i++) {
            clearRoom(place.room);
            const r = battle(party, place.room, place.make(), 400);
            rounds += r.rounds;
            if (!r.won) continue;
            wins++;
            alive += r.alive;
            hp += r.hp;
          }
          say(
            `  ${def.name.padEnd(33).slice(0, 33)}  ${pad(def.level, 3)}  ${`${label}, nível ${level}`.padEnd(15)}  ${pad(Math.round((wins / fights) * 100), 4)}%  ${pad(wins ? (alive / wins).toFixed(1) : '-', 6)}  ${pad(wins ? `${Math.round((hp / wins) * 100)}%` : '-', 4)}  ${pad((rounds / fights).toFixed(0), 7)}`,
          );
        }
      }
      game.world.resetArea(area.id);
    }
  }
}

/** The fullest rooms of each area: everything the resets put there at once, against one warrior and against four. */
async function packs(): Promise<void> {
  const fights = Math.max(10, Math.round(FIGHTS / 2));
  say(`\n3. BANDOS — ${fights} lutas por linha. As três salas mais cheias de cada área, com tudo o que os resets põem nelas de uma vez.\n`);
  say('  sala                           criaturas (níveis)        grupo             vence  sobram  vida  rodadas');
  for (const area of HUNTING) {
    if (ONLY && ONLY !== area.id) continue;
    const rooms = new Map<string, Array<{ id: string; index: number }>>();
    area.resets.forEach((r, index) => {
      if (!('mob' in r)) return;
      const def = area.mobs[r.mob]!;
      if (def.flags.includes('npc') || def.flags.includes('boss')) return;
      const list = rooms.get(r.room) ?? [];
      rooms.set(r.room, list);
      for (let i = 0; i < r.max; i++) list.push({ id: r.mob, index });
    });
    const weight = (list: Array<{ id: string }>): number => list.reduce((sum, m) => sum + area.mobs[m.id]!.level, 0);
    const fullest = [...rooms.entries()]
      .filter(([room, list]) => list.length > 1 && !area.resets.some((r) => 'mob' in r && r.room === room && area.mobs[r.mob]!.flags.includes('boss')))
      .sort((a, b) => weight(b[1]) - weight(a[1]))
      .slice(0, 3);
    for (const [roomId, list] of fullest) {
      const room = game.world.rooms.get(`${area.id}:${roomId}`)!;
      const levels = list.map((m) => area.mobs[m.id]!.level);
      const level = Math.min(15, Math.round(levels.reduce((a, b) => a + b, 0) / levels.length));
      for (const [label, cast] of [['sozinho', ['warrior']], ['quatro', ['warrior', 'cleric', 'mage', 'thief']]] as Array<[string, string[]]>) {
        const party: Fighter[] = [];
        for (const cls of cast) party.push(prepare(await hero(cls), cls, level));
        let wins = 0;
        let alive = 0;
        let hp = 0;
        let rounds = 0;
        for (let i = 0; i < fights; i++) {
          clearRoom(room);
          const r = battle(party, room, list.map((m) => new Mob(`${area.id}:${m.id}`, area.mobs[m.id]!, room, m.index, tables)), 300);
          rounds += r.rounds;
          if (!r.won) continue;
          wins++;
          alive += r.alive;
          hp += r.hp;
        }
        say(
          `  ${room.def.name.padEnd(29).slice(0, 29)}  ${`${list.length} (${levels.join(', ')})`.padEnd(24).slice(0, 24)}  ${`${label}, nível ${level}`.padEnd(16)}  ${pad(Math.round((wins / fights) * 100), 4)}%  ${pad(wins ? (alive / wins).toFixed(1) : '-', 6)}  ${pad(wins ? `${Math.round((hp / wins) * 100)}%` : '-', 4)}  ${pad(Math.round(rounds / fights), 7)}`,
        );
      }
    }
    game.world.resetArea(area.id);
  }
}

/** Hours from 1 to 15, counting the fight, the walk to the next creature and the rest to get health back. */
function pace(): void {
  say('\n4. RITMO — conta de padaria, para um personagem sozinho, bem equipado, caçando criaturas do próprio nível.');
  say('   Cada abate custa a luta medida acima (rodadas de 3 s), 25 s de caminhada e o descanso para repor a vida perdida.');
  say('   Fica de fora o que não é caça: missões, compras, mortes, conversa. Em grupo cada um recebe pelos próprios golpes,');
  say('   mas o grupo derruba criaturas mais altas, que valem mais, e os chefes.\n');
  // Levels nobody fought in this run borrow the numbers of the nearest level that was fought.
  const near = (level: number): { rounds: number; lost: number; life: number } => {
    const known = [...measured.keys()].sort((a, b) => Math.abs(a - level) - Math.abs(b - level))[0];
    const m = known === undefined ? null : measured.get(known)!;
    const life = tables.creation.startHp + 9 * (level - 1);
    return m ? { rounds: m.rounds / m.rows, lost: m.lost / m.rows, life } : { rounds: 4 + level * 0.3, lost: 0.12, life };
  };
  let total = 0;
  const marks: string[] = [];
  for (let level = 1; level < 15; level++) {
    const kills = Math.ceil(xpToNext(tables, level) / Math.max(1, killXp(mobXp(tables, level), level, level)));
    const { rounds, lost } = near(level);
    const busy = rounds * 3 + 25;
    // Health comes back on its own while walking and fighting; what is still missing is rested away.
    const life = near(level).life;
    const perTick = Math.min(tables.regen.base, level) / life;
    const missing = Math.max(0, lost - (perTick * busy) / 60);
    const rest = (missing / (perTick + (12 * tables.regen.hp.resting) / life)) * 60;
    total += kills * (busy + rest);
    if ([5, 10, 14].includes(level)) marks.push(`nível ${level + 1} com ${(total / 3600).toFixed(1)} h`);
  }
  say(`   ${marks.join(' · ')}. As missões da fase 1 pagam cerca de ${questXp()} de experiência a mais.`);
}

function questXp(): number {
  return game.data.areas.reduce((sum, a) => sum + Object.values(a.quests).reduce((s, q) => s + q.reward.xp, 0), 0);
}

async function main(): Promise<void> {
  say(`Equilíbrio das áreas de caça, no motor do jogo. Personagens humanos, com as perícias do nível a 85% e o melhor equipamento que os arquivos dão.`);
  await creatures();
  await chiefs();
  await packs();
  pace();
  process.exit(0);
}

void main();
