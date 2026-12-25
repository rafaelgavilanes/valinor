import type { Tables } from '../data/schema';
import type { Game } from '../game';
import { g } from '../text/pt';
import { hasFlag } from '../world/affects';
import type { Player } from '../world/player';
import { chance } from './rules';

/**
 * The state of the mind, from -100 to 100, best at 0. Heavy blows, wounds, hunger, thirst and death push it down, towards
 * exhaustion; poison pushes it up, towards delirium. Food, drink and rest bring it back. Far from 0, one hits less,
 * defends less and gets skills and spells wrong more often.
 */

const LIMIT = 100;
/** From these marks on, each side has a name for it, and says it when crossed. */
const STEPS = [30, 50, 70, 90];
const DOWN = [
  { m: 'cansado', f: 'cansada', says: 'A cabeça começa a pesar.' },
  { m: 'zonzo', f: 'zonza', says: 'O cansaço turva a vista, e as mãos obedecem com atraso.' },
  { m: 'exausto', f: 'exausta', says: 'Você mal consegue pensar. DORMIR é o melhor remédio.' },
  { m: 'no fim das forças', f: 'no fim das forças', says: 'Seus olhos se fecham sozinhos!' },
];
const UP = [
  { m: 'agitado', f: 'agitada', says: 'Um calor estranho sobe pela nuca.' },
  { m: 'febril', f: 'febril', says: 'As coisas têm contornos demais. Você está com febre.' },
  { m: 'delirando', f: 'delirando', says: 'Você ouve gente que não está aqui.' },
  { m: 'fora de si', f: 'fora de si', says: 'O mundo gira, e você não sabe mais o que é chão!' },
];

function step(value: number): number {
  return STEPS.filter((s) => Math.abs(value) >= s).length;
}

function move(p: Player, to: number): void {
  const from = p.data.mind;
  const now = Math.max(-LIMIT, Math.min(LIMIT, to));
  if (now === from) return;
  p.data.mind = now;
  p.dirty = true;
  p.vitalsDirty = true;
  const at = step(now);
  if (at > (Math.sign(now) === Math.sign(from) ? step(from) : 0)) p.line('bad', (now < 0 ? DOWN : UP)[at - 1]!.says);
}

/** The head clears by `by` points. A strong body now and then clears one more. */
export function clearMind(game: Game, p: Player, by: number): void {
  const at = p.data.mind;
  if (at === 0 || by <= 0) return;
  const much = Math.min(Math.abs(at), by + (chance(game.rng, p.attr('con')) ? 1 : 0));
  move(p, at - Math.sign(at) * much);
}

/** The head gets worse by `by` points. A strong body now and then shrugs one off. */
export function troubleMind(game: Game, p: Player, by: number): void {
  const much = by - (chance(game.rng, p.attr('con')) ? 1 : 0);
  if (much > 0) move(p, p.data.mind + (p.data.mind > 0 ? much : -much));
}

/** Poison runs hot: the head goes up, whatever it was before. */
export function feverMind(p: Player): void {
  move(p, Math.max(20, p.data.mind + 4));
}

/** Points of the die the state of the mind gives a blow: two with a clear head, less and less as it clouds. */
export function mindHit(tables: Tables, p: Player): number {
  return tables.mind.hitBonus - Math.floor(Math.abs(p.data.mind) / tables.mind.perHit);
}

/** What it adds to the chance of what works by itself (dodging, a second blow), in percent. */
export function mindEdge(tables: Tables, p: Player): number {
  return tables.mind.calm - Math.abs(p.data.mind);
}

/** What the sheet calls it. */
export function mindName(p: Player): string {
  const at = step(p.data.mind);
  if (at > 0) {
    const name = (p.data.mind < 0 ? DOWN : UP)[at - 1]!;
    return g(p.gender, name.m, name.f);
  }
  return Math.abs(p.data.mind) <= 10 ? 'cabeça fria' : p.data.mind < 0 ? 'um pouco pesada' : 'um pouco quente';
}

/** Short warning for the status bar, or null when there is nothing to warn about. */
export function mindNote(p: Player): string | null {
  return step(p.data.mind) > 0 ? mindName(p) : null;
}

/** Once a minute: rest clears the head of who has eaten and drunk; whoever is past the end of its strength falls asleep. */
export function tickMind(game: Game, p: Player): void {
  const { rest } = game.data.tables.mind;
  const d = p.data;
  if (hasFlag(p, 'poison')) feverMind(p);
  else if (d.position !== 'fighting' && d.position !== 'fainted' && d.hunger > 0 && d.thirst > 0) clearMind(game, p, rest[d.position]);
  if (d.mind <= -80 && (d.position === 'standing' || d.position === 'sitting' || d.position === 'resting') && !p.fighting && chance(game.rng, -d.mind - 75)) {
    d.position = 'sleeping';
    p.line('bad', 'Suas pernas dobram, e você adormece onde está.');
    game.world.toRoom(p.room, 'player', `${p.name} cambaleia e adormece no chão.`, [p]);
    game.world.refreshEntity(p);
  }
}
