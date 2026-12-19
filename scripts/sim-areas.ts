/**
 * Balance check of the hunting grounds, on the real engine and with the creatures as the area files describe them,
 * special blows included.
 *
 * 1. Every creature against one character of each class at the creature's own level (and one below):
 *    how often the character wins and what is left of its health.
 * 2. Every chief in its own room, with whatever stands beside it, against a group: the group the chief was made
 *    for, and one character alone, who is supposed to lose.
 * 3. A rough count of the hours of play from level 1 to 15.
 *
 * Usage: npm run sim:areas [fights per row] [area]
 */
import { killXp, mobXp, xpToNext } from '../packages/server/src/engine/rules';
import { Mob } from '../packages/server/src/world/mob';
import type { Room } from '../packages/server/src/world/world';
import { act, buff, create, game, prepare, restore, type Fighter } from './sim-lib';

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
  const standing = (): Fighter[] => party.filter((f, i) => f.p.data.deaths === deaths[i] && f.p.room === room);
  for (; rounds < maxRounds; rounds++) {
    const foes = [...room.mobs].filter((m) => !m.isNpc && m.hp > 0);
    if (!foes.length || !standing().length) break;
    // Everybody on the same target: the one already being hit, the weakest first.
    const target = foes.find((m) => standing().some((f) => f.p.fighting === m)) ?? foes.sort((a, b) => a.maxHp - b.maxHp)[0]!;
    for (const f of standing()) act(f, target, standing());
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

const HUNTING = game.data.areas.filter((a) => Object.values(a.mobs).some((m) => !m.flags.includes('npc')) && a.id !== 'school');

async function creatures(): Promise<void> {
  say(`\n1. CRIATURAS — ${FIGHTS} lutas por classe, um personagem sozinho, do nível da criatura.`);
  say('   "vence" é a média das 8 classes; "pior" é a classe que mais perde; "um abaixo" é o personagem um nível abaixo da criatura.\n');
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
  say('   Grupo de quatro: guerreiro, clérigo, mago e ladrão. De dois: guerreiro e clérigo. Sozinho: guerreiro.\n');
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
      for (const diff of [-2, 0]) {
        const level = Math.max(1, Math.min(15, def.level + diff));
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

/** Hours from 1 to 15, counting the fight, the walk to the next creature and the rest to get health back. */
function pace(): void {
  say('\n3. RITMO — conta de padaria, para um personagem sozinho caçando criaturas do próprio nível.');
  say('   Cada abate custa a luta (rodadas de 2 s), 20 s de caminhada e o descanso para repor a vida perdida.');
  say('   Em grupo a experiência por abate cai, mas os abates saem mais depressa e as missões pagam a mais.\n');
  let total = 0;
  const marks: string[] = [];
  for (let level = 1; level < 15; level++) {
    const kills = Math.ceil(xpToNext(tables, level) / Math.max(1, killXp(mobXp(tables, level), level, level)));
    // From the class tables above: some 5 to 11 rounds a kill, and a tenth to a quarter of the health gone.
    const fight = (4 + level * 0.5) * 2;
    const rest = 25 + level * 4;
    const seconds = kills * (fight + 20 + rest);
    total += seconds;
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
  pace();
  process.exit(0);
}

void main();
