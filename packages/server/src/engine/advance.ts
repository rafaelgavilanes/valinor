import type { Game } from '../game';
import type { Player } from '../world/player';
import { attrBonus, between, xpToNext } from './rules';

/** Gives experience and raises the level as many times as it pays for. */
export function gainXp(game: Game, p: Player, amount: number): void {
  if (amount <= 0) return;
  const { tables } = game.data;
  p.data.xp += amount;
  p.dirty = true;
  p.vitalsDirty = true;
  p.line('good', `Você ganha ${amount} pontos de experiência.`);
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
  const hp = Math.max(1, between(game.rng, cls?.hp[0] ?? 6, cls?.hp[1] ?? 9) + attrBonus(d.attrs.con) + (traits.hpPerLevel ?? 0));
  const mental = cls?.primary === 'wis' ? d.attrs.wis : d.attrs.int;
  const mana = Math.max(0, Math.round((between(game.rng, cls?.mana[0] ?? 2, cls?.mana[1] ?? 4) + Math.max(0, attrBonus(mental))) * (traits.manaFactor ?? 1)));
  const move = between(game.rng, tables.levelUp.move[0], tables.levelUp.move[1]) + Math.max(0, attrBonus(d.attrs.dex));
  const practices = tables.levelUp.practices + Math.max(0, attrBonus(d.attrs.wis)) + (traits.practiceEvery && p.level % traits.practiceEvery === 0 ? 1 : 0);
  d.maxHp += hp;
  d.maxMana += mana;
  d.maxMove += move;
  d.practices += practices;
  // A new level starts with a full tank.
  d.hp = p.maxHp;
  d.mana = p.maxMana;
  d.move = p.maxMove;
  p.vitalsDirty = true;
  p.line('title', `*** Você alcançou o nível ${p.level}! ***`);
  p.line('good', `Vida +${hp}, mana +${mana}, movimento +${move}, práticas +${practices}.`);
  if (p.level % tables.levelUp.attrEvery === 0) {
    d.attrPoints = (d.attrPoints ?? 0) + 1;
    p.line('good', 'Você ganhou 1 ponto de atributo. MELHORAR mostra onde gastar.', [{ cmd: 'melhorar', label: 'Melhorar um atributo' }]);
  }
  if (p.level >= tables.levelCap) p.line('system', 'Este é o nível máximo desta fase do jogo.');
  game.world.toAll('system', `[${p.name} alcançou o nível ${p.level}.]`, [p]);
  game.world.fx(p.room, 'level', p);
  void game.save(p);
}
