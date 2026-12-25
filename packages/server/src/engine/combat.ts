import { setting } from '../commands/config';
import { takeFromContainer } from '../commands/items';
import { DIRECTIONS, type Direction } from '@aurinor/shared';
import { look } from '../commands/look';
import type { Game } from '../game';
import { DIR_TEXT, OPPOSITE, g, inPlace } from '../text/pt';
import { isPlayer, type Being } from '../world/being';
import { EQUIP_POSITIONS, type Item } from '../world/item';
import { Mob } from '../world/mob';
import type { Player } from '../world/player';
import { absorbOf, hasFlag } from '../world/affects';
import type { Room } from '../world/world';
import { areaWake, homeRoom, wakeIn } from './death';
import { payBlows, shareGold, shareKillXp } from './group';
import { onKill } from './quests';
import { addAffect, reveal, wake } from './affects';
import { needMod } from './needs';
import { passive, practiceWeapon, proficiencyMod } from './skills';
import { barsTheWay, bossRound, special } from './specials';
import { contractKill } from './contracts';
import { petForages, petRound } from './pets';
import { gainRenown, shiftAlign, smite } from './standing';
import { strike } from './strike';
import { attrBonus, between, blowTier, chance, hitChance, playerAttack, refKey, roll, xpToNext } from './rules';

// ------------------------------------------------------------ numbers

export function attackOf(game: Game, b: Being): number {
  if (!isPlayer(b)) return b.attack;
  const weapon = b.equipment.wield?.def.weapon;
  const attrs = { str: b.attr('str'), int: b.attr('int'), wis: b.attr('wis'), dex: b.attr('dex'), con: b.attr('con') };
  return playerAttack(game.data.classes[b.rec.cls], b.level, attrs, weapon?.kind === 'pierce') + proficiencyMod(game, b) + b.mod('hit') + needMod(game, b, 'hit');
}

export function defenseOf(game: Game, b: Being): number {
  if (!isPlayer(b)) return b.defense;
  const style = b.data.style ? game.data.tables.styles[b.data.style].armor : 0;
  return b.mod('armor') + attrBonus(b.attr('dex')) + (game.data.races[b.rec.race]?.traits.defense ?? 0) + needMod(game, b, 'armor') + style;
}

/** What a character's plain blow is made of: the dice of the weapon, the attribute behind it and what is added to the roll. */
export function blowOf(game: Game, p: Player): { dice: [number, number]; attr: 'str' | 'dex'; bonus: number } {
  const weapon = p.equipment.wield?.def.weapon;
  // A point finds its way by skill, not by weight: piercing weapons take dexterity, like their attack does.
  const attr = weapon?.kind === 'pierce' ? 'dex' : 'str';
  return { dice: weapon?.dice ?? game.data.tables.combat.bareHands, attr, bonus: attrBonus(p.attr(attr)) + p.mod('dam') };
}

export function rollDamage(game: Game, b: Being): number {
  if (!isPlayer(b)) return Math.max(1, Math.round((roll(game.rng, b.damage[0], b.damage[1]) + b.damage[2]) * b.rage));
  const { dice, bonus } = blowOf(game, b);
  const dealt = b.data.style ? game.data.tables.styles[b.data.style].dealt : 1;
  return Math.max(1, Math.round((roll(game.rng, dice[0], dice[1]) + bonus) * dealt));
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

/** The verb of a blow that takes close to half a life, and of a critical hit whatever it takes. */
export const CRIT = 'MASSACRA';
/** The words of a blow, from the scratch up, by what gives it. See `blowTier`. */
const BLOW = {
  slash: ['arranha', 'corta', 'fere', 'rasga', 'retalha', 'DILACERA', CRIT],
  pierce: ['arranha', 'espeta', 'fere', 'fura', 'perfura', 'TRESPASSA', CRIT],
  blunt: ['cutuca', 'acerta', 'golpeia', 'castiga', 'arrebenta', 'ESMAGA', CRIT],
  creature: ['arranha', 'acerta', 'fere', 'machuca', 'castiga', 'DILACERA', CRIT],
} as const;
/** From this step on, the blow is said with an exclamation mark. */
const LOUD = 4;

/** The verb of a plain blow. Bare hands bruise, like a club does. */
function blowVerb(a: Being, tier: number): string {
  return BLOW[isPlayer(a) ? (a.equipment.wield?.def.weapon?.kind ?? 'blunt') : 'creature'][tier]!;
}

function oneAttack(game: Game, a: Being, v: Being): void {
  const { world } = game;
  const room = a.room;
  if (isPlayer(a)) reveal(game, a, false);
  const asleep = isPlayer(v) ? v.data.position === 'sleeping' : v.asleep;
  // Whoever is known as good strikes truer at what is evil.
  const zeal = isPlayer(a) && !isPlayer(v) ? smite(game.data.tables, a, v) : 0;
  const percent = asleep ? 100 : hitChance(game.data.tables, attackOf(game, a) + zeal, defenseOf(game, v));
  if (!chance(game.rng, percent)) {
    if (isPlayer(a)) a.line('miss', `Você erra ${v.name}.`);
    if (isPlayer(v)) v.line('miss', `${a.Name} erra você.`);
    world.toRoom(room, 'miss', `${a.Name} erra ${v.name}.`, [a, v]);
    if (isPlayer(a)) practiceWeapon(game, a, false);
    world.fx(room, 'miss', v, a);
    // Even a miss is a provocation.
    retaliate(game, v, a);
    return;
  }
  // A trained body gets out of the way, a trained hand turns the blade aside.
  if (isPlayer(v) && !asleep && v.dazed <= 0) {
    const how = passive(game, v, 'dodge', a) ? 'dodge' : v.equipment.wield && passive(game, v, 'parry', a) ? 'parry' : null;
    if (how) {
      v.line('miss', how === 'dodge' ? `Você se esquiva do golpe de ${a.name}.` : `Você apara o golpe de ${a.name}.`);
      if (isPlayer(a)) a.line('miss', how === 'dodge' ? `${v.name} se esquiva do seu golpe.` : `${v.name} apara o seu golpe.`);
      world.toRoom(room, 'miss', how === 'dodge' ? `${v.name} se esquiva do golpe de ${a.name}.` : `${v.name} apara o golpe de ${a.name}.`, [a, v]);
      world.fx(room, 'miss', v, a);
      retaliate(game, v, a);
      return;
    }
  }
  const { amount, crit } = strike(game, a, v, rollDamage(game, a) * (asleep ? 2 : 1));
  const tier = blowTier(amount, v.maxHp);
  // Whoever asked for numbers reads the damage beside the blow.
  const count = (p: Player): string => (setting(p, 'damage') ? ` [${amount}]` : '');
  const verb = crit ? CRIT : blowVerb(a, tier);
  const tail = crit ? '! Acerto crítico.' : tier >= LOUD ? '!' : '.';
  if (isPlayer(a)) a.line('hit', `Você ${verb} ${v.name}${tail}${count(a)}`);
  if (isPlayer(v)) v.line('damage', `${a.Name} ${verb} você${tail}${count(v)}`);
  world.toRoom(room, 'plain', `${a.Name} ${verb} ${v.name}${tail}`, [a, v]);
  if (isPlayer(a)) practiceWeapon(game, a, true);
  hurt(game, v, amount, a);
  if (isPlayer(a) && v instanceof Mob && v.hp > 0 && v.room.mobs.has(v)) envenom(game, a, v);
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
  // What a blow takes counts for whoever gave it, even if the fight is never finished. See `payBlows`.
  if (by && isPlayer(by) && v instanceof Mob) v.blows.set(by.id, (v.blows.get(by.id) ?? 0) + Math.min(taken, v.hp));
  v.hp = Math.max(0, v.hp - taken);
  game.world.fx(room, 'hit', v, by ?? undefined);
  for (const p of room.players) if (p.fighting === v) p.vitalsDirty = true;
  if (v.hp <= 0) return die(game, v, by);
  if (v instanceof Mob) wake(game, v);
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
    shiftAlign(game.data.tables, killer, -Math.round(mob.def.align / 20));
    // The companions in the room share the experience, the gold that fell loose and the credit for the kill.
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
  p.line('bad', killer ? `${killer.Name} acaba com você. Você morreu!` : 'Você morreu!');
  world.toRoom(room, 'bad', `${p.name} cai ${g(p.gender, 'morto', 'morta')}.`, [p]);
  world.fx(room, 'die', p);
  stopFighting(game, p);
  release(game, p, room);
  payBlows(game, p, room);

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
    lost = Math.min(p.data.xp, Math.floor(xpToNext(data.tables, p.level) * t.xpLoss));
    p.data.xp -= lost;
  }
  p.data.deaths++;
  // Death washes everything off: blessings and poisons alike.
  p.data.affects = [];
  p.dazed = 0;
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

function wayOut(game: Game, b: Being): Direction | null {
  const options = DIRECTIONS.filter((dir) => {
    const exit = b.room.exits[dir];
    // Nobody runs through a way they have never found.
    const known = exit && (isPlayer(b) ? b.room.sees(dir, b) : !exit.hidden);
    const dest = exit && known && !exit.closed ? game.world.rooms.get(exit.to) : undefined;
    if (!dest || dest.def.inn) return false;
    // Creatures keep to their area and out of the places where nobody fights.
    return isPlayer(b) || (dest.areaId === b.areaId && !dest.def.safe);
  });
  return options.length ? options[between(game.rng, 0, options.length - 1)]! : null;
}

/** A character tries to run from the fight. Returns true when it got away. */
export function flee(game: Game, p: Player, auto = false): boolean {
  const { world, data } = game;
  if (!p.fighting) {
    if (!auto) p.line('plain', 'Você não está lutando.');
    return false;
  }
  if (p.dazed > 0) {
    p.line('bad', 'Você está no chão: primeiro levantar, depois correr!');
    return false;
  }
  const guard = barsTheWay(p.room);
  if (guard) {
    p.line('bad', `${guard.Name} barra a saída! Não dá para fugir agora.`);
    return false;
  }
  const dir = wayOut(game, p);
  const percent = Math.max(20, Math.min(95, data.tables.combat.fleeChance + 5 * attrBonus(p.attr('dex'))));
  if (!dir || !chance(game.rng, percent)) {
    p.line('bad', dir ? 'Você tenta fugir, mas não acha por onde!' : 'Não há para onde fugir!');
    world.toRoom(p.room, 'plain', `${p.name} tenta fugir, mas não consegue.`, [p]);
    return false;
  }
  const from = p.room;
  const dest = world.rooms.get(from.exits[dir]!.to)!;
  stopFighting(game, p);
  release(game, p, from);
  p.line('good', `Você foge ${DIR_TEXT[dir].toward}!`);
  payBlows(game, p, from);
  world.toRoom(from, 'player', `${p.name} foge ${DIR_TEXT[dir].toward}!`, [p]);
  world.announceEntity(p, 'leave', dir, from);
  world.place(p, dest);
  world.toRoom(dest, 'player', `${p.name} chega correndo ${DIR_TEXT[OPPOSITE[dir]].from}.`, [p]);
  world.announceEntity(p, 'enter', OPPOSITE[dir]);
  if (p.hasLight) {
    if (from.def.dark) world.relight(from);
    if (dest.def.dark) for (const o of dest.players) if (o !== p) world.sendScene(o);
  }
  const area = data.areas.find((a) => a.id === from.areaId);
  if (!area?.gentle) {
    const lost = Math.min(p.data.xp, Math.floor(xpToNext(data.tables, p.level) * data.tables.combat.fleeXpLoss));
    if (lost > 0) {
      p.data.xp -= lost;
      p.line('system', `A fuga custou ${lost} pontos de experiência.`);
    }
  }
  look(game, p);
  world.sendScene(p);
  return true;
}

function mobFlees(game: Game, mob: Mob): void {
  const { world } = game;
  const dir = wayOut(game, mob);
  if (!dir || mob.has('sentinel') || !chance(game.rng, 50)) return;
  const from = mob.room;
  const dest = world.rooms.get(from.exits[dir]!.to)!;
  world.toRoom(from, 'mob', `${mob.Name} foge ${DIR_TEXT[dir].toward}!`);
  mob.fighting = null;
  release(game, mob, from);
  world.announceMob(mob, 'leave', dir, from);
  from.mobs.delete(mob);
  dest.mobs.add(mob);
  mob.room = dest;
  world.toRoom(dest, 'mob', `${mob.Name} chega correndo ${DIR_TEXT[OPPOSITE[dir]].from}.`);
  world.announceMob(mob, 'enter', OPPOSITE[dir]);
}

// ------------------------------------------------------------ the round

/** One combat round: everyone in a fight attacks once, then the frightened run and the loyal join in. */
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
      if (isPlayer(a)) a.line('bad', a.dazed > 0 ? 'Você ainda está no chão!' : 'Você se levanta, ainda zonzo.');
      else world.toRoom(a.room, 'plain', a.dazed > 0 ? `${a.Name} tenta se levantar.` : `${a.Name} se põe de pé.`);
      continue;
    }
    if (a instanceof Mob) {
      if (a.asleep) continue;
      a.fightRounds++;
      bossRound(game, a);
      // One of its own blows takes the place of the plain one.
      if (a.def.attacks.length && special(game, a, v)) continue;
    }
    oneAttack(game, a, v);
    if (isPlayer(a) && a.fighting === v && v.hp > 0 && inRoom(v) && a.hp > 0 && passive(game, a, 'second-attack')) oneAttack(game, a, v);
    // The animal at the heels of a character has its go too.
    if (isPlayer(a) && a.fighting === v && v.hp > 0 && inRoom(v) && a.hp > 0) petRound(game, a, v);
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
