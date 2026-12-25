import type { NeedLevel, Tables } from '../data/schema';
import type { Game } from '../game';
import { g } from '../text/pt';
import type { Player } from '../world/player';
import { hurt } from './combat';
import { isFainted } from './faint';
import { clearMind, troubleMind } from './mind';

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
  return level.warn === true || level.regen < 1 || !!level.drain;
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
  if (level.drain) out.push(`perde ${level.drain} de vida por minuto, até matar`);
  return out.length ? out.join(' · ') : 'sem efeito';
}

/** Eating and drinking also clear the head a little. */
export function feed(game: Game, p: Player, need: Need, amount: number): void {
  const max = game.data.tables.needs.max;
  clearMind(game, p, 2);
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
    if (!level.drain || isFainted(p)) continue;
    if (at === before && level.each) p.line('bad', level.each);
    troubleMind(game, p, 1);
    hurt(game, p, level.drain, null, true);
  }
  p.dirty = true;
  p.vitalsDirty = true;
}
