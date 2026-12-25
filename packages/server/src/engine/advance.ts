import type { Game } from '../game';
import type { Player } from '../world/player';
import { attrGives, between, xpToNext } from './rules';

/** Gives experience and raises the level as many times as it pays for. `quiet` for who tells it in its own words. */
export function gainXp(game: Game, p: Player, amount: number, quiet = false): void {
  if (amount <= 0) return;
  const { tables } = game.data;
  p.data.xp += amount;
  p.dirty = true;
  p.vitalsDirty = true;
  if (!quiet) p.line('good', `Você ganha ${amount} pontos de experiência.`);
  while (p.level < tables.levelCap && p.data.xp >= xpToNext(tables, p.level)) {
    p.data.xp -= xpToNext(tables, p.level);
    levelUp(game, p);
  }
}

export function levelUp(game: Game, p: Player): void {
  const { tables, classes, races } = game.data;
  const cls = classes[p.rec.cls];
  const traits = races[p.rec.race]?.traits ?? {};
  const d = p.data;
  p.rec.level++;
  // What one was born with counts, not what is worn: nobody dresses up to grow.
  const hp = Math.max(1, between(game.rng, cls?.hp[0] ?? 6, cls?.hp[1] ?? 9) + attrGives(tables, 'conHp', d.attrs.con) + (traits.hpPerLevel ?? 0));
  const mana = cls?.mana ? Math.round(between(game.rng, 2, Math.max(2, Math.floor((2 * d.attrs.int + d.attrs.wis) / 8))) * (traits.manaFactor ?? 1)) : 0;
  const move = Math.max(10, between(game.rng, 5, Math.max(5, Math.floor((d.attrs.con + d.attrs.dex) / 4))));
  const practices = attrGives(tables, 'wisPractices', d.attrs.wis) + (traits.practiceEvery && p.level % traits.practiceEvery === 0 ? 1 : 0);
  d.maxHp += hp;
  d.maxMana += mana;
  d.maxMove += move;
  d.practices += practices;
  p.vitalsDirty = true;
  p.line('title', `*** Você alcançou o nível ${p.level}! ***`);
  p.line('good', `Vida +${hp}, ${mana ? `mana +${mana}, ` : ''}movimento +${move}, práticas +${practices}.`);
  if (p.level >= tables.levelCap) p.line('system', 'Este é o nível máximo desta fase do jogo.');
  game.world.toAll('system', `[${p.name} alcançou o nível ${p.level}.]`, [p]);
  game.world.fx(p.room, 'level', p);
  void game.save(p);
}
