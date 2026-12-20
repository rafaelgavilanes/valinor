import type { NeedLevel, Tables } from '../data/schema';
import type { Game } from '../game';
import { g } from '../text/pt';
import type { Player } from '../world/player';

export type Need = 'hunger' | 'thirst';
export const NEEDS: readonly Need[] = ['hunger', 'thirst'];

/** What each one is called on the sheet, and what its level weighs on. */
export const NEED_LABEL: Record<Need, string> = { hunger: 'Fome', thirst: 'Sede' };
const RECOVERS: Record<Need, [what: string, plural: boolean]> = { hunger: ['vida', false], thirst: ['mana e movimento', true] };

/** The level a counter is at: the first of the list, from the best, that it still reaches. */
export function needIndex(tables: Tables, need: Need, value: number): number {
  const levels = tables.needs[need];
  const at = levels.findIndex((level) => value >= level.from);
  return at < 0 ? levels.length - 1 : at;
}

export function needLevel(game: Game, p: Player, need: Need): NeedLevel {
  const tables = game.data.tables;
  return tables.needs[need][needIndex(tables, need, p.data[need])]!;
}

export function needName(p: Player, level: NeedLevel): string {
  return g(p.gender, level.name, level.nameF ?? level.name);
}

/** A level worth a warning on the screen: anything that slows the character down or hurts. */
export function isWarning(level: NeedLevel): boolean {
  return level.regen < 1 || !!level.drain;
}

/** What a level does, in words, for the sheet and the help. */
export function needEffect(need: Need, level: NeedLevel): string {
  const [what, plural] = RECOVERS[need];
  const back = plural ? 'voltam' : 'volta';
  const out: string[] = [];
  const pct = Math.round(Math.abs(level.regen - 1) * 100);
  if (level.regen <= 0) out.push(`${what} não ${back}`);
  else if (level.regen === 0.5) out.push(`${what} ${back} pela metade`);
  else if (level.regen < 1) out.push(`${what} ${back} ${pct}% mais devagar`);
  else if (level.regen > 1) out.push(`${what} ${back} ${pct}% mais rápido`);
  if (level.hit) out.push(`ataque ${level.hit > 0 ? '+' : '−'}${Math.abs(level.hit)}`);
  if (level.armor) out.push(`defesa ${level.armor > 0 ? '+' : '−'}${Math.abs(level.armor)}`);
  if (level.drain) out.push(`perde ${Math.round(level.drain * 100)}% da vida por minuto`);
  return out.length ? out.join(' · ') : 'sem efeito';
}

/** What the two levels add to attack and to defence. */
export function needMod(game: Game, p: Player, stat: 'hit' | 'armor'): number {
  return NEEDS.reduce((sum, need) => sum + (needLevel(game, p, need)[stat] ?? 0), 0);
}

/** Eating and drinking start from empty: nobody has to pay back the time spent starving. */
export function feed(game: Game, p: Player, need: Need, amount: number): void {
  const max = game.data.tables.needs.max;
  p.data[need] = Math.min(max, Math.max(0, p.data[need]) + amount);
  p.dirty = true;
  p.vitalsDirty = true;
}

/** Once a minute: both counters fall, a worse level announces itself, and the last ones take life. */
export function tickNeeds(game: Game, p: Player): void {
  const tables = game.data.tables;
  for (const need of NEEDS) {
    const before = needIndex(tables, need, p.data[need]);
    p.data[need] = Math.max(tables.needs.floor, p.data[need] - 1);
    const at = needIndex(tables, need, p.data[need]);
    const level = tables.needs[need][at]!;
    if (at > before && level.enter) p.line(isWarning(level) && (level.drain || level.regen <= 0.5) ? 'bad' : 'plain', level.enter);
    if (level.drain && p.data.hp > 1) {
      // It wears the character down to the last point of life and stops there: nobody dies of hunger alone.
      p.data.hp = Math.max(1, p.data.hp - Math.max(1, Math.round(p.maxHp * level.drain)));
      if (at === before && level.each) p.line('bad', level.each);
      game.world.refreshEntity(p);
    }
  }
  p.dirty = true;
  p.vitalsDirty = true;
}
