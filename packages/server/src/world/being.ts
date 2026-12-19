import { Mob } from './mob';
import { Player } from './player';

/** Anyone who can fight: a character or a creature. Both carry name, level, hp, maxHp, room and fighting. */
export type Being = Player | Mob;

export function isPlayer(b: Being): b is Player {
  return b instanceof Player;
}

/** The id the client knows the being by. */
export function entityId(b: Being): string {
  return isPlayer(b) ? `p:${b.id}` : `m:${b.id}`;
}

/** Health from 0 to 100, for bars. */
export function hpPercent(b: Being): number {
  return Math.max(0, Math.min(100, Math.round((b.hp / Math.max(1, b.maxHp)) * 100)));
}
