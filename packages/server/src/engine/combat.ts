import { setting } from '../commands/config';
import { takeFromContainer } from '../commands/items';
import { DIRECTIONS, type Direction } from '@aurinor/shared';
import { look } from '../commands/look';
import type { DamageKind } from '../data/schema';
import type { Game } from '../game';
import { DIR_TEXT, OPPOSITE, g, inPlace } from '../text/pt';
import { isPlayer, type Being } from '../world/being';
import { EQUIP_POSITIONS, type Item } from '../world/item';
import { Mob } from '../world/mob';
import type { Player } from '../world/player';
import { absorbOf, hasFlag } from '../world/affects';
import type { Room } from '../world/world';
import { areaWake, homeRoom, wakeIn } from './death';
import { closeFight, payBlow, shareGold, shareKillXp } from './group';
import { onKill } from './quests';
import { addAffect, dropAffects, reveal, wake } from './affects';
import { faint } from './faint';
import { mindHit, troubleMind } from './mind';
import { handling, knownPassive, passive, practiceWeapon, proficiencyMod } from './skills';
import { barsTheWay, bossRound, special } from './specials';
import { contractKill } from './contracts';
import { petForages, petRound } from './pets';
import { preyEdge } from './prey';
import { gainRenown } from './standing';
import { attrGives, between, blowWord, carryLimit, chance, classAttack, damageFactor, hitNeeds, loadFactor, refKey, roll, xpToNext, type Rng } from './rules';
import { mayWalk } from './walk';
import { wearDown } from './wear';
import { LOUD, blowVerb } from './words';

// ------------------------------------------------------------ numbers

/** Points of the die: training, strength, the hand used to the weapon, what is worn and the state of the mind. */
export function attackOf(game: Game, b: Being, weapon: Item | undefined = isPlayer(b) ? b.equipment.wield : undefined): number {
  if (!isPlayer(b)) return b.attack;
  const { tables } = game.data;
  return Math.floor(classAttack(game.data.classes[b.rec.cls], b.level)) + attrGives(tables, 'strHit', b.attr('str')) + proficiencyMod(game, b, weapon) + b.mod('hit') + mindHit(tables, b);
}

export function defenseOf(game: Game, b: Being): number {
  if (!isPlayer(b)) return b.defense;
  return b.mod('armor') + attrGives(game.data.tables, 'dexArmor', b.attr('dex')) + (game.data.races[b.rec.race]?.traits.defense ?? 0);
}

/** What a character's plain blow is made of: the dice of the weapon, what is added to the roll and what the whole is multiplied by. */
export function blowOf(game: Game, p: Player, weapon: Item | undefined = p.equipment.wield): { dice: [number, number]; bonus: number; times: number } {
  const { tables } = game.data;
  const heavy = knownPassive(game, p, 'enhanced')?.known ?? 0;
  return {
    dice: weapon?.def.weapon?.dice ?? tables.combat.bareHands,
    bonus: attrGives(tables, 'strDam', p.attr('str')) + p.mod('dam') + Math.trunc(proficiencyMod(game, p, weapon) / tables.weapons.damage),
    times: (1 + heavy / tables.passives.enhanced) * (weapon?.broken ? tables.wear.broken : 1),
  };
}

export function rollDamage(game: Game, b: Being, weapon?: Item): number {
  if (!isPlayer(b)) return Math.max(1, Math.round((roll(game.rng, b.damage[0], b.damage[1]) + b.damage[2]) * b.rage * b.blowShare));
  const { dice, bonus, times } = blowOf(game, b, weapon);
  return Math.max(1, Math.round((roll(game.rng, dice[0], dice[1]) + bonus) * times));
}

/** The kind of damage of a plain blow. Bare hands bruise. */
export function blowKind(b: Being, weapon: Item | undefined = isPlayer(b) ? b.equipment.wield : undefined): DamageKind {
  return isPlayer(b) ? (weapon?.def.weapon?.kind ?? 'blunt') : 'slash';
}

// ------------------------------------------------------------ who fights whom

function inRoom(b: Being): boolean {
  return isPlayer(b) ? !b.gone && b.room.players.has(b) : b.room.mobs.has(b);
}

function beingsIn(room: Room): Being[] {
  return [...room.players, ...room.mobs];
}

export function setFighting(game: Game, b: Being, target: Being): void {
  if (b.fighting === target) return;
  b.fighting = target;
  if (isPlayer(b)) {
    if (b.data.position !== 'fighting') {
      if (b.data.position !== 'standing') b.line('plain', 'Você se põe de pé num salto.');
      b.data.position = 'fighting';
    }
    b.vitalsDirty = true;
  }
  game.world.refreshBeing(b);
}

export function stopFighting(game: Game, b: Being): void {
  const wasFighting = b.fighting !== null;
  b.fighting = null;
  if (isPlayer(b)) {
    if (b.data.position === 'fighting') b.data.position = 'standing';
    b.vitalsDirty = true;
  }
  if (wasFighting && b.hp > 0 && inRoom(b)) game.world.refreshBeing(b);
}

/** Everyone who was fighting `b` turns to another opponent, or lowers the weapon. */
function release(game: Game, b: Being, room: Room): void {
  for (const other of beingsIn(room)) {
    if (other.fighting !== b) continue;
    const next = beingsIn(room).find((x) => x !== b && x.fighting === other && x.hp > 0);
    if (next) setFighting(game, other, next);
    else stopFighting(game, other);
  }
}

/** `b` is out of every fight in the room: it lowers its weapon, and whoever was on it turns away. */
export function letGo(game: Game, b: Being): void {
  stopFighting(game, b);
  release(game, b, b.room);
}

/** Why `p` cannot attack `target` right now, or null when it can. */
export function whyNotAttack(game: Game, p: Player, target: Being): string | null {
  if (isPlayer(target)) return target === p ? 'Bater em você mesmo não ajuda ninguém.' : 'Nesta fase, aventureiros não lutam entre si.';
  if (target.isNpc) return `${target.Name} não é de briga, e a guarda não ia gostar.`;
  if (p.room.def.safe) return 'Aqui ninguém luta.';
  return null;
}

/** `a` goes for `v`: the first blow lands now, the rest come with the rounds. */
export function startFight(game: Game, a: Being, v: Being): void {
  if (isPlayer(a)) reveal(game, a, false);
  setFighting(game, a, v);
  oneAttack(game, a, v);
}

// ------------------------------------------------------------ blows

/** Whether a creature that knows how to turns this blow aside. */
function mobGuards(game: Game, v: Mob, a: Being): 'dodge' | 'parry' | null {
  const t = game.data.tables.passives;
  for (const move of ['parry', 'dodge'] as const) {
    if (v.def.moves.includes(move) && chance(game.rng, Math.min(t.mobGuardMax, t.mobGuard * v.level) + v.level - a.level)) return move;
  }
  return null;
}

/** One blow of `a` on `v`, with the weapon in the hand or with the second one. */
export function oneAttack(game: Game, a: Being, v: Being, weapon: Item | undefined = isPlayer(a) ? a.equipment.wield : undefined): void {
  const { world } = game;
  const { tables } = game.data;
  const room = a.room;
  if (isPlayer(a)) reveal(game, a, false);
  const asleep = isPlayer(v) ? v.data.position === 'sleeping' : v.asleep;
  const edge = isPlayer(a) && v instanceof Mob ? preyEdge(game, a, v) : 0;
  // The die of 20, from 0 to 19: a 0 never lands and a 19 always does.
  if (!asleep && between(game.rng, 0, 19) < hitNeeds(tables, attackOf(game, a, weapon) + edge, defenseOf(game, v))) {
    if (isPlayer(a)) a.line('miss', `Você erra ${v.name}.`);
    if (isPlayer(v)) v.line('miss', `${a.Name} erra você.`);
    world.toRoom(room, 'miss', `${a.Name} erra ${v.name}.`, [a, v]);
    if (isPlayer(a)) practiceWeapon(game, a, false, weapon);
    world.fx(room, 'miss', v, a);
    // Even a miss is a provocation.
    retaliate(game, v, a);
    return;
  }
  // A trained body gets out of the way, a trained hand turns the blade aside.
  if (!asleep && v.dazed <= 0) {
    const how = isPlayer(v) ? (v.equipment.wield && passive(game, v, 'parry', a) ? 'parry' : passive(game, v, 'dodge', a) ? 'dodge' : null) : mobGuards(game, v, a);
    if (how) {
      if (isPlayer(v)) v.line('miss', how === 'dodge' ? `Você se esquiva do golpe de ${a.name}.` : `Você apara o golpe de ${a.name}.`);
      if (isPlayer(a)) a.line('miss', how === 'dodge' ? `${v.Name} se esquiva do seu golpe.` : `${v.Name} apara o seu golpe.`);
      world.toRoom(room, 'miss', how === 'dodge' ? `${v.Name} se esquiva do golpe de ${a.name}.` : `${v.Name} apara o golpe de ${a.name}.`, [a, v]);
      world.fx(room, 'miss', v, a);
      retaliate(game, v, a);
      return;
    }
  }
  const raw = rollDamage(game, a, weapon) * (asleep ? 2 : 1) * (v instanceof Mob ? damageFactor(tables, v.def, blowKind(a, weapon)) : 1);
  const amount = Math.max(1, Math.round(raw * (1 - absorbOf(v) / 100)));
  const step = blowWord(amount, v.hp, v.maxHp);
  // Whoever asked for numbers reads the damage beside the blow.
  const count = (p: Player): string => (setting(p, 'damage') ? ` [${amount}]` : '');
  const verb = blowVerb(a, step, weapon?.def.weapon?.kind);
  const tail = step >= LOUD ? '!' : '.';
  if (isPlayer(a)) a.line('hit', `Você ${verb} ${v.name}${tail}${count(a)}`);
  if (isPlayer(v)) v.line('damage', `${a.Name} ${verb} você${tail}${count(v)}`);
  world.toRoom(room, 'plain', `${a.Name} ${verb} ${v.name}${tail}`, [a, v]);
  if (isPlayer(a)) {
    practiceWeapon(game, a, true, weapon);
    if (knownPassive(game, a, 'enhanced')) passive(game, a, 'enhanced');
  }
  if (isPlayer(v)) wearDown(game, v, amount);
  hurt(game, v, raw, a);
  if (isPlayer(a) && v instanceof Mob && v.hp > 0 && v.room.mobs.has(v)) envenom(game, a, v);
}

/** Knocks somebody down for some rounds. Who has just got up keeps its feet for a while: nobody is held on the ground for good. */
export function knockDown(game: Game, v: Being, rounds: number): boolean {
  if (v.dazed > 0 || v.steady > 0 || v.hp <= 0) return false;
  v.dazed = v instanceof Mob && v.has('boss') ? 1 : rounds;
  if (isPlayer(v)) v.line('bad', 'Você vai ao chão!');
  game.world.refreshBeing(v);
  return true;
}

/** The tricks of a creature that knows how to fight, on top of its blows: a leg in the way, a knock on the weapon. */
function mobTricks(game: Game, mob: Mob, v: Being): void {
  if (!isPlayer(v) || !mob.def.moves.length || v.dazed > 0) return;
  const { world } = game;
  if (mob.def.moves.includes('trip') && v.steady <= 0 && chance(game.rng, 6 + mob.level - v.level)) {
    v.line('damage', `${mob.Name} passa a perna em você!`);
    world.toRoom(mob.room, 'plain', `${mob.Name} passa a perna em ${v.name}!`, [v]);
    knockDown(game, v, 1);
    return;
  }
  const weapon = v.equipment.wield;
  if (weapon && mob.def.moves.includes('disarm') && chance(game.rng, 5 + mob.level - v.level) && !chance(game.rng, handling(game, v, weapon.def)?.known ?? 0)) {
    // The weapon goes no further than the bag: what a character owns is not lost to a trick.
    delete v.equipment.wield;
    if (v.equipment.dual) {
      v.equipment.wield = v.equipment.dual;
      delete v.equipment.dual;
    }
    v.inventory.push(weapon);
    v.dirty = v.vitalsDirty = true;
    v.line('damage', `${mob.Name} desarma você! Você agarra ${weapon.name} no ar, mas fora da mão.`, [{ cmd: `empunhar ${weapon.handle}`, label: 'Empunhar' }]);
    world.toRoom(mob.room, 'plain', `${mob.Name} desarma ${v.name}!`, [v]);
    world.refreshEntity(v);
  }
}

/** A poisoned blade may leave its poison in the wound. The dead and the bloodless do not mind. */
function envenom(game: Game, p: Player, mob: Mob): void {
  if (!hasFlag(p, 'venom') || hasFlag(mob, 'poison') || mob.has('undead')) return;
  if (!chance(game.rng, game.data.tables.venomChance)) return;
  p.line('good', `O veneno da sua lâmina entra no sangue de ${mob.name}.`);
  game.world.toRoom(p.room, 'plain', `${mob.Name} cambaleia, ${mob.def.mini.body === 'humanoid' ? 'de rosto' : 'de focinho'} esverdeado.`, [p]);
  addAffect(game, mob, { id: 'venom', name: 'veneno', ticks: 3, mods: { hit: -2, dam: -Math.max(1, Math.round(p.level * 0.25)) }, flags: ['poison'], dot: Math.max(2, p.level), by: p.id });
  hurt(game, mob, Math.max(1, Math.round(p.level / 2)), p);
}

function retaliate(game: Game, v: Being, by: Being): void {
  if (v.fighting || v.hp <= 0 || by.hp <= 0 || by.room !== v.room || !inRoom(by)) return;
  if (v instanceof Mob && (v.has('passive') || v.asleep)) return;
  setFighting(game, v, by);
}

/**
 * Takes health from somebody, whoever or whatever the cause. Kills when it reaches zero.
 * A protection in force takes its share off first, and pain wakes whoever slept under a spell.
 * `slow` is for what works from inside, like poison: nothing absorbs it and it starts no fight.
 */
export function hurt(game: Game, v: Being, amount: number, by: Being | null, slow = false): void {
  const room = v.room;
  let taken = Math.max(0, Math.round(amount));
  if (!slow && taken > 0) taken = Math.max(1, Math.round(taken * (1 - absorbOf(v) / 100)));
  // Each blow is worth its part of the creature to whoever gave it.
  if (by && isPlayer(by) && v instanceof Mob) payBlow(game, by, v, Math.min(taken, v.hp));
  v.hp = isPlayer(v) ? v.hp - taken : Math.max(0, v.hp - taken);
  game.world.fx(room, 'hit', v, by ?? undefined);
  for (const p of room.players) if (p.fighting === v) p.vitalsDirty = true;
  if (isPlayer(v) && v.hp <= 0 && v.hp >= game.data.tables.faint.floor) return faint(game, v, by);
  if (v.hp <= 0) return die(game, v, by);
  if (v instanceof Mob) wake(game, v);
  else {
    // What hurts badly shakes the head too.
    if (taken > v.maxHp / 4 && chance(game.rng, 12.5)) troubleMind(game, v, 1);
    if (v.hp < v.maxHp / 4 && chance(game.rng, 25)) troubleMind(game, v, 1);
  }
  if (by && !slow) retaliate(game, v, by);
  game.world.refreshBeing(v);
}

// ------------------------------------------------------------ death

export function die(game: Game, v: Being, killer: Being | null): void {
  if (isPlayer(v)) playerDies(game, v, killer);
  else mobDies(game, v, killer);
}

function mobDies(game: Game, mob: Mob, killer: Being | null): void {
  const { world, data } = game;
  const room = mob.room;
  world.toRoom(room, 'good', mob.def.death ?? `${mob.Name} tomba sem vida.`);
  world.fx(room, 'die', mob);
  room.mobs.delete(mob);
  mob.fighting = null;
  release(game, mob, room);
  world.announceMob(mob, 'leave', undefined, room);

  const drops: Item[] = [];
  for (const entry of mob.def.loot) {
    if (!chance(game.rng, entry.chance)) continue;
    const item = world.makeItem(entry.item.includes(':') ? entry.item : `${mob.areaId}:${entry.item}`);
    if (item) drops.push(item);
  }
  const gold = mob.def.gold ? between(game.rng, mob.def.gold[0], mob.def.gold[1]) : 0;
  if (mob.has('nocorpse')) {
    for (const item of drops) {
      item.litter = data.tables.litterTicks;
      room.items.push(item);
    }
    if (drops.length) world.toRoom(room, 'item', drops.length === 1 ? `${drops[0]!.Name} cai no chão.` : 'Algumas coisas caem no chão.');
  } else {
    const corpse = world.makeCorpse(mob.name, mob.def.keywords);
    corpse.corpse = { ticksLeft: data.tables.death.mobCorpseTicks, ...(mob.def.meat ? { meat: refKey(mob.areaId, mob.def.meat) } : {}) };
    corpse.contents = drops;
    corpse.gold = gold;
    room.items.push(corpse);
    // Whoever struck the last blow picks up what the creature carried, unless CONFIG says otherwise.
    if (killer && isPlayer(killer) && !killer.gone && killer.room === room && world.canSee(killer)) {
      const loot = setting(killer, 'loot') && drops.length > 0;
      if (loot || (setting(killer, 'gold') && gold > 0)) takeFromContainer(game, killer, room, corpse, loot ? 'tudo' : 'ouro', true);
    }
  }
  world.refreshRoom(room);

  if (killer && isPlayer(killer) && !killer.gone) {
    killer.data.kills++;
    petForages(game, killer, mob);
    // The companions in the room share what the death is worth, the gold that fell loose and the credit for the kill.
    const sharers = shareKillXp(game, killer, mob);
    if (mob.has('nocorpse') && gold > 0) {
      killer.line('item', `Você recolhe ${gold} de ouro.`);
      shareGold(game, killer, gold);
    }
    onKill(game, sharers, mob);
    contractKill(game, sharers, mob);
    // A boss brought down is talked about in the square.
    if (mob.has('boss')) for (const p of sharers) if (!p.gone) gainRenown(game.data.tables, p, game.data.tables.renown.boss);
  }
}

function playerDies(game: Game, p: Player, killer: Being | null): void {
  const { world, data } = game;
  const t = data.tables.death;
  const room = p.room;
  const area = data.areas.find((a) => a.id === room.areaId);
  const by = killer ? killer.Name : p.fellTo;
  p.fellTo = null;
  p.line('bad', by ? `${by} acaba com você. Você morreu!` : 'Você morreu!');
  world.toRoom(room, 'bad', `${p.name} cai ${g(p.gender, 'morto', 'morta')}.`, [p]);
  world.fx(room, 'die', p);
  stopFighting(game, p);
  release(game, p, room);
  closeFight(game, p);

  // Everything carried and worn stays in the body, with the gold of the purse. The body waits where the character
  // is going to wake: nobody has to cross the same danger naked to fetch it.
  const here = areaWake(game, room);
  const dest = here ?? homeRoom(game, p);
  const corpse = world.makeCorpse(p.name, [p.name]);
  corpse.contents = [...p.inventory, ...EQUIP_POSITIONS.map((pos) => p.equipment[pos]).filter((i): i is Item => i !== undefined)];
  corpse.gold = p.data.gold;
  p.inventory = [];
  p.equipment = {};
  p.data.gold = 0;
  const carried = corpse.contents.length > 0 || corpse.gold > 0;
  if (carried) {
    const saveId = `${Date.now().toString(36)}-${corpse.id}`;
    const expiresAt = Date.now() + t.corpseMinutes * 60_000;
    corpse.corpse = { ownerId: p.id, saveId, expiresAt };
    dest.items.push(corpse);
    p.data.corpses.push({ id: saveId, roomId: dest.id, expiresAt, gold: corpse.gold, items: corpse.contents.map((i) => i.save()) });
  }

  let lost = 0;
  if (p.level > t.freeUntilLevel && !area?.gentle) {
    lost = Math.floor(p.data.xp * t.xpLoss);
    p.data.xp -= lost;
  }
  p.data.deaths++;
  // Death washes everything off: blessings and poisons alike.
  p.data.affects = [];
  p.dazed = 0;
  p.steady = 0;
  p.data.mind = Math.max(-100, -Math.abs(p.data.mind) - data.tables.mind.death);
  p.data.hp = 1;
  p.data.position = 'standing';
  p.dirty = true;
  p.vitalsDirty = true;

  world.refreshRoom(dest);
  if (lost > 0) p.line('bad', `Você perdeu ${lost} pontos de experiência.`);
  else p.line('system', area?.gentle ? 'Na escola, morrer não custa experiência.' : `Até o nível ${t.freeUntilLevel}, morrer não custa experiência.`);
  const path = here ? undefined : world.rooms.get(t.path);
  if (!path) {
    wakeIn(game, p, dest);
    world.refreshRoom(room);
    return;
  }
  // The walk of the dead: no way back, and at the end of it the body.
  world.announceEntity(p, 'leave', undefined, room);
  world.place(p, path);
  world.refreshRoom(room);
  if (room.def.dark) world.relight(room);
  world.toRoom(path, 'player', `${p.name} surge na margem, ${g(p.gender, 'pálido', 'pálida')} e sem entender.`, [p]);
  world.announceEntity(p, 'enter');
  look(game, p);
  p.line('system', `${carried ? `O seu corpo espera por você ${inPlace(dest.name)}, com tudo o que você carregava. ` : `Você vai acordar ${inPlace(dest.name)}. `}É só seguir para o NORTE.`, [{ cmd: 'norte', label: 'Seguir para o norte' }]);
  world.sendScene(p);
  void game.save(p);
}

// ------------------------------------------------------------ running away

/** Whether a frightened character can run this way. */
function mayRun(game: Game, p: Player, dir: Direction): boolean {
  const exit = p.room.exits[dir];
  // Nobody runs through a way they have never found.
  const dest = exit && !exit.closed && p.room.sees(dir, p) ? game.world.rooms.get(exit.to) : undefined;
  return !!dest && !dest.def.inn;
}

/** A character runs blind: some tries, each one way out of ten, whether there is anything that way or not. */
export function fleeWay(rng: Rng, tries: number, open: (dir: Direction) => boolean): Direction | null {
  for (let i = 0; i < tries; i++) {
    const dir = DIRECTIONS[between(rng, 0, 9)];
    if (dir && open(dir)) return dir;
  }
  return null;
}

/** Takes a share of the level's experience, never more than was gained in it. Says how much. */
function payFlight(game: Game, p: Player, share: number): number {
  if (game.data.areas.find((a) => a.id === p.room.areaId)?.gentle) return 0;
  const lost = Math.min(p.data.xp, Math.floor(xpToNext(game.data.tables, p.level) * share));
  p.data.xp -= lost;
  p.dirty = p.vitalsDirty = true;
  return lost;
}

/** A character tries to run from the fight. Returns true when it got away. */
export function flee(game: Game, p: Player, auto = false): boolean {
  const { world, data } = game;
  const t = data.tables.flee;
  if (!p.fighting) {
    if (!auto) p.line('plain', 'Você não está lutando.');
    return false;
  }
  if (p.dazed > 0) {
    p.line('bad', 'Você está no chão: primeiro levantar, depois correr!');
    return false;
  }
  if (p.data.move <= 0) {
    p.line('bad', 'Suas pernas não respondem: você está sem fôlego para correr!');
    return false;
  }
  const guard = barsTheWay(p.room);
  if (guard) {
    p.line('bad', `${guard.Name} barra a saída! Não dá para fugir agora.`);
    return false;
  }
  const dir = fleeWay(game.rng, t.tries, (d) => mayRun(game, p, d));
  if (!dir) {
    const cost = chance(game.rng, 100 / t.failOdds) ? payFlight(game, p, t.failCost) : 0;
    p.line('bad', `Você tenta fugir, mas não acha por onde!${cost ? ` O susto custou ${cost} pontos de experiência.` : ''}`);
    world.toRoom(p.room, 'plain', `${p.name} tenta fugir, mas não consegue.`, [p]);
    return false;
  }
  const from = p.room;
  const dest = world.rooms.get(from.exits[dir]!.to)!;
  const lost = payFlight(game, p, t.cost);
  // Who was on the character does not forget it: see `hunt`.
  for (const mob of from.mobs) {
    if (mob.fighting !== p || mob.has('sentinel') || mob.has('passive') || mob.isNpc) continue;
    mob.hunting = p;
    mob.huntSteps = data.tables.hunt.steps;
  }
  stopFighting(game, p);
  release(game, p, from);
  dropAffects(game, p, (a) => a.flags?.includes('sneak') === true);
  p.line('good', `Você foge ${DIR_TEXT[dir].toward}!`);
  closeFight(game, p);
  world.toRoom(from, 'player', `${p.name} foge ${DIR_TEXT[dir].toward}!`, [p]);
  world.announceEntity(p, 'leave', dir, from);
  world.place(p, dest);
  world.toRoom(dest, 'player', `${p.name} chega correndo ${DIR_TEXT[OPPOSITE[dir]].from}.`, [p]);
  world.announceEntity(p, 'enter', OPPOSITE[dir]);
  if (p.hasLight) {
    if (from.def.dark) world.relight(from);
    if (dest.def.dark) for (const o of dest.players) if (o !== p) world.sendScene(o);
  }
  if (lost > 0) p.line('system', `A fuga custou ${lost} pontos de experiência.`);
  look(game, p);
  world.sendScene(p);
  return true;
}

function mobFlees(game: Game, mob: Mob): void {
  const { world } = game;
  const ways = DIRECTIONS.filter((d) => mayWalk(game, mob, d));
  if (!ways.length || mob.has('sentinel') || !chance(game.rng, 50)) return;
  const dir = ways[between(game.rng, 0, ways.length - 1)]!;
  const from = mob.room;
  const dest = world.rooms.get(from.exits[dir]!.to)!;
  world.toRoom(from, 'mob', `${mob.Name} foge ${DIR_TEXT[dir].toward}!`);
  mob.fighting = null;
  release(game, mob, from);
  world.announceMob(mob, 'leave', dir, from);
  from.mobs.delete(mob);
  dest.mobs.add(mob);
  mob.room = dest;
  mob.strayed = !mob.has('wander');
  world.toRoom(dest, 'mob', `${mob.Name} chega correndo ${DIR_TEXT[OPPOSITE[dir]].from}.`);
  world.announceMob(mob, 'enter', OPPOSITE[dir]);
}

// ------------------------------------------------------------ the round

/** Every blow a character gives in a round: the first, the second weapon and what training adds. Fighting tires, more with a loaded bag. */
function playerRound(game: Game, p: Player, v: Being): void {
  const { tables } = game.data;
  const on = (): boolean => p.fighting === v && v.hp > 0 && v.room === p.room && inRoom(v) && p.hp > 0;
  const tired = p.data.move < tables.combat.tired;
  oneAttack(game, p, v);
  let bonus = 0;
  if (p.equipment.dual) {
    const hand = knownPassive(game, p, 'dual-wield')?.known ?? 0;
    bonus = tired ? -20 : Math.floor(hand / 10);
    if (on() && passive(game, p, 'dual-wield', undefined, tired ? -20 : 0)) oneAttack(game, p, v, p.equipment.dual);
  } else if (tired) bonus = -20;
  if (on() && passive(game, p, 'second-attack', undefined, bonus)) oneAttack(game, p, v);
  if (on() && passive(game, p, 'third-attack', undefined, 1.5 * bonus)) oneAttack(game, p, v);
  // The animal at the heels of a character has its go too.
  if (on()) petRound(game, p, v);
  const step = tables.moveCost[p.room.def.scene?.kind ?? 'street'] ?? 1;
  p.data.move = Math.max(0, p.data.move - Math.max(1, Math.floor(step * loadFactor(tables, p.load, carryLimit(tables, p.attr('str'))))));
  if (p.data.move <= 0 && !tired) p.line('bad', 'Você está sem fôlego.');
  p.dirty = p.vitalsDirty = true;
}

/** Every blow a creature gives in a round: one of its own kind or a plain one, and the ones it has time for. */
function mobRound(game: Game, mob: Mob, v: Being): void {
  const on = (): boolean => mob.fighting === v && v.hp > 0 && v.room === mob.room && inRoom(v) && mob.hp > 0;
  mob.fightRounds++;
  bossRound(game, mob);
  // One of its own blows takes the place of the plain one.
  if (mob.def.attacks.length && special(game, mob, v)) return;
  oneAttack(game, mob, v);
  const more = mob.def.blows ?? (chance(game.rng, mob.level) ? 1 : 0);
  for (let i = 0; i < more && on(); i++) oneAttack(game, mob, v);
  if (on()) mobTricks(game, mob, v);
}

/** One combat round: everyone in a fight attacks, then the frightened run and the loyal join in. */
export function combatRound(game: Game): void {
  const { world } = game;
  const fighters: Being[] = [];
  for (const p of world.players.values()) if (p.fighting) fighters.push(p);
  for (const room of world.rooms.values()) for (const m of room.mobs) if (m.fighting) fighters.push(m);

  for (const a of fighters) {
    const v = a.fighting;
    if (!v || a.hp <= 0 || !inRoom(a)) continue;
    if (v.hp <= 0 || !inRoom(v) || v.room !== a.room) {
      stopFighting(game, a);
      continue;
    }
    // Knocked down: the round goes into getting up.
    if (a.dazed > 0) {
      a.dazed--;
      if (a.dazed === 0) a.steady = 3;
      if (isPlayer(a)) a.line('bad', a.dazed > 0 ? 'Você ainda está no chão!' : 'Você se levanta, ainda sem equilíbrio.');
      else world.toRoom(a.room, 'plain', a.dazed > 0 ? `${a.Name} tenta se levantar.` : `${a.Name} se põe de pé.`);
      continue;
    }
    if (a.steady > 0) a.steady--;
    if (isPlayer(a)) playerRound(game, a, v);
    else if (!a.asleep) mobRound(game, a, v);
  }

  for (const b of fighters) {
    if (b.hp <= 0 || !b.fighting || !inRoom(b)) continue;
    if (isPlayer(b)) {
      if (b.data.wimpy > 0 && b.hp < b.data.wimpy) {
        b.line('bad', 'A covardia fala mais alto!');
        flee(game, b, true);
      }
    } else if (b.has('wimpy') && b.hp < b.maxHp * 0.25 && b.dazed <= 0) mobFlees(game, b);
  }

  // Creatures that stand by their own kind.
  for (const room of world.rooms.values()) {
    if (!room.players.size) continue;
    for (const mob of room.mobs) {
      if (mob.fighting || !mob.has('assist') || mob.asleep) continue;
      const friend = [...room.mobs].find((m) => m !== mob && m.key === mob.key && m.fighting && isPlayer(m.fighting));
      if (!friend?.fighting) continue;
      world.toRoom(room, 'mob', `${mob.Name} vem em socorro!`);
      setFighting(game, mob, friend.fighting);
    }
  }
}
