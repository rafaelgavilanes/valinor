import type { Game } from '../game';
import { hasFlag } from '../world/affects';
import type { Mob } from '../world/mob';
import type { Player } from '../world/player';
import { dropAffects } from './affects';

const quote = (mob: Mob, text: string): string => `${mob.Name} diz: '${text.replace(/\s+/g, ' ').trim()}'`;

/**
 * What a resident does for whoever talks to it, beyond talking: a healer heals, a cook feeds.
 * Both are written in the area file (`heals`, `gives`). Returns true when something was done.
 */
export function serve(game: Game, p: Player, mob: Mob): boolean {
  let done = false;
  const heals = mob.def.heals;
  if (heals) {
    const hurt = p.data.hp < p.maxHp || hasFlag(p, 'poison');
    if (hurt && heals.upTo !== undefined && p.level > heals.upTo) {
      p.line('npc', quote(mob, heals.tooStrong ?? 'Você já passou da idade de ser cuidado por mim. Procure o templo, ou uma boa poção.'));
      done = true;
    } else if (hurt) {
      if (heals.say) p.line('npc', quote(mob, heals.say));
      dropAffects(game, p, (a) => a.flags?.includes('poison') === true);
      p.data.hp = p.maxHp;
      p.dirty = true;
      p.vitalsDirty = true;
      p.line('good', `${mob.Name} cuida dos seus ferimentos. Você está com a vida cheia.`);
      game.world.toRoom(p.room, 'plain', `${mob.Name} cuida dos ferimentos de ${p.name}.`, [p]);
      game.world.fx(p.room, 'heal', p);
      game.world.refreshEntity(p);
      done = true;
    }
  }
  const gives = mob.def.gives;
  if (gives && (gives.upTo === undefined || p.level <= gives.upTo)) {
    // A bare name is an object of the resident's own area.
    const key = gives.item.includes(':') ? gives.item : `${mob.key.split(':')[0]}:${gives.item}`;
    if (!p.inventory.some((i) => i.key === key)) {
      const item = game.world.makeItem(key);
      if (item) {
        if (gives.say) p.line('npc', quote(mob, gives.say));
        p.inventory.push(item);
        p.dirty = true;
        p.line('item', `${mob.Name} dá ${item.name} a você.`);
        game.world.toRoom(p.room, 'plain', `${mob.Name} dá ${item.name} a ${p.name}.`, [p]);
        done = true;
      }
    }
  }
  return done;
}
