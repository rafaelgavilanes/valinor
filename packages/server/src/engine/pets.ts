import type { EntityView } from '@aurinor/shared';
import { setting } from '../commands/config';
import type { Tables } from '../data/schema';
import type { Game } from '../game';
import { isPlayer, type Being } from '../world/being';
import { hasFlag } from '../world/affects';
import type { Mob } from '../world/mob';
import type { Player } from '../world/player';
import { hurt } from './combat';
import { between, chance, roll } from './rules';

export type PetDef = Tables['pets'][string];

/** The animal that walks with `p`, with what its kind is. Null when there is none, or its kind left the game. */
export function petOf(game: Game, p: Player): { name: string; def: PetDef } | null {
  const pet = p.data.pet;
  const def = pet ? game.data.tables.pets[pet.kind] : undefined;
  return pet && def ? { name: pet.name, def } : null;
}

/** "o cão", "a gata": the kind with the article that fits it. */
export function petKind(def: PetDef): string {
  return `${def.name.startsWith('uma ') ? 'a' : 'o'} ${def.short}`;
}

/** What the bite adds to the dice at the owner's level. */
export function petBonus(def: PetDef, level: number): number {
  return Math.floor(level / def.perLevels);
}

/** The round of the animal: one go at whatever its owner fights. It never draws the fight to itself. */
export function petRound(game: Game, owner: Player, target: Being): void {
  const pet = petOf(game, owner);
  if (!pet || isPlayer(target) || target.hp <= 0 || target.room !== owner.room) return;
  // A miss makes no line: the log of a fight is long enough.
  if (!chance(game.rng, pet.def.hit)) return;
  const amount = roll(game.rng, pet.def.damage[0], pet.def.damage[1]) + petBonus(pet.def, owner.level);
  owner.line('hit', `${pet.name} ${pet.def.verb} ${target.name}.${setting(owner, 'damage') ? ` [${amount}]` : ''}`);
  game.world.toRoom(owner.room, 'plain', `${pet.name}, ${petKind(pet.def)} de ${owner.name}, ${pet.def.verb} ${target.name}.`, [owner]);
  hurt(game, target, amount, owner);
}

/** A creature fell to the owner: an animal that forages may come back with coins. */
export function petForages(game: Game, owner: Player, mob: Mob): void {
  const pet = petOf(game, owner);
  if (!pet || pet.def.forage <= 0 || mob.has('nocorpse') || owner.gone || !chance(game.rng, pet.def.forage)) return;
  const gold = between(game.rng, 1, 2 + owner.level);
  owner.data.gold += gold;
  owner.dirty = true;
  owner.vitalsDirty = true;
  owner.line('item', `${pet.name} fuça ${mob.name} e volta com ${gold} de ouro ${gold === 1 ? 'na boca' : 'que ninguém tinha achado'}.`);
}

/** The animal as the scene draws it, beside its owner. */
export function petView(game: Game, owner: Player, viewer: Player): EntityView | null {
  const pet = petOf(game, owner);
  if (!pet || (owner !== viewer && hasFlag(owner, 'hidden'))) return null;
  return {
    id: `pet:${owner.id}`,
    kind: 'npc',
    name: pet.name,
    mini: pet.def.mini,
    beside: `p:${owner.id}`,
    actions: owner === viewer ? [{ cmd: 'mascote', label: 'Mascote' }, { cmd: 'mascote afagar', label: 'Afagar' }] : [{ cmd: `olhar ${pet.name}`, label: 'Olhar' }],
  };
}

/** The line of the animal in the picture of a room. */
export function petLine(game: Game, owner: Player, viewer: Player): string | null {
  const pet = petOf(game, owner);
  if (!pet) return null;
  return owner === viewer ? `${pet.name}, ${petKind(pet.def).replace(/^[ao] /, (a) => (a === 'a ' ? 'sua ' : 'seu '))}, está ao seu lado.` : `${pet.name}, ${petKind(pet.def)} de ${owner.name}, está aqui.`;
}

/** The animal in the room that answers to a word: its name or its kind. */
export function findPet(game: Game, viewer: Player, word: string, norm: (s: string) => string): { owner: Player; name: string; def: PetDef } | null {
  const w = norm(word);
  for (const owner of game.world.visiblePlayers(viewer.room, viewer)) {
    const pet = petOf(game, owner);
    if (pet && (norm(pet.name).startsWith(w) || norm(pet.def.short).startsWith(w))) return { owner, ...pet };
  }
  return null;
}
