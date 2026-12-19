/**
 * Balance check: fights each class against creatures around its level thousands of times, with the
 * same formulas the game uses, and prints how often it wins, how long it takes and how many kills a level costs.
 * Characters are humans with the suggested attributes, average health and the best gear the data
 * files sell or drop for their level. Spells and skills are not counted yet.
 * Usage: npm run sim:combat [fights per row]
 */
import path from 'node:path';
import { loadGameData } from '../packages/server/src/data/loader';
import type { ObjectDef } from '../packages/server/src/data/schema';
import { attrBonus, hitChance, killXp, mobDamage, mobHp, mobXp, playerAttack, roll, xpToNext } from '../packages/server/src/engine/rules';

const FIGHTS = Number(process.argv[2] ?? 2000);
const { data } = loadGameData(path.resolve('data'));
const { tables, classes, races } = data;
const rng = Math.random;
const objects: ObjectDef[] = data.areas.flatMap((a) => Object.values(a.objects));

interface Fighter {
  hp: number;
  attack: number;
  defense: number;
  hit: () => number;
}

/** The character of a class at a level, with what it can buy or find by then. */
function character(clsId: string, level: number): Fighter & { weapon: string; armor: number } {
  const cls = classes[clsId]!;
  const base = tables.creation.baseAttribute;
  const attrs = { str: base, int: base, wis: base, dex: base, con: base };
  for (const [k, v] of Object.entries(cls.suggested)) attrs[k as keyof typeof attrs] += v as number;
  for (const [k, v] of Object.entries(races.human?.mods ?? {})) attrs[k as keyof typeof attrs] += v as number;

  const usable = objects.filter((o) => o.level <= level && !o.notFor.includes(clsId));
  const average = (o: ObjectDef): number => (o.weapon ? (o.weapon.dice[0] * (o.weapon.dice[1] + 1)) / 2 : 0);
  const weapon = usable.filter((o) => o.weapon).sort((a, b) => average(b) - average(a))[0];
  const bySlot = new Map<string, number>();
  for (const o of usable) if (o.type === 'armor' && o.wear) bySlot.set(o.wear, Math.max(bySlot.get(o.wear) ?? 0, o.armor ?? 0));
  const armor = [...bySlot.values()].reduce((a, b) => a + b, 0);

  const perLevel = (cls.hp[0] + cls.hp[1]) / 2 + attrBonus(attrs.con);
  const dice = weapon?.weapon?.dice ?? tables.combat.bareHands;
  return {
    hp: Math.round(tables.creation.startHp + Math.max(1, perLevel) * (level - 1)),
    attack: playerAttack(cls, level, attrs, weapon?.weapon?.kind === 'pierce'),
    defense: armor + attrBonus(attrs.dex),
    hit: () => Math.max(1, roll(rng, dice[0], dice[1]) + attrBonus(attrs.str)),
    weapon: weapon?.name ?? 'mãos vazias',
    armor,
  };
}

function creature(level: number): Fighter {
  const [n, sides, bonus] = mobDamage(tables, level);
  return { hp: mobHp(tables, level), attack: level + 1, defense: level + 2, hit: () => Math.max(1, roll(rng, n, sides) + bonus) };
}

/** One fight to the death, the character striking first. */
function fight(a: Fighter, b: Fighter): { won: boolean; rounds: number; left: number } {
  let ha = a.hp;
  let hb = b.hp;
  const pa = hitChance(tables, a.attack, b.defense);
  const pb = hitChance(tables, b.attack, a.defense);
  for (let rounds = 1; ; rounds++) {
    if (rng() * 100 < pa) hb -= a.hit();
    if (hb <= 0) return { won: true, rounds, left: ha / a.hp };
    if (rng() * 100 < pb) ha -= b.hit();
    if (ha <= 0) return { won: false, rounds, left: 0 };
  }
}

const pad = (s: string | number, n: number): string => String(s).padStart(n);
console.log(`${FIGHTS} lutas por linha. Vitórias em %, contra criatura um nível abaixo, do mesmo nível e um acima.`);
console.log('"sobra" é a vida que resta depois de vencer uma criatura do mesmo nível; "abates" é quantas dessas pagam o nível.');
console.log('Ainda sem magias e perícias (marco 4) e sem o equipamento das áreas de caça (marco 6): do nível 5 em diante a conta só fecha com eles.\n');

for (const clsId of Object.keys(classes)) {
  console.log(`${classes[clsId]!.name}`);
  console.log(`  nív  vida  atq  def   -1    =   +1  rodadas  sobra  abates  arma`);
  for (const level of [1, 2, 3, 5, 7, 10, 12, 15]) {
    const pc = character(clsId, level);
    const cells: string[] = [];
    let rounds = 0;
    let left = 0;
    for (const diff of [-1, 0, 1]) {
      const mobLevel = Math.max(1, level + diff);
      let wins = 0;
      for (let i = 0; i < FIGHTS; i++) {
        const r = fight(pc, creature(mobLevel));
        if (r.won) wins++;
        if (diff === 0) {
          rounds += r.rounds;
          if (r.won) left += r.left;
        }
      }
      if (diff === 0) left = wins ? left / wins : 0;
      cells.push(pad(Math.round((wins / FIGHTS) * 100), 4));
    }
    const kills = Math.ceil(xpToNext(tables, level) / Math.max(1, killXp(mobXp(tables, level), level, level)));
    console.log(
      `  ${pad(level, 3)}  ${pad(pc.hp, 4)}  ${pad(pc.attack, 3)}  ${pad(pc.defense, 3)}  ${cells.join(' ')}  ${pad((rounds / FIGHTS).toFixed(1), 7)}  ${pad(`${Math.round(left * 100)}%`, 5)}  ${pad(kills, 6)}  ${pc.weapon}`,
    );
  }
  console.log('');
}
