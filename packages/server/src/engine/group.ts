import type { GroupMsg } from '@aurinor/shared';
import type { Game } from '../game';
import { hpPercent, isPlayer } from '../world/being';
import type { Mob } from '../world/mob';
import type { Player } from '../world/player';
import type { Room } from '../world/world';
import { gainXp } from './advance';
import { startFight } from './combat';
import { killXp, mobXp } from './rules';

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

/** What is left to pay for a creature, once the fights nobody finished took their part. */
function worthOf(game: Game, mob: Mob): number {
  const { tables } = game.data;
  return (mob.def.xp ?? mobXp(tables, mob.level)) * (1 - tables.unfinishedXp * mob.paid);
}

/**
 * `p` leaves a fight that is not over, running or dead: the blows given are worth their part of the creature.
 * One creature never pays more than its health once over, however many times somebody comes back to it, and what
 * it pays this way comes off what its death is worth.
 */
export function payBlows(game: Game, p: Player, room: Room): void {
  const { tables } = game.data;
  let xp = 0;
  for (const mob of room.mobs) {
    const dealt = mob.blows.get(p.id) ?? 0;
    mob.blows.delete(p.id);
    if (dealt <= 0 || mob.has('passive')) continue;
    const share = Math.min(1 - mob.paid, dealt / mob.maxHp);
    xp += killXp((mob.def.xp ?? mobXp(tables, mob.level)) * tables.unfinishedXp * share, p.level, mob.level);
    mob.paid += share;
  }
  if (xp <= 0) return;
  p.line('plain', 'A luta não terminou, mas ensinou alguma coisa.');
  gainXp(game, p, xp);
}

/**
 * A creature died: whoever struck the last blow and the companions in the room share what it was worth.
 * The total grows a little with each companion and is split by level; then each one's share goes through the usual
 * adjustment for the difference of level to the creature.
 */
export function shareKillXp(game: Game, killer: Player, mob: Mob): Player[] {
  const { tables } = game.data;
  const base = worthOf(game, mob);
  const sharers = groupHere(killer).filter((m) => m.hp > 0);
  if (sharers.length <= 1) {
    gainXp(game, killer, killXp(base, killer.level, mob.level));
    return [killer];
  }
  const bonus = Math.min(tables.group.maxBonus, tables.group.xpBonusPerMember * (sharers.length - 1));
  const levels = sharers.reduce((sum, m) => sum + m.level, 0);
  for (const m of sharers) {
    const share = (base * (1 + bonus) * m.level) / levels;
    gainXp(game, m, Math.max(1, killXp(share, m.level, mob.level)));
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
