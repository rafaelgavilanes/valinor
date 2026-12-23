import type { Game } from '../game';
import { hasFlag } from '../world/affects';
import type { Mob } from '../world/mob';
import type { Player } from '../world/player';
import { dropAffects } from './affects';
import { standing } from './standing';

/** What a healer charges this character: nothing at low level, nothing to who just came back from death. */
export function healPrice(game: Game, p: Player, heals: NonNullable<Mob['def']['heals']>): number {
  if (!heals.cost || p.level <= (heals.freeUpTo ?? 0) || p.data.corpses.length > 0) return 0;
  // The temple looks at who asks: half for the good, double for the evil.
  const { alignment } = game.data.tables;
  const s = heals.temple ? standing(game.data.tables, p.data.align) : 'neutral';
  return Math.max(1, Math.round(heals.cost * p.level * (s === 'good' ? alignment.templeGood : s === 'evil' ? alignment.templeEvil : 1)));
}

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
    } else if (hurt && healPrice(game, p, heals) > p.data.gold) {
      p.line('npc', quote(mob, `Fechar isso custa ${healPrice(game, p, heals)} de ouro, e você tem ${p.data.gold}. Sem ouro, o remédio é DESCANSAR ou DORMIR, que a vida volta sozinha.`));
      done = true;
    } else if (hurt) {
      const price = healPrice(game, p, heals);
      const back = heals.cost !== undefined && p.data.corpses.length > 0;
      if (back) p.line('npc', quote(mob, 'Quem acaba de voltar não paga. Suas coisas estão no seu corpo, aqui ao lado: PEGAR TUDO CORPO.'));
      else if (heals.say) p.line('npc', quote(mob, heals.say));
      const s = heals.temple ? standing(game.data.tables, p.data.align) : 'neutral';
      const why = s === 'good' ? ' (o templo cobra menos de quem é de bem)' : s === 'evil' ? ' (o templo cobra mais de quem é mau)' : '';
      p.data.gold -= price;
      dropAffects(game, p, (a) => a.flags?.includes('poison') === true);
      p.data.hp = p.maxHp;
      p.dirty = true;
      p.vitalsDirty = true;
      p.line('good', `${mob.Name} cuida dos seus ferimentos. Você está com a vida cheia.${price ? ` Custou ${price} de ouro${why}.` : ''}`);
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
