import { autoTip } from './advice';
import { tickSpecials } from './specials';
import type { Game } from '../game';
import { EQUIP_POSITIONS } from '../world/item';
import type { Player } from '../world/player';
import { hasFlag } from '../world/affects';
import { tickAffects } from './affects';
import { ageCorpses } from './corpses';
import { burnFires } from './crafts';
import { needLevel, tickNeeds } from './needs';
import { attrBonus } from './rules';

function regen(game: Game, p: Player): void {
  const t = game.data.tables.regen;
  const d = p.data;
  let factor = 1;
  if (d.position === 'sitting') factor = t.sitting;
  else if (d.position === 'resting') factor = t.resting;
  else if (d.position === 'sleeping') factor = t.sleeping;
  else if (d.position === 'fighting') factor = 0.25;
  if (p.room.def.inn && d.position !== 'fighting') factor *= t.inn;
  if (hasFlag(p, 'poison')) factor *= 0.5;
  // Hunger weighs on life; thirst on mana and movement. At the worst level nothing comes back.
  const fed = needLevel(game, p, 'hunger').regen;
  const watered = needLevel(game, p, 'thirst').regen;
  const gain = (max: number, rate: number, bonus: number, need: number): number => (need <= 0 ? 0 : Math.max(1, Math.ceil((max * rate + Math.max(0, bonus)) * factor * need)));
  const before = [d.hp, d.mana, d.move];
  d.hp = Math.min(p.maxHp, d.hp + gain(p.maxHp, t.hp, attrBonus(p.attr('con')), fed));
  d.mana = Math.min(p.maxMana, d.mana + gain(p.maxMana, t.mana, attrBonus(Math.max(p.attr('int'), p.attr('wis'))), watered));
  d.move = Math.min(p.maxMove, d.move + gain(p.maxMove, t.move, attrBonus(p.attr('dex')), watered));
  if (before[0] !== d.hp || before[1] !== d.mana || before[2] !== d.move) {
    p.dirty = true;
    p.vitalsDirty = true;
    if (before[0] !== d.hp) game.world.refreshEntity(p);
  }
}

function burnLights(game: Game, p: Player): void {
  for (const pos of EQUIP_POSITIONS) {
    const item = p.equipment[pos];
    if (!item || item.def.type !== 'light' || item.def.ticks === undefined) continue;
    item.charge--;
    p.dirty = true;
    if (item.charge === 3) p.line('plain', `${item.Name} tremula, quase no fim.`);
    if (item.charge > 0) continue;
    delete p.equipment[pos];
    p.line('bad', `${item.Name} se apaga de vez.`);
    game.world.toRoom(p.room, 'plain', `${item.Name} de ${p.name} se apaga.`, [p]);
    if (p.room.def.dark) game.world.relight(p.room);
    else game.world.refreshEntity(p);
  }
}

function sweepFloors(game: Game): void {
  for (const room of game.world.rooms.values()) {
    const before = room.items.length;
    room.items = room.items.filter((i) => i.litter === undefined || --i.litter > 0);
    if (room.items.length !== before) game.world.refreshRoom(room);
  }
}

/** Everything the game does once a minute, apart from resets and saving. */
export function worldTick(game: Game): void {
  tickAffects(game);
  for (const p of game.world.players.values()) {
    p.data.playedSeconds += 60;
    regen(game, p);
    tickNeeds(game, p);
    burnLights(game, p);
    if (p.data.inn > 0 && --p.data.inn === 0) p.line('system', 'O aluguel do seu quarto venceu.');
    autoTip(game, p);
  }
  for (const room of game.world.rooms.values()) {
    for (const mob of room.mobs) {
      if (mob.fighting || mob.hp >= mob.maxHp || hasFlag(mob, 'poison')) continue;
      mob.hp = Math.min(mob.maxHp, mob.hp + Math.ceil(mob.maxHp * 0.2));
      game.world.refreshMob(mob);
    }
  }
  tickSpecials(game);
  ageCorpses(game);
  sweepFloors(game);
  burnFires(game);
}
