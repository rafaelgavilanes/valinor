import { tickSpecials } from './specials';
import type { Game } from '../game';
import { EQUIP_POSITIONS } from '../world/item';
import type { Player } from '../world/player';
import { hasFlag } from '../world/affects';
import { tickAffects } from './affects';
import { ageCorpses } from './corpses';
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
  if (d.hunger <= 0 || d.thirst <= 0) factor *= t.starving;
  if (hasFlag(p, 'poison')) factor *= 0.5;
  const gain = (max: number, rate: number, bonus: number): number => Math.max(1, Math.ceil((max * rate + Math.max(0, bonus)) * factor));
  const before = [d.hp, d.mana, d.move];
  d.hp = Math.min(p.maxHp, d.hp + gain(p.maxHp, t.hp, attrBonus(p.attr('con'))));
  d.mana = Math.min(p.maxMana, d.mana + gain(p.maxMana, t.mana, attrBonus(Math.max(p.attr('int'), p.attr('wis')))));
  d.move = Math.min(p.maxMove, d.move + gain(p.maxMove, t.move, attrBonus(p.attr('dex'))));
  if (before[0] !== d.hp || before[1] !== d.mana || before[2] !== d.move) {
    p.dirty = true;
    p.vitalsDirty = true;
    if (before[0] !== d.hp) game.world.refreshEntity(p);
  }
}

function needs(p: Player): void {
  const d = p.data;
  const step = (now: number, warn: string, out: string): number => {
    const next = Math.max(0, now - 1);
    if (next === 0) p.line('bad', out);
    else if (next === 4) p.line('plain', warn);
    return next;
  };
  d.hunger = step(d.hunger, 'Sua barriga começa a roncar.', 'Você está com fome. COMER alguma coisa resolve.');
  d.thirst = step(d.thirst, 'Sua boca começa a secar.', 'Você está com sede. BEBER de um odre ou de uma fonte resolve.');
  p.dirty = true;
  p.vitalsDirty = true;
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
    needs(p);
    burnLights(game, p);
    if (p.data.inn > 0 && --p.data.inn === 0) p.line('system', 'O aluguel do seu quarto venceu.');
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
}
