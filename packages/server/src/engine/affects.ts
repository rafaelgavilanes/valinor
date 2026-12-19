import type { Game } from '../game';
import { hasFlag, type Affect } from '../world/affects';
import { isPlayer, type Being } from '../world/being';
import { Mob } from '../world/mob';
import type { Player } from '../world/player';
import { hurt, stopFighting } from './combat';

function setAffects(b: Being, list: Affect[]): void {
  if (isPlayer(b)) b.data.affects = list;
  else b.affects = list;
}

/** Runs a change to somebody's effects and deals with what it does to light, to who is seen and to the numbers on screen. */
function change(game: Game, b: Being, apply: () => void): void {
  const { world } = game;
  const room = b.room;
  const wasLit = world.isLit(room);
  const wasHidden = hasFlag(b, 'hidden');
  const wasAsleep = hasFlag(b, 'sleep');
  apply();
  const hidden = hasFlag(b, 'hidden');
  if (isPlayer(b)) {
    // Whoever vanishes leaves the picture of the others; whoever steps out of the shadows comes back into it.
    if (!wasHidden && hidden) world.announceEntity(b, 'leave');
    if (wasHidden && !hidden) world.announceEntity(b, 'enter');
    b.data.hp = Math.min(b.data.hp, b.maxHp);
    b.data.mana = Math.min(b.data.mana, b.maxMana);
    b.data.move = Math.min(b.data.move, b.maxMove);
    b.dirty = true;
    b.vitalsDirty = true;
  } else if (!wasAsleep && b.asleep) {
    stopFighting(game, b);
  }
  if (room.def.dark && wasLit !== world.isLit(room)) world.relight(room);
  else world.refreshBeing(b);
}

/** Puts an effect on somebody. A second dose of the same skill replaces the first. */
export function addAffect(game: Game, b: Being, affect: Affect): void {
  change(game, b, () => setAffects(b, [...b.affects.filter((a) => a.id !== affect.id), affect]));
}

/** Ends every effect that `match` picks. Returns how many ended. */
export function dropAffects(game: Game, b: Being, match: (a: Affect) => boolean): number {
  const gone = b.affects.filter(match);
  if (!gone.length) return 0;
  change(game, b, () => setAffects(b, b.affects.filter((a) => !match(a))));
  return gone.length;
}

/** Whoever was hiding steps into view: it moved, spoke up or struck. */
export function reveal(game: Game, p: Player, tell = true): void {
  if (!hasFlag(p, 'hidden')) return;
  dropAffects(game, p, (a) => a.flags?.includes('hidden') === true);
  if (tell) p.line('plain', 'Você sai das sombras.');
}

/** A sleeping creature wakes: something hurt it. */
export function wake(game: Game, mob: Mob): void {
  if (!mob.asleep) return;
  dropAffects(game, mob, (a) => a.flags?.includes('sleep') === true);
  game.world.toRoom(mob.room, 'mob', `${mob.Name} acorda!`);
}

/** Once a tick: poisons bite, and every effect is a tick closer to its end. */
export function tickAffects(game: Game): void {
  const { world } = game;
  const beings: Being[] = [...world.players.values()];
  for (const room of world.rooms.values()) for (const mob of room.mobs) if (mob.affects.length) beings.push(mob);
  for (const b of beings) {
    if (!b.affects.length) continue;
    for (const a of [...b.affects]) {
      if (!a.dot || b.hp <= 0) continue;
      if (isPlayer(b)) {
        // Poison leaves a character on its last legs, never dead.
        const amount = Math.min(a.dot, b.hp - 1);
        if (amount <= 0) continue;
        b.line('damage', `O ${a.name} queima por dentro.`);
        b.hp -= amount;
      } else {
        world.toRoom(b.room, 'plain', `${b.Name} se contorce: o ${a.name} faz efeito.`);
        hurt(game, b, a.dot, a.by ? (world.players.get(a.by) ?? null) : null, true);
      }
    }
    if (b.hp <= 0 || (b instanceof Mob && !b.room.mobs.has(b))) continue;
    for (const a of b.affects) a.ticks--;
    const over = b.affects.filter((a) => a.ticks <= 0);
    if (!over.length) continue;
    dropAffects(game, b, (a) => a.ticks <= 0);
    for (const a of over) {
      if (isPlayer(b)) b.line('system', a.wearOff ?? `O efeito de ${a.name} acabou.`);
      else if (a.flags?.includes('sleep')) world.toRoom(b.room, 'mob', `${b.Name} acorda.`);
    }
  }
}
