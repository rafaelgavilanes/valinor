import type { MobAttack, SkillEffect } from '../data/schema';
import type { Game } from '../game';
import { capitalize } from '../text/pt';
import type { Affect } from '../world/affects';
import { isPlayer, type Being } from '../world/being';
import { Mob } from '../world/mob';
import type { Player } from '../world/player';
import { addAffect } from './affects';
import { hurt, setFighting } from './combat';
import { chance, roll } from './rules';

/**
 * What a creature does in a fight besides the plain blow: the blows written in its `attacks`,
 * and, for a chief, the help it calls and the fury of its last quarter.
 */

function fill(text: string, mob: Mob, target?: Being): string {
  return capitalize(text.replaceAll('$n', mob.name).replaceAll('$N', target?.name ?? 'alguém'));
}

/** The characters in the room that are in this fight: whoever hits a creature, or is hit by one. */
function foes(mob: Mob): Player[] {
  return [...mob.room.players].filter((p) => !p.gone && p.hp > 0 && (p.fighting instanceof Mob || [...mob.room.mobs].some((m) => m.fighting === p)));
}

function affectOf(mob: Mob, attack: MobAttack, e: Extract<SkillEffect, { type: 'affect' }>): Affect {
  const mods: NonNullable<Affect['mods']> = { ...e.mods };
  for (const [name, per] of Object.entries(e.modsPerLevel ?? {})) {
    const key = name as keyof typeof mods;
    mods[key] = (mods[key] ?? 0) + (per ?? 0) * mob.level;
  }
  const dot = e.dot !== undefined || e.dotPerLevel ? Math.max(1, Math.round((e.dot ?? 0) + e.dotPerLevel * mob.level)) : undefined;
  return {
    id: `mob:${attack.name}`,
    name: e.name,
    ticks: Math.max(1, Math.round(e.ticks + e.ticksPerLevel * mob.level)),
    ...(Object.keys(mods).length ? { mods } : {}),
    ...(e.flags.length ? { flags: [...e.flags] } : {}),
    ...(e.absorb ? { absorb: e.absorb } : {}),
    ...(dot ? { dot } : {}),
    ...(e.wearOff ? { wearOff: e.wearOff } : {}),
  };
}

function apply(game: Game, mob: Mob, attack: MobAttack, target: Being): void {
  for (const e of attack.effects) {
    // The blow may have killed, or sent the target running.
    if (target !== mob && (target.hp <= 0 || target.room !== mob.room)) return;
    switch (e.type) {
      case 'damage': {
        const amount = (roll(game.rng, e.dice![0], e.dice![1]) + e.perLevel * mob.level) * (e.times + e.timesPerLevel * mob.level);
        hurt(game, target, Math.max(1, Math.round(amount)), mob);
        break;
      }
      case 'heal': {
        const on = attack.target === 'self' ? mob : target;
        on.hp = Math.min(on.maxHp, on.hp + Math.round(roll(game.rng, e.dice[0], e.dice[1]) + e.perLevel * mob.level));
        game.world.fx(on.room, 'heal', on, mob);
        game.world.refreshBeing(on);
        break;
      }
      case 'affect':
        addAffect(game, e.on === 'self' || attack.target === 'self' ? mob : target, affectOf(mob, attack, e));
        break;
      case 'daze':
        target.dazed = Math.max(target.dazed, e.rounds);
        if (isPlayer(target)) target.line('bad', 'Você vai ao chão!');
        break;
      default:
        break;
    }
  }
}

/** The creature uses one of its own blows this round, in place of the plain one. Returns false when it used none. */
export function special(game: Game, mob: Mob, enemy: Being): boolean {
  for (const [name, left] of mob.cooldowns) {
    if (left <= 1) mob.cooldowns.delete(name);
    else mob.cooldowns.set(name, left - 1);
  }
  for (const attack of mob.def.attacks) {
    if (mob.cooldowns.has(attack.name)) continue;
    if (attack.below !== undefined && mob.hp * 100 >= mob.maxHp * attack.below) continue;
    if (!chance(game.rng, attack.chance)) continue;
    if (attack.cooldown > 0) mob.cooldowns.set(attack.name, attack.cooldown + 1);
    const { world } = game;
    const room = mob.room;
    if (attack.target === 'self') {
      world.toRoom(room, 'mob', fill(attack.msg.room, mob));
      apply(game, mob, attack, mob);
    } else if (attack.target === 'all') {
      world.toRoom(room, 'damage', fill(attack.msg.room, mob));
      world.fx(room, 'cast', mob, mob);
      for (const p of foes(mob)) apply(game, mob, attack, p);
    } else {
      if (isPlayer(enemy)) enemy.line('damage', fill(attack.msg.victim ?? attack.msg.room.replaceAll('$N', 'você'), mob, enemy));
      world.toRoom(room, 'plain', fill(attack.msg.room, mob, enemy), isPlayer(enemy) ? [enemy] : []);
      apply(game, mob, attack, enemy);
    }
    return true;
  }
  return false;
}

/** A chief looks at its own health: calls the guard at each mark, and loses its temper near the end. */
export function bossRound(game: Game, mob: Mob): void {
  const boss = mob.def.boss;
  if (!boss) return;
  const { world } = game;
  const room = mob.room;
  const percent = (mob.hp * 100) / mob.maxHp;
  const summon = boss.summon;
  if (summon) {
    const area = game.data.areas.find((a) => a.id === mob.areaId);
    const def = area?.mobs[summon.mob];
    for (const mark of summon.at) {
      if (percent > mark || mob.called.has(mark) || !def) continue;
      mob.called.add(mark);
      world.toRoom(room, 'damage', fill(summon.text ?? '$n berra por socorro, e a guarda responde!', mob));
      const targets = foes(mob);
      for (let i = 0; i < summon.count; i++) {
        const guard = new Mob(`${mob.areaId}:${summon.mob}`, def, room, -1, game.data.tables);
        guard.calledBy = mob;
        room.mobs.add(guard);
        world.announceMob(guard, 'enter');
        const target = targets.length ? targets[i % targets.length]! : mob.fighting;
        if (target) setFighting(game, guard, target);
      }
    }
  }
  if (boss.enrage && !mob.enraged && percent < boss.enrage.below) {
    mob.enraged = true;
    world.toRoom(room, 'damage', fill(boss.enrage.text ?? '$n espuma de raiva e bate com o dobro da fúria!', mob));
  }
}

/** The chief that still bars the way out of this room, if any: nobody runs in the first rounds of its fight. */
export function barsTheWay(room: { mobs: Set<Mob> }): Mob | null {
  for (const mob of room.mobs) {
    const rounds = mob.def.boss?.noFlee ?? 0;
    if (rounds > 0 && mob.fighting && mob.fightRounds < rounds) return mob;
  }
  return null;
}

/**
 * Once a minute: a chief that is back to full health forgets the fight, and the guards it called,
 * left with nobody to hit, go back to where they came from.
 */
export function tickSpecials(game: Game): void {
  const { world } = game;
  for (const room of world.rooms.values()) {
    for (const mob of [...room.mobs]) {
      if (mob.fighting) continue;
      mob.fightRounds = 0;
      mob.cooldowns.clear();
      if (mob.hp >= mob.maxHp) {
        mob.called.clear();
        mob.enraged = false;
      }
      if (mob.calledBy && !mob.calledBy.fighting) {
        room.mobs.delete(mob);
        world.toRoom(room, 'mob', `${mob.Name} volta para o seu posto.`);
        world.announceMob(mob, 'leave', undefined, room);
      }
    }
  }
}
