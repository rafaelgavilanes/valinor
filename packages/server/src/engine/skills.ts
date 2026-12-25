import { barsTheWay } from './specials';
import { DIRECTIONS, type Direction } from '@aurinor/shared';
import { look } from '../commands/look';
import { argWords } from '../commands/parser';
import { SUBJECTS, type ObjectDef, type SkillDef, type SkillEffect, type Subject, type WeaponType } from '../data/schema';
import type { Game } from '../game';
import { DIR_TEXT, capitalize, inPlace, joinList, normalize } from '../text/pt';
import type { Affect } from '../world/affects';
import { hasFlag } from '../world/affects';
import { isPlayer, type Being } from '../world/being';
import { Mob } from '../world/mob';
import type { Player } from '../world/player';
import type { Item } from '../world/item';
import { addAffect, dropAffects, reveal } from './affects';
import { blowKind, hurt, knockDown, rollDamage, setFighting, whyNotAttack } from './combat';
import { areaWake, homeRoom, onThePath } from './death';
import { PULSE_MS } from './loop';
import { between, capOf, chance, damageFactor, lessonOfUse, proficiencyBonus, roll, saveChance, subjectOf, subjectsTaught, weaponTypeOf, xpToNext } from './rules';
import { gainXp } from './advance';
import { groupHere } from './group';
import { useCraft } from './crafts';
import { comeRound, isFainted } from './faint';
import { mindEdge } from './mind';

export interface SkillRef {
  id: string;
  def: SkillDef;
}

/** The skills of a class, lowest level first. */
export function classSkills(game: Game, cls: string): Array<SkillRef & { level: number }> {
  return Object.entries(game.data.skills)
    .filter(([, def]) => def.classes[cls] !== undefined)
    .map(([id, def]) => ({ id, def, level: def.classes[cls]! }))
    .sort((a, b) => a.level - b.level || a.def.name.localeCompare(b.def.name, 'pt-BR'));
}

/** The three things to learn, as the lists and the masters call them. */
export const SUBJECT_NAME: Record<Subject, string> = { skill: 'perícias', spell: 'magias', weapon: 'armas', craft: 'ofícios' };

/** The subjects in which a class has anything to learn, in the order of the lists. */
export function classSubjects(game: Game, cls: string): Subject[] {
  const has = new Set(classSkills(game, cls).map((s) => subjectOf(s.def)));
  return SUBJECTS.filter((s) => has.has(s));
}

/** Who takes a class all the way in a subject, and where: the master with no limit of level, wherever it stands in the world. */
export function teacherOf(game: Game, cls: string, subject: Subject): { name: string; place: string; area: string } | null {
  for (const room of game.world.rooms.values()) {
    for (const mob of room.mobs) {
      if (mob.def.teaches?.upTo === undefined && subjectsTaught(mob.def, cls).includes(subject)) return { name: mob.name, place: room.name, area: room.areaName };
    }
  }
  return null;
}

/** Where a class learns each of the subjects asked for, in one sentence: "Em Valdoren: armas com a capitã Maera (Quartel da Muralha) e ...". */
export function whereToLearn(game: Game, cls: string, subjects: Subject[] = classSubjects(game, cls)): string {
  const found = subjects.flatMap((s) => {
    const t = teacherOf(game, cls, s);
    return t ? [{ ...t, text: `${SUBJECT_NAME[s]} com ${t.name} (${t.place})` }] : [];
  });
  if (!found.length) return '';
  const areas = new Set(found.map((f) => f.area));
  return `${areas.size === 1 ? `Em ${found[0]!.area}: ` : ''}${joinList(found.map((f) => f.text))}.`;
}

/** How well the character knows a skill, from 0 to 100. */
export function learned(p: Player, id: string): number {
  return p.data.skills[id] ?? 0;
}

/**
 * Finds a skill by the words typed, which may also carry the target: "casca lobo" is `casca de pedra` on the wolf.
 * Returns how many words the name took. The character's own class comes first; an exact name beats a beginning.
 */
export function findSkill(game: Game, p: Player, words: string[], kinds: Array<SkillDef['kind']>, exactOnly = false, ownOnly = false): (SkillRef & { used: number }) | null {
  if (!words.length) return null;
  const own = classSkills(game, p.rec.cls);
  const others = ownOnly
    ? []
    : Object.entries(game.data.skills)
        .filter(([, def]) => def.classes[p.rec.cls] === undefined)
        .map(([id, def]) => ({ id, def }));
  let best: (SkillRef & { used: number; exact: boolean }) | null = null;
  for (const { id, def } of [...own, ...others]) {
    if (!kinds.includes(def.kind)) continue;
    for (const name of [def.name, ...def.aliases]) {
      const parts = argWords(name);
      for (let k = Math.min(words.length, parts.length); k >= 1; k--) {
        if (!parts.slice(0, k).every((part, i) => part.startsWith(words[i]!))) continue;
        const exact = k === parts.length && parts.every((part, i) => part === words[i]);
        if (exactOnly && !exact) break;
        if (!best || k > best.used || (k === best.used && exact && !best.exact)) best = { id, def, used: k, exact };
        break;
      }
    }
  }
  return best;
}

/** Fills in who does it and to whom: $n and $N. */
function fill(text: string, actor: string, target: string): string {
  return capitalize(text.replaceAll('$n', actor).replaceAll('$N', target));
}

const DIR_WORDS: Record<string, Direction> = { norte: 'north', n: 'north', sul: 'south', s: 'south', leste: 'east', l: 'east', oeste: 'west', o: 'west', cima: 'up', c: 'up', baixo: 'down', b: 'down' };

/** A direction as the player writes it, in Portuguese or English, whole or by its beginning. */
export function parseDirection(word: string | undefined): Direction | null {
  if (!word) return null;
  const w = normalize(word);
  if (DIR_WORDS[w]) return DIR_WORDS[w];
  const en = DIRECTIONS.find((d) => d === w);
  if (en) return en;
  return DIRECTIONS.find((d) => w.length >= 2 && DIR_TEXT[d].name.startsWith(w)) ?? null;
}

/** The passive skill of a kind that the character has learned, with how well it is known. */
export function knownPassive(game: Game, p: Player, kind: NonNullable<SkillDef['passive']>): (SkillRef & { known: number }) | null {
  for (const [id, def] of Object.entries(game.data.skills)) {
    if (def.passive !== kind || def.classes[p.rec.cls] === undefined) continue;
    const known = learned(p, id);
    if (known > 0) return { id, def, known };
  }
  return null;
}

/** The chance in percent of a passive skill kicking in. `foe`, for the ways of not being hit; `bonus` adds to how well it is known. */
export function passiveOdds(game: Game, p: Player, kind: NonNullable<SkillDef['passive']>, foe?: Being, bonus = 0): number {
  const skill = knownPassive(game, p, kind);
  if (!skill) return 0;
  const t = game.data.tables.passives;
  const by = kind === 'second-attack' ? t.second : kind === 'third-attack' ? t.third : kind === 'dodge' || kind === 'parry' ? t.guard : 1;
  return Math.max(0, Math.min(100, (skill.known + bonus) / by + (foe ? p.level - foe.level : 0) + mindEdge(game.data.tables, p)));
}

/** Whether a passive skill kicks in right now. Trying is how it improves. */
export function passive(game: Game, p: Player, kind: NonNullable<SkillDef['passive']>, foe?: Being, bonus = 0): boolean {
  const skill = knownPassive(game, p, kind);
  if (!skill) return false;
  // Weight put into a blow is always there; the rest is a matter of luck.
  const worked = kind === 'enhanced' || chance(game.rng, passiveOdds(game, p, kind, foe, bonus));
  improve(game, p, skill.id, skill.def, worked);
  return worked;
}

/** The proficiency of a family of weapons: the skill whose `weapon` is that family. */
export function weaponSkill(game: Game, type: WeaponType): SkillRef | null {
  for (const [id, def] of Object.entries(game.data.skills)) if (def.weapon === type) return { id, def };
  return null;
}

/** How a character handles one weapon: the family, how well it is known, the attack that gives, and whether the class trains it at all. */
export interface Handling extends SkillRef {
  type: WeaponType;
  known: number;
  bonus: number;
  /** The level at which the class learns the family, or undefined when it never does. */
  level: number | undefined;
}

/** How `p` would handle the weapon `def`. Null for what is no weapon. */
export function handling(game: Game, p: Player, def: ObjectDef | undefined): Handling | null {
  const type = def ? weaponTypeOf(def) : null;
  const skill = type ? weaponSkill(game, type) : null;
  if (!type || !skill) return null;
  const level = skill.def.classes[p.rec.cls];
  const known = level === undefined ? 0 : learned(p, skill.id);
  return { ...skill, type, known, bonus: proficiencyBonus(game.data.tables, known, p.level), level };
}

/** The points of the die a weapon gains or loses to how well its family is known. Bare hands are nobody's trade: zero. */
export function proficiencyMod(game: Game, p: Player, weapon: Item | undefined = p.equipment.wield): number {
  return handling(game, p, weapon?.def)?.bonus ?? 0;
}

/** Every blow teaches the hand that gave it, and the one that lands teaches more. */
export function practiceWeapon(game: Game, p: Player, landed: boolean, weapon: Item | undefined = p.equipment.wield): void {
  const h = handling(game, p, weapon?.def);
  if (h && h.level !== undefined) improve(game, p, h.id, h.def, landed);
}

/** A master only begins a skill: from there on it grows with use, right or wrong, up to the cap of the class. */
export function improve(game: Game, p: Player, id: string, def: SkillDef, success: boolean): void {
  const { tables } = game.data;
  const { practice } = tables;
  const known = learned(p, id);
  const cap = capOf(tables, def, p.rec.cls);
  if (known <= 0 || known >= cap) return;
  // Getting it wrong teaches everything but the last point.
  const now = Math.min(success ? cap : cap - 1, known + lessonOfUse(tables, game.rng, known, success));
  if (now <= known) return;
  p.data.skills[id] = now;
  p.dirty = true;
  p.skillsDirty = true;
  const level = def.classes[p.rec.cls] ?? 1;
  const [use, mastery] = game.data.classes[p.rec.cls]?.study ?? [1, 1];
  const climbing = p.level < tables.levelCap;
  if (now >= cap) {
    // Mastery is a feat of its own, and pays like one.
    p.line('good', `Você domina ${def.name}: ${cap}% é o máximo da sua classe.`);
    if (climbing) gainXp(game, p, Math.floor(xpToNext(tables, p.level) * practice.masterXp * mastery));
    return;
  }
  // Learning by doing it right is worth a little experience. It is only told outside a fight.
  if (success && climbing) gainXp(game, p, Math.round(practice.useXp * level * use), def.kind === 'passive' || p.fighting !== null || def.effects.some((e) => e.type === 'affect' && (e.flags.includes('hidden') || e.flags.includes('sneak'))));
  // Weapons and passive skills learn at every blow: a line for each would bury the fight.
  if (def.kind === 'passive' && Math.floor(now / practice.tellEvery) === Math.floor(known / practice.tellEvery)) return;
  p.line('good', success ? `Você está melhorando em ${def.name}. (${now}%)` : `Você aprende com o erro: ${def.name}. (${now}%)`);
}

function affectFrom(p: Player, id: string, e: Extract<SkillEffect, { type: 'affect' }>): Affect {
  const mods: NonNullable<Affect['mods']> = { ...e.mods };
  for (const [name, per] of Object.entries(e.modsPerLevel ?? {})) {
    const key = name as keyof typeof mods;
    mods[key] = (mods[key] ?? 0) + (per ?? 0) * p.level;
  }
  const dot = e.dot !== undefined || e.dotPerLevel ? Math.max(1, Math.round((e.dot ?? 0) + e.dotPerLevel * p.level)) : undefined;
  return {
    id,
    name: e.name,
    ticks: Math.max(1, Math.round(e.ticks + e.ticksPerLevel * p.level)),
    ...(Object.keys(mods).length ? { mods } : {}),
    ...(e.flags.length ? { flags: [...e.flags] } : {}),
    ...(e.absorb ? { absorb: e.absorb } : {}),
    ...(dot ? { dot } : {}),
    ...(e.wearOff ? { wearOff: e.wearOff } : {}),
    by: p.id,
  };
}

/** Takes the character to the temple, as the scroll and the cleric's word do. At the school, to where the school wakes its own. */
export function recall(game: Game, p: Player): void {
  const { world } = game;
  const own = areaWake(game, p.room);
  // Whoever is on the way of the dead goes straight to the end of it.
  const dest = own ?? (onThePath(game, p.room) ? homeRoom(game, p) : (world.rooms.get(game.data.tables.death.room) ?? world.startRoom()));
  if (dest === p.room) return p.line('plain', 'Nada acontece. Você já está aqui.');
  const guard = p.fighting ? barsTheWay(p.room) : null;
  if (guard) return p.line('bad', `O clarão se desfaz: ${guard.name} não deixa você ir agora.`);
  const from = p.room;
  const light = p.hasLight;
  reveal(game, p, false);
  world.toRoom(from, 'player', `${p.name} some num clarão dourado.`, [p]);
  world.announceEntity(p, 'leave', undefined, from);
  world.place(p, dest);
  if (light && from.def.dark) world.relight(from);
  world.toRoom(dest, 'player', `${p.name} surge num clarão dourado.`, [p]);
  world.announceEntity(p, 'enter');
  p.line('good', `O mundo dobra, e você está ${inPlace(dest.name)}.`);
  look(game, p);
  world.sendScene(p);
}

interface Resolved {
  /** Who the effects fall on. Empty when the skill aims at a door. */
  targets: Being[];
  dir?: Direction;
}

/** Works out who or what the skill is aimed at, or tells the player why not. */
function aim(game: Game, p: Player, def: SkillDef, args: string[]): Resolved | null {
  const { world } = game;
  switch (def.target) {
    case 'self':
      return { targets: [p] };
    case 'group':
      return { targets: groupHere(p) };
    case 'friend': {
      if (!args.length || ['eu', 'mim', 'me', 'comigo'].includes(args[0]!)) return { targets: [p] };
      const who = world.findPlayer(args[0]!, world.visiblePlayers(p.room, p));
      if (!who) return void p.line('plain', 'Não há ninguém com esse nome aqui.'), null;
      return { targets: [who] };
    }
    case 'door': {
      const dir = parseDirection(args[0]);
      if (!dir) return void p.line('plain', `Em que direção? Exemplo: ${def.name.toUpperCase()} NORTE.`), null;
      return { targets: [], dir };
    }
    case 'room': {
      if (p.room.def.safe) return void p.line('plain', 'Aqui ninguém luta.'), null;
      if (!world.canSee(p)) return void p.line('plain', 'Está escuro demais para mirar em alguma coisa.'), null;
      const mobs = [...p.room.mobs].filter((m) => !m.isNpc && m.hp > 0);
      if (!mobs.length) return void p.line('plain', 'Não há em quem usar isso aqui.'), null;
      return { targets: mobs };
    }
    case 'enemy': {
      if (!world.canSee(p)) return void p.line('plain', 'Está escuro demais para achar um alvo.'), null;
      let target: Being | null = null;
      if (args.length) {
        target = world.findMob(p.room, args) ?? world.findPlayer(args[0]!, world.visiblePlayers(p.room, p));
        if (!target) return void p.line('plain', 'Não há ninguém assim aqui.'), null;
      } else if (p.fighting) {
        target = p.fighting;
      } else {
        const around = [...p.room.mobs].filter((m) => !m.isNpc);
        if (around.length !== 1) return void p.line('plain', around.length ? `Em quem? Exemplo: ${def.kind === 'spell' ? `CONJURAR ${def.name.toUpperCase()}` : def.name.toUpperCase()} ${around[0]!.handle.toUpperCase()}.` : 'Não há em quem usar isso aqui.'), null;
        target = around[0]!;
      }
      const why = whyNotAttack(game, p, target);
      if (why) return void p.line('plain', why), null;
      return { targets: [target] };
    }
  }
}

/** True when the effect is something a creature takes as an attack. */
function hostile(def: SkillDef, e: SkillEffect): boolean {
  if (def.target !== 'enemy' && def.target !== 'room') return false;
  return e.type === 'damage' || e.type === 'daze' || e.type === 'taunt' || (e.type === 'affect' && e.on === 'target');
}

/** The whole use of a skill or spell: checks, cost, the roll, the words and the effects. */
export function useSkill(game: Game, p: Player, id: string, def: SkillDef, args: string[]): void {
  const { world, data } = game;
  const NAME = def.name.toUpperCase();
  const level = def.classes[p.rec.cls];
  if (level === undefined) {
    const who = Object.keys(def.classes).map((c) => data.classes[c]?.name ?? c);
    return p.line('plain', `${capitalize(def.name)} é coisa de ${joinList(who)}.`);
  }
  const known = learned(p, id);
  if (known <= 0 && level > p.level) return p.line('plain', `${capitalize(def.name)} só se aprende no nível ${level}.`);
  if (known <= 0) return p.line('plain', `Você ainda não aprendeu ${def.name}. Procure quem ensina ${SUBJECT_NAME[subjectOf(def)]} e use PRATICAR ${NAME}.`);
  if (def.kind === 'passive') return p.line('plain', `${capitalize(def.name)} funciona por conta própria: não precisa de comando.`);
  if (p.data.position !== 'standing' && p.data.position !== 'fighting') return p.line('plain', 'Levante-se primeiro.');
  if (def.craft) return useCraft(game, p, id, def, args, known);
  if (def.opener && p.fighting) return p.line('plain', `No meio da luta não dá para usar ${def.name}.`);
  const weapon = p.equipment.wield?.def.weapon;
  if (def.needs && !weapon) return p.line('plain', `Para ${def.name} você precisa de uma arma na mão.`);
  if (def.needs === 'pierce' && weapon?.kind !== 'pierce') return p.line('plain', `Para ${def.name} você precisa de uma arma de ponta: adaga, punhal, estilete.`);

  const aimed = aim(game, p, def, args);
  if (!aimed) return;
  const first = aimed.targets[0];
  if (def.target === 'enemy' && first instanceof Mob && first.asleep && def.effects.some((e) => e.type === 'affect' && e.flags.includes('sleep'))) {
    return p.line('plain', `${first.Name} já está dormindo.`);
  }
  if (def.fresh && first instanceof Mob && !first.asleep && (first.hp < first.maxHp || first.fighting)) {
    return p.line('plain', `${first.Name} já está de sobreaviso. Para ${def.name}, só quem está inteiro e distraído.`);
  }
  const helps = def.effects.some((e) => e.type === 'aid');
  if (helps && (!first || !isPlayer(first) || first === p)) return p.line('plain', `Socorrer quem? Exemplo: ${NAME} <nome>.`);
  if (helps && first && isPlayer(first)) {
    if (!isFainted(first)) return p.line('plain', `${first.name} não precisa de socorro.`);
    if (first.hp < data.tables.faint.aid) return p.line('bad', `A ferida de ${first.name} é funda demais para as suas mãos. Só uma magia de cura ainda alcança.`);
  }
  if (first && first !== p && isPlayer(first) && isFainted(first) && !helps && !def.effects.some((e) => e.type === 'heal')) {
    return p.line('plain', `${first.name} está no chão, sem sentidos. SOCORRER ou uma magia de cura primeiro.`);
  }
  const door = aimed.dir ? p.room.exits[aimed.dir] : undefined;
  if (def.target === 'door') {
    if (!door?.door) return p.line('plain', 'Não há porta nessa direção.');
    if (!door.closed) return p.line('plain', 'A porta já está aberta.');
    if (!door.locked) return p.line('plain', 'A porta não está trancada. Basta ABRIR.');
  }

  const mana = def.cost.mana ?? 0;
  const move = def.cost.move ?? 0;
  if (p.data.mana < mana) return p.line('plain', `Você não tem mana para ${def.name}. (precisa de ${mana}, tem ${p.data.mana})`);
  if (p.data.move < move) return p.line('plain', `Você está sem fôlego para ${def.name}. DESCANSAR devolve o movimento.`);

  // From here on the attempt is made: time passes whether or not it works.
  p.wait = Math.round((def.wait * 1000) / PULSE_MS);
  p.skillsDirty = true;
  p.vitalsDirty = true;
  p.dirty = true;
  const keepsHidden = def.effects.some((e) => e.type === 'affect' && (e.flags.includes('hidden') || e.flags.includes('sneak')));
  if (!keepsHidden) reveal(game, p, false);

  const foe = def.target === 'enemy' && first instanceof Mob ? first : null;
  // A clouded head gets things wrong more often.
  let odds = known + Math.min(0, mindEdge(data.tables, p));
  if (def.contest && foe) odds += (p.level - foe.level) * 4;
  if (foe?.asleep) odds = 100;
  const targetName = first === p ? 'você' : (first?.name ?? '');
  const startFight = (mob: Mob): void => {
    if (mob.hp <= 0 || mob.asleep || !mob.room.mobs.has(mob) || mob.room !== p.room) return;
    if (!p.fighting) setFighting(game, p, mob);
    if (!mob.fighting && !mob.has('passive')) setFighting(game, mob, p);
  };

  if (!chance(game.rng, Math.max(5, Math.min(97, odds)))) {
    // A failed spell still burns half its mana.
    p.data.mana -= Math.ceil(mana / 2);
    p.data.move -= move;
    p.line('miss', def.msg.fail ? fill(def.msg.fail, 'você', targetName) : def.kind === 'spell' ? `Você perde a concentração, e ${def.name} se desfaz.` : `Você tenta ${def.name}, mas não dá certo.`);
    world.toRoom(p.room, 'plain', def.kind === 'spell' ? `${p.name} tropeça nas palavras de uma magia.` : `${p.name} tenta ${def.name} e erra.`, [p]);
    if (def.effects.some((e) => hostile(def, e) || e.type === 'steal')) for (const t of aimed.targets) if (t instanceof Mob) startFight(t);
    // Getting it wrong teaches too, only less.
    improve(game, p, id, def, false);
    return;
  }
  p.data.mana -= mana;
  p.data.move -= move;

  // The words: one line for whoever does it, one for the target, one for the room.
  const self = first === p || !first;
  const you = self ? (def.msg.self ?? def.msg.you) : def.msg.you;
  if (you) p.line(def.target === 'enemy' || def.target === 'room' ? 'hit' : 'good', fill(you, 'você', targetName));
  else if (def.kind === 'spell') p.line('good', `Você conjura ${def.name}.`);
  if (first && first !== p && isPlayer(first) && def.msg.victim) first.line('good', fill(def.msg.victim, p.name, 'você'));
  if (def.msg.room) world.toRoom(p.room, 'plain', fill(def.msg.room, p.name, self ? p.name : first!.name), [p, first !== p && first && isPlayer(first) && def.msg.victim ? first : null]);
  if (def.kind === 'spell') world.fx(p.room, 'cast', p);

  for (const target of def.target === 'door' ? [p as Being] : aimed.targets) {
    for (const e of def.effects) {
      if (target !== p && ((target.hp <= 0 && !(isPlayer(target) && isFainted(target))) || target.room !== p.room)) break;
      applyEffect(game, p, id, e, target, aimed.dir);
    }
    if (target instanceof Mob && def.effects.some((e) => hostile(def, e))) startFight(target);
  }
  improve(game, p, id, def, true);
}

function applyEffect(game: Game, p: Player, id: string, e: SkillEffect, target: Being, dir?: Direction): void {
  const { world } = game;
  switch (e.type) {
    case 'damage': {
      let amount: number;
      if (e.power) {
        // A spell takes anything from half to twice its strength at this level.
        const strength = e.power[0] + e.power[1] * p.level;
        amount = between(game.rng, Math.round(strength / 2), Math.round(strength * 2));
      } else amount = (e.weapon ? rollDamage(game, p, p.equipment.wield) : roll(game.rng, e.dice![0], e.dice![1])) + e.perLevel * p.level;
      amount *= (e.backstab ? e.times + Math.max(2, Math.min(30, p.level - target.level / 4)) / 8 : e.times) + e.timesPerLevel * p.level;
      if (target instanceof Mob) {
        amount *= damageFactor(game.data.tables, target.def, e.of ?? blowKind(p));
        if (target.asleep && e.weapon) amount *= 2;
        if (e.save && chance(game.rng, saveChance(game.data.tables, target.level, p.level, true))) {
          amount /= 2;
          p.line('plain', `${target.Name} se encolhe, e parte da força se perde.`);
        }
      }
      hurt(game, target, Math.max(1, Math.round(amount)), p);
      return;
    }
    case 'heal': {
      const amount = Math.round(roll(game.rng, e.dice[0], e.dice[1]) + e.perLevel * p.level);
      const before = target.hp;
      target.hp = Math.min(target.maxHp, target.hp + amount);
      if (target.hp === before && isPlayer(target)) target.line('plain', target === p ? 'Você já está em plena forma.' : `${p.name} tenta curar o que já está são.`);
      world.fx(target.room, 'heal', target, p);
      if (isPlayer(target) && isFainted(target)) {
        if (target.hp > 0) comeRound(game, target, `${p.name} traz você de volta.`);
        else target.line('plain', 'Um calor distante alcança você, mas ainda não basta.');
      }
      world.refreshBeing(target);
      return;
    }
    case 'affect': {
      const on = e.on === 'self' ? p : target;
      if (on instanceof Mob) {
        const sleep = e.flags.includes('sleep');
        if (sleep && on.fighting) return void p.line('plain', `${on.Name} está agitado demais para dormir.`);
        if (sleep && on.has('boss')) return void p.line('plain', `${on.Name} nem pisca.`);
        if (e.resist && chance(game.rng, saveChance(game.data.tables, on.level, p.level, true))) {
          p.line('miss', `${on.Name} resiste.`);
          return;
        }
      }
      addAffect(game, on, affectFrom(p, id, e));
      return;
    }
    case 'daze': {
      if (target.hp > 0 && !knockDown(game, target, e.rounds)) p.line('plain', `${target.Name} acabou de se levantar e está de olho: desta vez não cai.`);
      return;
    }
    case 'create': {
      for (const key of e.items) {
        const item = world.makeItem(key);
        if (!item) continue;
        p.inventory.push(item);
        p.line('item', `${item.Name} aparece nas suas mãos.`);
      }
      p.dirty = true;
      return;
    }
    case 'cure': {
      const n = dropAffects(game, target, (a) => a.flags?.some((f) => e.flags.includes(f)) === true);
      if (!n && isPlayer(target)) target.line('plain', target === p ? 'Não havia nada para tirar.' : `${p.name} não acha nada para tirar de você.`);
      return;
    }
    case 'recall':
      return recall(game, p);
    case 'rescue': {
      if (target === p) return void p.line('plain', 'Resgatar a si mesmo? Para isso existe FUGIR.');
      const foes = [...p.room.mobs].filter((m) => m.fighting === target);
      if (!foes.length) return void p.line('plain', `Ninguém está atacando ${target.name}.`);
      for (const mob of foes) setFighting(game, mob, p);
      if (!p.fighting) setFighting(game, p, foes[0]!);
      return;
    }
    case 'aid': {
      if (isPlayer(target)) comeRound(game, target, `${p.name} estanca a sua ferida, e você volta a si.`);
      return;
    }
    case 'taunt': {
      if (!(target instanceof Mob)) return;
      if (target.fighting !== p) {
        target.fighting = null;
        setFighting(game, target, p);
      }
      return;
    }
    case 'steal': {
      if (!(target instanceof Mob)) return;
      if (target.robbed || !target.def.gold) {
        p.line('plain', `Você apalpa os bolsos de ${target.name} e não acha nada.`);
        target.robbed = true;
        return;
      }
      target.robbed = true;
      const gold = Math.max(1, between(game.rng, target.def.gold[0], target.def.gold[1]) + between(game.rng, 0, target.level));
      p.data.gold += gold;
      p.line('item', `Sua mão volta com ${gold} de ouro. ${target.Name} nem notou.`);
      return;
    }
    case 'unlock': {
      if (!dir) return;
      world.setDoor(p.room, dir, true, false);
      p.line('good', `Um estalo seco: a fechadura da porta ${DIR_TEXT[dir].from} cede. Agora é só ABRIR.`);
      world.toRoom(p.room, 'plain', `${p.name} mexe na fechadura, e ela cede com um estalo.`, [p]);
      return;
    }
  }
}
