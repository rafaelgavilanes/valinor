import { autoTip } from './advice';
import { tickSpecials } from './specials';
import type { Attr } from '../data/schema';
import type { Game } from '../game';
import { EQUIP_POSITIONS } from '../world/item';
import type { Player } from '../world/player';
import { hasFlag } from '../world/affects';
import { tickAffects } from './affects';
import { ageCorpses } from './corpses';
import { burnFires } from './crafts';
import { needLevel, tickNeeds } from './needs';
import { isFainted } from './faint';
import { tickMind } from './mind';
import { fadePrey } from './prey';

/** Once a minute: life comes back by Constitution, mana by Intelligence and movement by Dexterity, and hardly at all to who stands. */
function regen(game: Game, p: Player): void {
  const t = game.data.tables.regen;
  const d = p.data;
  if (isFainted(p)) return;
  const inn = p.room.def.inn && d.position !== 'fighting' ? t.inn : 1;
  const ill = hasFlag(p, 'poison') ? t.poison : 1;
  const rest = (a: Attr, by: { resting: number; sleeping: number }): number =>
    p.attr(a) * (d.position === 'sleeping' ? by.sleeping : d.position === 'resting' ? by.resting : d.position === 'sitting' ? by.resting * t.sitting : 0);
  // Hunger weighs on life; thirst on mana and movement.
  const fed = needLevel(game, p, 'hunger').regen;
  const watered = needLevel(game, p, 'thirst').regen;
  const gain = (base: number, more: number, need: number): number => Math.max(1, Math.floor((base + more) * inn * ill * need));
  const before = [d.hp, d.mana, d.move];
  d.hp = Math.min(p.maxHp, d.hp + gain(Math.min(t.base, p.level), rest('con', t.hp), fed));
  d.mana = Math.min(p.maxMana, d.mana + gain(Math.min(t.base, p.level / 2), rest('int', t.mana), watered));
  d.move = Math.min(p.maxMove, d.move + gain(Math.max(t.moveBase, 2 * p.level), rest('dex', t.move), watered));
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
    tickMind(game, p);
    if (game.ticks % game.data.tables.repeat.forget === 0) fadePrey(p);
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
