import { SUBJECTS, type SkillDef, type Subject } from '../data/schema';
import { SUBJECT_NAME, classSkills, classSubjects, findSkill, learned, useSkill, whereToLearn } from '../engine/skills';
import { CRAFT_USAGE, bury } from '../engine/crafts';
import { signed } from '../engine/numbers';
import { learnAt, lessonCost, proficiencyBonus, subjectOf, subjectsTaught } from '../engine/rules';
import type { Game } from '../game';
import { capitalize, joinList, kindName, normalize } from '../text/pt';
import { span } from '../text/rich';
import type { Mob } from '../world/mob';
import type { Player } from '../world/player';
import { affectText } from './describe';
import type { CommandDef } from './registry';

/** How a skill is typed, for the examples the game gives. */
export function usage(def: SkillDef): string {
  const name = def.name.toUpperCase();
  const target = def.target === 'enemy' ? ' <alvo>' : def.target === 'friend' ? ' <jogador>' : def.target === 'door' ? ' <direção>' : '';
  if (def.craft) return CRAFT_USAGE[def.craft];
  if (def.kind === 'passive') return name;
  return `${def.kind === 'spell' ? 'CONJURAR ' : ''}${name}${target}`;
}

/** The masters in the room with something to teach the character's class, each with the subjects it teaches. */
function mastersHere(game: Game, p: Player): Array<{ mob: Mob; subjects: Subject[] }> {
  const has = classSubjects(game, p.rec.cls);
  return [...p.room.mobs].map((mob) => ({ mob, subjects: subjectsTaught(mob.def, p.rec.cls).filter((x) => has.includes(x)) })).filter((m) => m.subjects.length);
}

/** What a lesson costs, as the lists print it: "2 práticas, 25 ouro". */
function priceText(cost: { sessions: number; gold: number }): string {
  return `${cost.sessions} prática${cost.sessions === 1 ? '' : 's'}${cost.gold ? `, ${cost.gold} ouro` : ''}`;
}

/**
 * The list PERICIAS and PRATICAR show, one tappable line for each thing the class learns, in columns that line up.
 * What was learned shows how well it is known; what was not shows the price of the lesson. `free` is a master who charges no gold.
 */
function showSkills(game: Game, p: Player, upTo?: number, subjects: Subject[] = [...SUBJECTS], free = false): void {
  const t = game.data.tables;
  const all = classSkills(game, p.rec.cls).filter((s) => upTo === undefined || s.level <= upTo);
  // Three lists, each under its own name: what is done by name, what is cast, and the handling of each family of weapons.
  for (const subject of subjects) {
    const rows = all.filter((s) => subjectOf(s.def) === subject);
    if (!rows.length) continue;
    p.rich('plain', [span('head', capitalize(SUBJECT_NAME[subject])), ...(subject === 'weapon' ? [span('dim', ' · quanto você sabe de cada família')] : [])]);
    for (const { id, def, level } of rows) {
      const known = learned(p, id);
      const ahead = level > p.level;
      const toLearn = !ahead && known <= 0;
      const state = ahead ? `nível ${level}` : toLearn ? priceText(lessonCost(t, level, free)) : `${known}%`;
      // Short enough for one line of a phone: level, name, how well it is known, what it costs to use.
      const bonus = proficiencyBonus(t, ahead ? 0 : known);
      const cost = toLearn ? '' : def.weapon ? `ataque ${signed(bonus)}` : def.kind === 'passive' ? 'passiva' : def.cost.mana ? `${def.cost.mana} mana` : def.cost.move ? `${def.cost.move} mov` : '';
      const costClass = def.weapon ? (bonus > 0 ? 'good' : bonus < 0 ? 'bad' : 'dim') : def.kind === 'passive' ? 'dim' : def.cost.mana ? 'mana' : 'move';
      const canUse = !ahead && known > 0 && def.kind !== 'passive';
      p.rich(
        ahead ? 'system' : 'plain',
        [
          span('dim', `${String(level).padStart(2)} `),
          // The families have short names and a longer last column: their own widths, so the line still fits a phone.
          span(ahead ? 'dim' : known > 0 ? 'value' : 'label', capitalize(def.name).padEnd(def.weapon ? 10 : 18)),
          span(ahead ? 'dim' : toLearn ? 'gold' : known >= t.practice.good ? 'good' : 'value', ` ${cost ? state.padEnd(13) : state}`),
          ...(cost ? [span(costClass, ` ${cost}`)] : []),
        ],
        [
          ...(canUse && (def.target === 'self' || def.target === 'group' || def.target === 'friend') ? [{ cmd: `${def.kind === 'spell' ? 'conjurar ' : ''}${def.name}`, label: 'Usar' }] : []),
          ...(toLearn ? [{ cmd: `praticar ${def.name}`, label: 'Aprender' }] : []),
          { cmd: `ajuda ${def.name}`, label: 'O que faz' },
        ],
      );
    }
  }
}

/** What the character has to pay lessons with. */
function purse(p: Player): string {
  return `Práticas: ${p.data.practices} · Ouro: ${p.data.gold}.`;
}

export const skillCommands: CommandDef[] = [
  {
    name: 'conjurar',
    aliases: ['conj', 'cj', 'cast', 'magia'],
    run({ game, player: p, args }) {
      if (!args.length) return p.line('plain', 'Conjurar o quê? MAGIAS mostra as que você conhece. Exemplo: CONJURAR CENTELHA RATO.');
      const found = findSkill(game, p, args, ['spell']);
      if (!found) return p.line('plain', 'Você não conhece magia com esse nome. MAGIAS mostra as suas.');
      useSkill(game, p, found.id, found.def, args.slice(found.used));
    },
  },
  {
    name: 'pericias',
    aliases: ['magias', 'armas', 'habilidades', 'skills', 'spells'],
    whileAsleep: true,
    run({ game, player: p }) {
      const cls = kindName(game.data.classes[p.rec.cls], p.gender, p.rec.cls);
      p.line('title', `O que ${cls} aprende`);
      showSkills(game, p);
      p.line('system', `${purse(p)} O que mostra preço ainda falta aprender: é a aula do mestre. Depois dela, só o uso melhora.`);
      const where = whereToLearn(game, p.rec.cls);
      if (where) p.line('system', where);
    },
  },
  {
    name: 'praticar',
    aliases: ['treinar', 'aprender', 'practice', 'prac', 'train', 'learn'],
    run({ game, player: p, args }) {
      const { data } = game;
      const cls = p.rec.cls;
      const masters = mastersHere(game, p);
      if (!masters.length) {
        const other = [...p.room.mobs].find((m) => m.def.teaches);
        const where = whereToLearn(game, cls);
        if (other) return p.line('plain', `${other.Name} não tem o que ensinar à sua classe. ${where}`);
        return p.line('plain', `Aqui não há mestre. ${where} PERICIAS mostra o que você já sabe.`);
      }
      if (!args.length) {
        for (const { mob, subjects } of masters) {
          const upTo = mob.def.teaches!.upTo;
          p.line('title', `${mob.Name} ensina ${joinList(subjects.map((x) => SUBJECT_NAME[x]))}`);
          showSkills(game, p, upTo, subjects, mob.def.teaches!.free);
          if (upTo !== undefined && classSkills(game, cls).some((x) => x.level > upTo)) p.line('system', `O que passa do nível ${upTo} se aprende adiante. ${whereToLearn(game, cls)}`);
        }
        p.line('system', `${purse(p)} PRATICAR <nome> paga a aula${masters.every((m) => m.mob.def.teaches!.free) ? ', que aqui não custa ouro' : ''}. Depois dela, só o uso melhora.`);
        // What this room does not teach, and who does.
        const missing = classSubjects(game, cls).filter((x) => !masters.some((m) => m.subjects.includes(x)));
        if (missing.length) p.line('system', `O resto é com outro mestre. ${whereToLearn(game, cls, missing)}`);
        return;
      }
      const found = findSkill(game, p, args, ['skill', 'spell', 'passive'], false, true);
      if (!found) return p.line('plain', `${masters[0]!.mob.Name} não conhece nada com esse nome que sirva à sua classe. PRATICAR sozinho mostra a lista.`);
      const { id, def } = found;
      const subject = subjectOf(def);
      const master = masters.find((m) => m.subjects.includes(subject))?.mob;
      // Each master to its own trade.
      if (!master) return p.line('plain', `${masters[0]!.mob.Name} diz: 'Isso não é comigo. ${capitalize(whereToLearn(game, cls, [subject]))}'`);
      const upTo = master.def.teaches!.upTo;
      const level = def.classes[cls]!;
      if (upTo !== undefined && level > upTo) return p.line('plain', `${master.Name} diz: 'Isso já passa do que eu ensino. ${capitalize(whereToLearn(game, cls, [subject]))}'`);
      if (level > p.level) return p.line('plain', `${master.Name} diz: 'Volte no nível ${level}. Cada coisa a seu tempo.'`);
      const known = learned(p, id);
      // A master teaches a thing once. From then on only use makes it better.
      if (known > 0) return p.line('plain', `${master.Name} diz: '${capitalize(def.name)} você já sabe. Daqui em diante é usar: só o uso melhora.'`);
      const cost = lessonCost(data.tables, level, master.def.teaches!.free);
      if (p.data.practices <= 0) return p.line('plain', 'Você não tem práticas sobrando. Cada nível novo traz mais.');
      if (p.data.practices < cost.sessions) return p.line('plain', `A aula de ${def.name} pede ${cost.sessions} práticas, e você tem ${p.data.practices}. Cada nível novo traz mais.`);
      if (p.data.gold < cost.gold) return p.line('plain', `${master.Name} diz: 'A aula de ${def.name} custa ${cost.gold} de ouro, e você tem ${p.data.gold}. Volte quando tiver.'`);
      const now = learnAt(data.tables, p.attr('int'));
      p.data.practices -= cost.sessions;
      p.data.gold -= cost.gold;
      p.data.skills[id] = now;
      p.dirty = true;
      p.skillsDirty = true;
      p.vitalsDirty = true;
      p.line('good', `${master.Name} ensina você: ${def.name}. (${now}%)`);
      const paid = `Custou ${priceText(cost).replace(', ', ' e ').replace(' ouro', ' de ouro')}.`;
      if (def.weapon) p.line('system', `Com uma arma dessa família na mão: ataque ${signed(proficiencyBonus(data.tables, now))}. Ela sobe a cada golpe, e mais com os que acertam. ${paid}`);
      else p.line('system', `${def.kind === 'passive' ? 'Funciona por conta própria, sem comando.' : `Para usar: ${usage(def)}.`} Ela sobe com o uso: errar ensina, acertar ensina mais. ${paid}`);
      game.world.toRoom(p.room, 'plain', `${p.name} pratica com ${master.name}.`, [p]);
      game.world.refreshRoom(p.room);
    },
  },
  {
    name: 'enterrar',
    aliases: ['bury'],
    run({ game, player: p, args }) {
      const dig = Object.entries(game.data.skills).find(([, def]) => def.craft === 'dig');
      const level = dig?.[1].classes[p.rec.cls];
      if (!dig || level === undefined || level > p.level || learned(p, dig[0]) <= 0) return p.line('plain', `Enterrar é para quem sabe cavar. ${whereToLearn(game, p.rec.cls, ['craft'])}`);
      if (!args.length) return p.line('plain', 'Enterrar o quê? Exemplo: ENTERRAR ANEL.');
      if (p.fighting) return p.line('plain', 'No meio da luta não dá.');
      if (p.room.def.safe) return p.line('plain', 'Aqui não é lugar de abrir buraco.');
      const word = normalize(args[0]!);
      const item = p.inventory.find((i) => i.def.keywords.some((k) => normalize(k).startsWith(word)));
      if (!item) return p.line('plain', 'Você não carrega isso.');
      if (item.contents.length) return p.line('plain', `Esvazie ${item.name} primeiro.`);
      if (p.room.buried.length >= 8) return p.line('plain', 'Este chão já foi revirado demais. Procure outro canto.');
      bury(game, p, item);
    },
  },
  {
    name: 'efeitos',
    aliases: ['efeito', 'affects', 'aff'],
    whileAsleep: true,
    run({ player: p }) {
      if (!p.affects.length) return p.line('plain', 'Nenhum efeito age sobre você agora.');
      const left = (ticks: number): string => (ticks <= 1 ? 'menos de 1 minuto' : `cerca de ${ticks} minutos`);
      p.line('title', 'Efeitos sobre você');
      for (const a of p.affects) {
        p.rich('plain', [span('value', `  ${capitalize(a.name).padEnd(22)}`), span('dim', ` ${left(a.ticks)}`)]);
        const does = affectText(a);
        if (does.length) p.rich('plain', ['    ', ...does]);
      }
    },
  },
  {
    name: 'prompt',
    whileAsleep: true,
    run({ game, player: p, rest }) {
      const word = rest.trim().toLowerCase();
      if (!word) {
        p.line('plain', p.data.prompt ? `Sua linha de estado: ${p.data.prompt}` : 'A linha de estado está desligada. PROMPT LIGAR mostra vida, mana e movimento depois de cada texto.');
        return;
      }
      if (['desligar', 'off', 'nao', 'não', 'nenhum'].includes(word)) {
        p.data.prompt = null;
        p.dirty = true;
        return p.line('plain', 'Linha de estado desligada.');
      }
      p.data.prompt = ['ligar', 'on', 'sim', 'padrao', 'padrão'].includes(word) ? '<%h/%Hpv %m/%Mmn %v/%Vmv>' : rest.trim().slice(0, 60);
      p.dirty = true;
      p.line('plain', `Pronto. Sua linha de estado fica assim: ${game.world.promptLine(p)}`);
    },
  },
];
