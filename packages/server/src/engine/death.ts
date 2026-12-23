import { look } from '../commands/look';
import type { Game } from '../game';
import { g, inPlace } from '../text/pt';
import type { Player } from '../world/player';
import type { Room } from '../world/world';

/**
 * Where the dead go, and where they come back.
 *
 * Whoever falls stands up in the passage (tables.death.path): a walk with no way back, that ends where the character
 * chose to wake. The body waits there from the first moment, saved with that room, so that leaving the game halfway
 * loses nothing. A place to learn (an area with `wake`) skips the walk: who falls there wakes there.
 */

/** The room the character chose to wake in, while it still is a refuge; the temple otherwise. */
export function homeRoom(game: Game, p: Player): Room {
  return game.world.rooms.get(game.world.homeId(p)) ?? game.world.startRoom();
}

/** The room of its own that an area wakes its fallen in, for the areas that have one. */
export function areaWake(game: Game, room: Room): Room | undefined {
  const wake = game.data.areas.find((a) => a.id === room.areaId)?.wake;
  return wake ? game.world.rooms.get(`${room.areaId}:${wake}`) : undefined;
}

/** Whether this room is on the way of the dead. */
export function onThePath(game: Game, room: Room): boolean {
  return game.data.tables.death.path.split(':')[0] === room.areaId;
}

/** What choosing this room to wake in costs the character. */
export function refugePrice(p: Player, room: Room): number {
  return (room.def.refuge?.cost ?? 0) * p.level;
}

/** Puts a character that just fell, or that got to the end of the way, on its feet beside its body. */
export function wakeIn(game: Game, p: Player, dest: Room): void {
  const { world } = game;
  const from = p.room;
  world.announceEntity(p, 'leave', undefined, from);
  world.place(p, dest);
  if (from.def.dark) world.relight(from);
  world.toRoom(dest, 'player', `${p.name} abre os olhos aqui, ${g(p.gender, 'pálido', 'pálida')} e sem fôlego.`, [p]);
  world.announceEntity(p, 'enter');
  p.line('title', `Você acorda ${inPlace(dest.name)}.`);
  look(game, p);
  if (p.data.corpses.some((c) => c.roomId === dest.id)) {
    p.line('system', 'O seu corpo está aqui ao lado, com tudo o que você carregava. PEGAR TUDO CORPO.', [{ cmd: 'pegar tudo corpo', label: 'Pegar tudo do corpo' }]);
  }
  const healer = [...dest.mobs].find((m) => m.def.heals);
  if (healer && p.data.hp < p.maxHp) {
    p.line('system', `FALAR ${healer.handle.toUpperCase()} enche a sua vida, de graça para quem acaba de voltar.`, [{ cmd: `falar ${healer.handle}`, label: 'Pedir cura' }]);
  }
  world.sendScene(p);
  void game.save(p);
}
