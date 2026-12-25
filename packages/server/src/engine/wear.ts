import type { Game } from '../game';
import { EQUIP_POSITIONS, type Item } from '../world/item';
import type { Player } from '../world/player';
import { between, chance } from './rules';

/** A heavy blow landed on `p`: the piece at the place it hit, if there is one, may take the harm. */
export function wearDown(game: Game, p: Player, damage: number): void {
  const t = game.data.tables.wear;
  const item = p.equipment[EQUIP_POSITIONS[between(game.rng, 0, EQUIP_POSITIONS.length - 1)]!];
  if (!item || item.toughness <= 0 || item.broken || damage <= t.base + item.def.level * t.perLevel || !chance(game.rng, t.chance)) return;
  item.wear++;
  p.dirty = true;
  if (item.broken) p.line('bad', item.def.weapon ? `${item.Name} entorta de vez e já quase não fere. Um ferreiro conserta.` : `${item.Name} cede de vez e já não protege. Um ferreiro conserta.`);
  else p.line('plain', `(${item.Name} leva a pancada e se estraga um pouco.)`);
}

/** What a smith asks to make a piece whole again. */
export function mendPrice(game: Game, item: Item): number {
  return item.wear <= 0 ? 0 : Math.max(item.wear, Math.ceil(item.def.value * game.data.tables.wear.cost * item.wear));
}

/** How worn a piece is: "desgaste 2 de 5". Empty for a whole one. */
export function wearText(item: Item): string {
  if (item.wear <= 0) return '';
  return item.broken ? 'imprestável, pede conserto' : `desgaste ${item.wear} de ${item.toughness}`;
}
