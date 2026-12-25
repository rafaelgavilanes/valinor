import type { TextSpan } from '@aurinor/shared';
import { ATTRS, type Attr, type Attrs, type GameData, type Tables } from '../data/schema';
import type { Game } from '../game';
import { span } from '../text/rich';
import { EQUIP_POSITIONS, positionsFor, type EquipPos, type Item } from '../world/item';
import type { Player } from '../world/player';
import { attackOf, blowOf, defenseOf } from './combat';
import { carryLimit, hitChance, mobAttack, mobDefense, proficiencyBonus } from './rules';

export const ATTR_NAME: Record<Attr, string> = {
  str: 'Força',
  int: 'Inteligência',
  wis: 'Sabedoria',
  dex: 'Destreza',
  con: 'Constituição',
};

/** The attributes as the sheet lists them: body first, then mind. */
export const SHEET_ORDER: readonly Attr[] = ['str', 'dex', 'con', 'int', 'wis'];

/** The attribute a class draws its mana from: Wisdom for those who pray, Intelligence for everybody else. */
export function mentalAttr(data: GameData, cls: string): 'int' | 'wis' {
  return data.classes[cls]?.primary === 'wis' ? 'wis' : 'int';
}

/** The skills and spells of a class that hit harder with an attribute, by name. */
export function skillsOn(data: GameData, cls: string, a: Attr): string[] {
  return Object.values(data.skills)
    .filter((s) => s.classes[cls] !== undefined && s.effects.some((e) => e.type === 'damage' && e.attr === a))
    .sort((x, y) => x.classes[cls]! - y.classes[cls]!)
    .map((s) => s.name);
}

/**
 * What an attribute is good for, to a character of a class, in a few words each and the most important first.
 * The sheet shows the first; the creation screen shows them all.
 */
export function attrUses(data: GameData, cls: string, a: Attr): string[] {
  const casts = Object.values(data.skills).some((s) => s.kind === 'spell' && s.classes[cls] !== undefined);
  const mana = casts && mentalAttr(data, cls) === a ? ['mana por nível'] : [];
  const skills = skillsOn(data, cls, a).length ? [casts && (a === 'int' || a === 'wis') ? 'dano das magias' : 'dano das perícias'] : [];
  switch (a) {
    case 'str':
      return ['ataque e dano', ...skills, 'peso que carrega'];
    case 'dex':
      return ['defesa e fuga', 'ataque e dano com arma perfurante', ...skills, 'movimento'];
    case 'con':
      return ['vida por nível', 'vida que volta no descanso'];
    case 'int':
      return [...mana, ...skills, 'quanto você aprende'];
    case 'wis':
      return [...mana, ...skills, 'práticas por nível'];
  }
}

/** What a character fights and lives with, counting what is worn and every effect in force. */
export interface Numbers {
  attrs: Attrs;
  attack: number;
  defense: number;
  /** The least and the most a plain blow takes. */
  damage: [number, number];
  hp: number;
  mana: number;
  move: number;
  carry: number;
}

export function numbersOf(game: Game, p: Player): Numbers {
  const { dice, bonus } = blowOf(game, p);
  return {
    attrs: Object.fromEntries(ATTRS.map((a) => [a, p.attr(a)])) as Attrs,
    attack: attackOf(game, p),
    defense: defenseOf(game, p),
    damage: [Math.max(1, dice[0] + bonus), Math.max(1, dice[0] * dice[1] + bonus)],
    hp: p.maxHp,
    mana: p.maxMana,
    move: p.maxMove,
    carry: carryLimit(game.data.tables, p.attr('str')),
  };
}

/** Attack and defense put in terms of a fight: blows in a hundred that land, against a creature of the given level. */
export function odds(game: Game, n: Pick<Numbers, 'attack' | 'defense'>, level: number): { hit: number; hurt: number } {
  const t = game.data.tables;
  return { hit: hitChance(t, n.attack, mobDefense(level)), hurt: hitChance(t, mobAttack(t, level), n.defense) };
}

/** "+2", "−1", "+1,5": a difference as the screen writes it. */
export function signed(n: number): string {
  return `${n < 0 ? '−' : '+'}${String(Math.abs(n)).replace('.', ',')}`;
}

export function damageText(d: [number, number]): string {
  return d[0] === d[1] ? String(d[0]) : `${d[0]} a ${d[1]}`;
}

type Plain = 'attack' | 'defense' | 'hp' | 'mana' | 'move' | 'carry';

const LABEL: Record<Plain, string> = { attack: 'Ataque', defense: 'Defesa', hp: 'Vida máxima', mana: 'Mana máxima', move: 'Movimento máximo', carry: 'Carga máxima' };
const SHORT: Record<Plain, string> = { attack: 'ataque', defense: 'defesa', hp: 'vida', mana: 'mana', move: 'movimento', carry: 'carga' };

/** Every number that differs between two readings: its name, the difference and how each side reads. */
function differences(a: Numbers, b: Numbers): Array<{ label: string; short: string; by: number; from: string; to: string }> {
  const out: Array<{ label: string; short: string; by: number; from: string; to: string }> = [];
  const plain = (k: Plain): void => {
    if (a[k] !== b[k]) out.push({ label: LABEL[k], short: SHORT[k], by: b[k] - a[k], from: String(a[k]), to: String(b[k]) });
  };
  plain('attack');
  plain('defense');
  if (a.damage[0] !== b.damage[0] || a.damage[1] !== b.damage[1]) {
    // A blow is judged by its middle: 1d6 against 1d4 is one point more, on average.
    out.push({ label: 'Dano', short: 'dano', by: (b.damage[0] + b.damage[1] - a.damage[0] - a.damage[1]) / 2, from: damageText(a.damage), to: damageText(b.damage) });
  }
  plain('hp');
  plain('mana');
  plain('move');
  for (const k of ATTRS) if (a.attrs[k] !== b.attrs[k]) out.push({ label: ATTR_NAME[k], short: ATTR_NAME[k], by: b.attrs[k] - a.attrs[k], from: String(a.attrs[k]), to: String(b.attrs[k]) });
  plain('carry');
  return out;
}

/** Whether a change leaves the character better off, worse off, some of each, or the same. */
export function verdict(before: Numbers, after: Numbers): 'better' | 'worse' | 'mixed' | 'same' {
  const all = differences(before, after).filter((d) => d.short !== 'carga');
  const up = all.some((d) => d.by > 0);
  const down = all.some((d) => d.by < 0);
  return up && down ? 'mixed' : up ? 'better' : down ? 'worse' : 'same';
}

/** What changed between two readings, as pieces of one line: "Defesa 1 → 2 · Vida máxima 20 → 25". Empty when nothing did. */
export function changeSpans(before: Numbers, after: Numbers): TextSpan[] {
  const out: TextSpan[] = [];
  for (const d of differences(before, after)) {
    if (out.length) out.push(span('dim', ' · '));
    out.push(span('label', `${d.label} `), span('dim', `${d.from} → `), span(d.by > 0 ? 'good' : 'bad', d.to));
  }
  return out;
}

/** The same change, short enough for the end of a shop line: "defesa +1, vida +5". */
export function changeTag(before: Numbers, after: Numbers): TextSpan[] {
  const out: TextSpan[] = [];
  // The load follows Strength, which is already in the list.
  for (const d of differences(before, after).filter((x) => x.short !== 'carga')) {
    if (out.length) out.push(span('dim', ', '));
    out.push(span(d.by > 0 ? 'good' : 'bad', `${d.short} ${signed(d.by)}`));
  }
  return out;
}

/** What a change of attack or of defense means in a fight with a creature of the character's own level. */
export function oddsLines(game: Game, level: number, before: Numbers, after: Numbers): string[] {
  const was = odds(game, before, level);
  const now = odds(game, after, level);
  const out: string[] = [];
  if (was.hit !== now.hit) out.push(`Numa criatura do seu nível, você passa a acertar ${now.hit}% dos golpes. Eram ${was.hit}%.`);
  if (was.hurt !== now.hurt) out.push(`Uma criatura do seu nível passa a acertar ${now.hurt}% dos golpes em você. Eram ${was.hurt}%.`);
  return out;
}

/** The ladder of a proficiency in words: "sem aula −2, com a aula +0, 75% dá +1, 100% dá +2". */
export function proficiencyScale(tables: Tables): string {
  const steps = [`sem aula ${signed(proficiencyBonus(tables, 0))}`, `com a aula ${signed(proficiencyBonus(tables, 1))}`];
  for (let known = 2; known <= 100; known++) {
    const bonus = proficiencyBonus(tables, known);
    if (bonus !== proficiencyBonus(tables, known - 1)) steps.push(`${known}% dá ${signed(bonus)}`);
  }
  return steps.join(', ');
}

/** Why the character cannot put this on, or null when it can. */
export function whyNotWear(p: Player, item: Item): string | null {
  if (p.level < item.def.level) return `${item.Name} pede nível ${item.def.level}. Você está no ${p.level}.`;
  if (item.def.notFor.includes(p.rec.cls)) return `Gente da sua classe não sabe usar ${item.name}.`;
  return null;
}

/** The place a piece would go to: a free one first, and otherwise the first, whose piece goes back to the bag. */
export function placeFor(p: Player, item: Item): EquipPos | null {
  if (!item.def.wear) return null;
  const places = positionsFor(item.def.wear);
  return places.find((x) => !p.equipment[x]) ?? places[0]!;
}

/**
 * The character's numbers without a piece and with it. For a piece in use, "without" is taking it off;
 * for any other, "without" is the character as it stands, with whatever the piece would take the place of.
 */
export function tryOn(game: Game, p: Player, item: Item): { without: Numbers; with: Numbers; replaces?: Item; worn: boolean; pos: EquipPos } | null {
  const wornAt = EQUIP_POSITIONS.find((pos) => p.equipment[pos] === item);
  const pos = wornAt ?? placeFor(p, item);
  if (!pos) return null;
  const now = numbersOf(game, p);
  const there = p.equipment[pos];
  // The numbers are read with the piece moved for a moment and put back: nothing else sees it.
  if (wornAt) delete p.equipment[pos];
  else p.equipment[pos] = item;
  const other = numbersOf(game, p);
  if (there) p.equipment[pos] = there;
  else delete p.equipment[pos];
  return wornAt ? { without: other, with: now, worn: true, pos } : { without: now, with: other, replaces: there, worn: false, pos };
}
