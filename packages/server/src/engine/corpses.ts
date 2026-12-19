import type { Game } from '../game';
import type { Item } from '../world/item';
import type { Player } from '../world/player';
import type { Room } from '../world/world';

/**
 * The remains of a character live in two places: as a container on a floor, for the game,
 * and as an entry in the owner's save, so that a server restart loses nothing.
 * They are in the world only while the owner is.
 */

function findInWorld(game: Game, saveId: string): { room: Room; corpse: Item } | null {
  for (const room of game.world.rooms.values()) {
    const corpse = room.items.find((i) => i.corpse?.saveId === saveId);
    if (corpse) return { room, corpse };
  }
  return null;
}

/** Hands a character back what was in a corpse that fell apart or lost its room. */
function giveBack(game: Game, p: Player, gold: number, items: Item[]): void {
  p.inventory.push(...items);
  p.data.gold += gold;
  p.dirty = true;
  p.vitalsDirty = true;
  p.line('system', 'Seu corpo se desfez. Um acólito do templo traz, sem dizer palavra, o que você carregava.');
}

/** Puts the corpses of a character that just entered the world back on their floors. */
export function restoreCorpses(game: Game, p: Player): void {
  const { world } = game;
  const kept = [];
  for (const saved of p.data.corpses) {
    const items = saved.items.map((s) => world.loadItem(s)).filter((i): i is Item => i !== null);
    const room = world.rooms.get(saved.roomId);
    if (!room || saved.expiresAt <= Date.now()) {
      giveBack(game, p, saved.gold, items);
      continue;
    }
    if (!findInWorld(game, saved.id)) {
      const corpse = world.makeCorpse(p.name, [p.name]);
      corpse.corpse = { ownerId: p.id, saveId: saved.id, expiresAt: saved.expiresAt };
      corpse.contents = items;
      corpse.gold = saved.gold;
      room.items.push(corpse);
      world.refreshRoom(room);
    }
    kept.push(saved);
  }
  p.data.corpses = kept;
}

/** Takes the corpses of a character that is leaving out of the world. The save keeps them. */
export function stowCorpses(game: Game, p: Player): void {
  for (const room of game.world.rooms.values()) {
    const before = room.items.length;
    room.items = room.items.filter((i) => i.corpse?.ownerId !== p.id);
    if (room.items.length !== before) game.world.refreshRoom(room);
  }
}

/** Something was taken from a character's corpse: the save follows, and an empty corpse goes away. */
export function corpseChanged(game: Game, room: Room, corpse: Item): void {
  const info = corpse.corpse;
  if (!info?.ownerId) return;
  const owner = game.world.players.get(info.ownerId);
  const empty = corpse.contents.length === 0 && corpse.gold === 0;
  if (owner) {
    owner.data.corpses = owner.data.corpses.filter((c) => c.id !== info.saveId);
    if (!empty) owner.data.corpses.push({ id: info.saveId!, roomId: room.id, expiresAt: info.expiresAt!, gold: corpse.gold, items: corpse.contents.map((i) => i.save()) });
    owner.dirty = true;
  }
  if (empty) {
    room.items = room.items.filter((i) => i !== corpse);
    game.world.toRoom(room, 'plain', 'O corpo vazio se desfaz em pó.');
  }
}

/** Once a tick: corpses age. A creature's vanishes with what is left in it; a character's goes back to its owner. */
export function ageCorpses(game: Game): void {
  const { world } = game;
  for (const room of world.rooms.values()) {
    let changed = false;
    for (const item of [...room.items]) {
      const info = item.corpse;
      if (!info) continue;
      if (info.ownerId) {
        if ((info.expiresAt ?? 0) > Date.now()) continue;
        const owner = world.players.get(info.ownerId);
        if (owner) {
          owner.data.corpses = owner.data.corpses.filter((c) => c.id !== info.saveId);
          giveBack(game, owner, item.gold, item.contents);
        }
      } else if (--info.ticksLeft! > 0) continue;
      else world.toRoom(room, 'plain', `${item.Name} se desfaz.`);
      room.items = room.items.filter((i) => i !== item);
      changed = true;
    }
    if (changed) world.refreshRoom(room);
  }
}
