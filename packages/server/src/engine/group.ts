import type { GroupMsg } from '@aurinor/shared';
import type { Game } from '../game';
import { hpPercent, isPlayer } from '../world/being';
import type { Mob } from '../world/mob';
import type { Player } from '../world/player';
import { gainXp } from './advance';
import { startFight } from './combat';
import { rememberKill, timesKilled } from './prey';
import { killFactor, mobXp, repeatFactor } from './rules';

/** People who walk and fight together. The leader is the one the others follow. */
export class Group {
  readonly members: Player[];
  constructor(public leader: Player) {
    this.members = [leader];
  }
}

function touch(group: Group): void {
  for (const m of group.members) m.groupDirty = true;
}

/** Everyone who walks behind `p`. */
export function followers(game: Game, p: Player): Player[] {
  return [...game.world.players.values()].filter((o) => o.following === p);
}

/** The companions of `p` that are in the same room, `p` included. Alone, just `p`. */
export function groupHere(p: Player): Player[] {
  if (!p.group) return [p];
  return p.group.members.filter((m) => m === p || (m.room === p.room && !m.gone));
}

export function sameGroup(a: Player, b: Player): boolean {
  return a === b || (a.group !== null && a.group === b.group);
}

/** Why `p` cannot start walking behind `target`, or null when it can. */
export function whyNotFollow(p: Player, target: Player): string | null {
  if (target === p) return null;
  // Nobody follows somebody who is, down the line, following them.
  for (let at: Player | null = target; at; at = at.following) {
    if (at === p) return `${target.name} já segue você: um dos dois tem de ir na frente.`;
  }
  return null;
}

export function follow(game: Game, p: Player, target: Player): void {
  if (p.following === target) return void p.line('plain', `Você já segue ${target.name}.`);
  if (p.following) stopFollowing(game, p);
  p.following = target;
  p.line('good', `Você passa a seguir ${target.name}.`);
  target.line('player', `${p.name} passa a seguir você.`, sameGroup(p, target) ? [] : [{ cmd: `agrupar ${p.name}`, label: 'Pôr no grupo' }]);
  game.world.toRoom(p.room, 'plain', `${p.name} passa a seguir ${target.name}.`, [p, target]);
  // Following is how an invitation is accepted.
  const leads = !target.following && (!target.group || target.group.leader === target);
  if (target.invited.delete(p.id) && leads && (target.group?.members.length ?? 1) < game.data.tables.group.maxSize) join(game, target, p);
  // What a tap on each other offers has changed.
  else game.world.refreshRoom(p.room);
}

/** Stops walking behind somebody. Whoever leaves the leader leaves the group too. */
export function stopFollowing(game: Game, p: Player, quiet = false): void {
  const target = p.following;
  if (!target) return;
  p.following = null;
  if (!quiet) {
    p.line('plain', `Você deixa de seguir ${target.name}.`);
    if (!target.gone) target.line('plain', `${p.name} deixa de seguir você.`);
  }
  if (p.group && p.group.leader === target) leaveGroup(game, p, quiet);
  else if (!p.gone) game.world.refreshRoom(p.room);
}

/** The leader takes somebody who is following into the group. */
export function join(game: Game, leader: Player, member: Player): void {
  const group = leader.group ?? new Group(leader);
  leader.group = group;
  if (member.group && member.group !== group) leaveGroup(game, member, true);
  if (!group.members.includes(member)) group.members.push(member);
  member.group = group;
  member.line('good', `Você agora faz parte do grupo de ${leader.name}.`);
  for (const m of group.members) if (m !== member) m.line('good', `${member.name} entra para o grupo.`);
  touch(group);
  refreshScenes(game, group.members);
}

/** Takes `p` out of its group. A group cannot go on without its leader, or with one person. */
export function leaveGroup(game: Game, p: Player, quiet = false): void {
  const group = p.group;
  if (!group) return;
  const before = [...group.members];
  if (group.leader === p || group.members.length <= 2) {
    for (const m of group.members) {
      m.group = null;
      m.groupDirty = true;
      if (!quiet || m !== p) m.line('system', group.leader === p ? (m === p ? 'Você desfaz o grupo.' : `${p.name} desfez o grupo.`) : m === p ? 'Você sai do grupo.' : `${p.name} saiu do grupo. O grupo se desfez.`);
    }
    group.members.length = 0;
  } else {
    group.members.splice(group.members.indexOf(p), 1);
    p.group = null;
    p.groupDirty = true;
    if (!quiet) p.line('system', 'Você sai do grupo.');
    for (const m of group.members) m.line('system', `${p.name} saiu do grupo.`);
    touch(group);
  }
  refreshScenes(game, before);
}

/** The miniatures carry the mark of who is a companion: redraw them where it changed. */
function refreshScenes(game: Game, players: Player[]): void {
  const rooms = new Set(players.filter((m) => !m.gone).map((m) => m.room));
  for (const room of rooms) game.world.refreshRoom(room);
}

/** The character is leaving the world: nobody keeps following it, and its group lets go. */
export function leaveWorld(game: Game, p: Player): void {
  for (const f of followers(game, p)) {
    f.following = null;
    f.line('system', `${p.name} se foi. Você não segue mais ninguém.`);
  }
  p.following = null;
  leaveGroup(game, p, true);
}

/** Companions stand by each other: whoever is free joins the fight of a companion in the same room. */
export function assistRound(game: Game): void {
  for (const p of game.world.players.values()) {
    if (!p.group || p.fighting || p.dazed > 0 || p.data.position !== 'standing' || p.data.autoAssist === false || p.linkDeadAt !== null) continue;
    const friend = p.group.members.find((m) => m !== p && m.room === p.room && m.fighting && !isPlayer(m.fighting) && m.fighting.room === p.room && m.fighting.hp > 0);
    if (!friend?.fighting) continue;
    p.line('hit', `Você entra na luta ao lado de ${friend.name}!`);
    game.world.toRoom(p.room, 'plain', `${p.name} entra na luta ao lado de ${friend.name}!`, [p]);
    startFight(game, p, friend.fighting);
  }
}

/** What the group panel of `p` shows. */
export function groupView(p: Player): GroupMsg {
  const group = p.group;
  if (!group) return { t: 'group', members: [] };
  return {
    t: 'group',
    members: group.members.map((m) => ({
      name: m.name,
      level: m.level,
      hp: hpPercent(m),
      mana: Math.max(0, Math.min(100, Math.round((m.data.mana / Math.max(1, m.maxMana)) * 100))),
      ...(m === group.leader ? { leader: true } : {}),
      ...(m === p ? { self: true } : {}),
      here: m.room === p.room,
    })),
  };
}

/** What a creature is worth to this character: by its level, and by how many of it the character has killed lately. */
function worthTo(game: Game, p: Player, mob: Mob): number {
  const { tables } = game.data;
  return (mob.def.xp ?? mobXp(tables, mob.level)) * killFactor(p.level, mob.level) * repeatFactor(tables, timesKilled(p, mob.key));
}

/** A blow of `p` took this much life from a creature: it is worth its part of it, there and then. The sum is told when the fight ends. */
export function payBlow(game: Game, p: Player, mob: Mob, taken: number): void {
  if (taken <= 0) return;
  mob.blows.add(p.id);
  // One creature never pays more than its health once over, however many times somebody comes back to it.
  const share = Math.min(1 - mob.paid, taken / mob.maxHp);
  if (share <= 0) return;
  mob.paid += share;
  p.xpRest += worthTo(game, p, mob) * game.data.tables.fightXp.blows * share;
  const whole = Math.floor(p.xpRest + 1e-9);
  if (whole <= 0) return;
  p.xpRest -= whole;
  p.fightXp += whole;
  gainXp(game, p, whole, true);
}

/** `p` is out of the fight before its end: says what the blows were worth. */
export function closeFight(game: Game, p: Player): void {
  if (p.fightXp > 0 && p.level < game.data.tables.levelCap) p.line('plain', `A luta não terminou, mas rendeu ${p.fightXp} pontos de experiência.`);
  p.fightXp = 0;
}

/**
 * A creature died. Each blow has already paid whoever gave it; what the death itself is worth is split evenly among the
 * companions in the room, half a part to who did not fight. Who is too far in level from the leader gets none.
 */
export function shareKillXp(game: Game, killer: Player, mob: Mob): Player[] {
  const { tables } = game.data;
  const leader = killer.group?.leader ?? killer;
  const sharers = groupHere(killer).filter((m) => m === killer || (m.hp > 0 && Math.abs(m.level - leader.level) <= tables.group.levels));
  for (const m of sharers) {
    const fought = mob.blows.has(m.id) || m.fighting === mob || m === killer;
    const times = timesKilled(m, mob.key);
    const xp = Math.round((worthTo(game, m, mob) * (1 - tables.fightXp.blows) * (fought ? 1 : tables.group.idle)) / sharers.length);
    const before = m.fightXp;
    m.fightXp = 0;
    // The word of the whole fight: what the blows paid along the way and what the death adds.
    if (before + xp > 0) m.line('good', `Você ganha ${before + xp} pontos de experiência.`);
    else if (times >= tables.repeat.limit) m.line('plain', 'Você já abateu tantos destes que não há mais o que aprender. Procure outra caça por um tempo.');
    gainXp(game, m, xp, true);
    if (fought) rememberKill(game, m, mob.key);
  }
  return sharers;
}

/** Gold that came into `p`'s hands from a kill: the companions in the room get equal parts, and the odd coins stay with `p`. */
export function shareGold(game: Game, p: Player, amount: number, quiet = false): void {
  const sharers = groupHere(p);
  if (sharers.length <= 1 || amount < sharers.length) {
    p.data.gold += amount;
    p.dirty = p.vitalsDirty = true;
    return;
  }
  const each = Math.floor(amount / sharers.length);
  for (const m of sharers) {
    m.data.gold += m === p ? amount - each * (sharers.length - 1) : each;
    m.dirty = m.vitalsDirty = true;
    if (m !== p) m.line('item', `${p.name} divide o ouro: ${each} para você.`);
  }
  if (!quiet) p.line('item', `Você divide o ouro com o grupo: ${each} para cada um.`);
}
