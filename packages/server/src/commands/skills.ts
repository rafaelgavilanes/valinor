import type { SkillDef } from '../data/schema';
import { classSkills, findSkill, learned, useSkill } from '../engine/skills';
import { signed } from '../engine/numbers';
import { attrBonus, proficiencyBonus } from '../engine/rules';
import type { Game } from '../game';
import { capitalize, kindName } from '../text/pt';
import { span } from '../text/rich';
import type { Mob } from '../world/mob';
import type { Player } from '../world/player';
import { affectText } from './describe';
import type { CommandDef } from './registry';

/** How a skill is typed, for the examples the game gives. */
export function usage(def: SkillDef): string {
  const name = def.name.toUpperCase();
  const target = def.target === 'enemy' ? ' <alvo>' : def.target === 'friend' ? ' <jogador>' : def.target === 'door' ? ' <direção>' : '';
  if (def.kind === 'passive') return name;
  return `${def.kind === 'spell' ? 'CONJURAR ' : ''}${name}${target}`;
}

/** The guild master in the room that teaches the character's class, if there is one. */
function masterHere(p: Player): Mob | null {
  for (const mob of p.room.mobs) if (mob.def.teaches?.classes.includes(p.rec.cls)) return mob;
  return null;
}

/** The list PERICIAS and PRATICAR show: what the class learns, at what level, and how far the character got. */
/** The skills of the character's class, one tappable line each, in columns that line up. */
function showSkills(game: Game, p: Player, upTo?: number): void {
  const t = game.data.tables.practice;
  const all = classSkills(game, p.rec.cls).filter((s) => upTo === undefined || s.level <= upTo);
  // What is done by name first; then the handling of each family of weapons, which works by itself.
  const weapons = all.filter((s) => s.def.weapon);
  for (const { id, def, level } of [...all.filter((s) => !s.def.weapon), ...weapons]) {
    if (def.weapon && id === weapons[0]!.id) p.rich('plain', [span('head', 'Armas'), span('dim', ' · quanto você sabe de cada família')]);
    const known = learned(p, id);
    const ahead = level > p.level;
    const state = ahead ? `nível ${level}` : known <= 0 ? (def.weapon ? 'não praticada' : 'não aprendida') : `${known}%`;
    // Short enough for one line of a phone: level, name, how well it is known, what it costs.
    const bonus = proficiencyBonus(game.data.tables, ahead ? 0 : known);
    const cost = def.weapon ? `ataque ${signed(bonus)}` : def.kind === 'passive' ? 'passiva' : def.cost.mana ? `${def.cost.mana} mana` : def.cost.move ? `${def.cost.move} mov` : '';
    const costClass = def.weapon ? (bonus > 0 ? 'good' : bonus < 0 ? 'bad' : 'dim') : def.kind === 'passive' ? 'dim' : def.cost.mana ? 'mana' : 'move';
    const canUse = !ahead && known > 0 && def.kind !== 'passive';
    const canLearn = !ahead && known < t.masterCap;
    p.rich(
      ahead ? 'system' : 'plain',
      [
        span('dim', `${String(level).padStart(2)} `),
        // The families have short names and a longer last column: their own widths, so the line still fits a phone.
        span(ahead ? 'dim' : known > 0 ? 'value' : 'label', capitalize(def.name).padEnd(def.weapon ? 10 : 18)),
        span(ahead ? 'dim' : known <= 0 ? 'gold' : known >= t.masterCap ? 'good' : 'value', ` ${state.padEnd(13)}`),
        ...(cost ? [span(costClass, ` ${cost}`)] : []),
      ],
      [
        ...(canUse && (def.target === 'self' || def.target === 'group' || def.target === 'friend') ? [{ cmd: `${def.kind === 'spell' ? 'conjurar ' : ''}${def.name}`, label: 'Usar' }] : []),
        ...(canLearn ? [{ cmd: `praticar ${def.name}`, label: 'Praticar' }] : []),
        { cmd: `ajuda ${def.name}`, label: 'O que faz' },
      ],
    );
  }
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
    aliases: ['magias', 'habilidades', 'skills', 'spells'],
    whileAsleep: true,
    run({ game, player: p }) {
      const cls = kindName(game.data.classes[p.rec.cls], p.gender, p.rec.cls);
      p.line('title', `Perícias e magias de ${cls}`);
      showSkills(game, p);
      p.line('system', `Práticas: ${p.data.practices}. Para aprender, vá ao mestre da sua guilda e use PRATICAR <nome>. AJUDA <nome> explica cada uma.`);
    },
  },
  {
    name: 'praticar',
    aliases: ['treinar', 'aprender', 'practice', 'prac', 'train', 'learn'],
    run({ game, player: p, args }) {
      const { data } = game;
      const t = data.tables.practice;
      const master = masterHere(p);
      const guild = data.classes[p.rec.cls]?.guild ?? 'a guilda da sua classe';
      if (!master) {
        const other = [...p.room.mobs].find((m) => m.def.teaches);
        if (other) return p.line('plain', `${other.Name} não ensina a sua classe. A sua guilda, em Valdoren: ${guild}.`);
        return p.line('plain', `Aqui não há mestre. A guilda da sua classe, em Valdoren: ${guild}. PERICIAS mostra o que você já sabe.`);
      }
      const upTo = master.def.teaches!.upTo;
      if (!args.length) {
        p.line('title', `${master.Name} ensina`);
        showSkills(game, p, upTo);
        p.line('system', `Práticas: ${p.data.practices}. Cada PRATICAR <nome> gasta uma. O mestre leva você até ${t.masterCap}%; o resto vem com o uso.`);
        if (upTo !== undefined && classSkills(game, p.rec.cls).some((s) => s.level > upTo)) p.line('system', `O que passa do nível ${upTo} se aprende na sua guilda, em Valdoren: ${guild}.`);
        return;
      }
      const found = findSkill(game, p, args, ['skill', 'spell', 'passive'], false, true);
      if (!found) return p.line('plain', `${master.Name} não conhece nada com esse nome que sirva à sua classe. PRATICAR sozinho mostra a lista.`);
      const { id, def } = found;
      const level = def.classes[p.rec.cls]!;
      if (upTo !== undefined && level > upTo) return p.line('plain', `${master.Name} diz: 'Isso já é coisa para a sua guilda, em Valdoren: ${guild}.'`);
      if (level > p.level) return p.line('plain', `${master.Name} diz: 'Volte no nível ${level}. Cada coisa a seu tempo.'`);
      const known = learned(p, id);
      if (known >= t.masterCap) return p.line('plain', `${master.Name} diz: 'O que eu podia ensinar de ${def.name}, você já sabe. Agora é usar.'`);
      if (p.data.practices <= 0) return p.line('plain', 'Você não tem práticas sobrando. Cada nível novo traz mais.');
      const gain = Math.max(5, Math.round(t.gain + t.perInt * attrBonus(p.attr('int'))));
      const now = Math.min(t.masterCap, known + gain);
      p.data.practices--;
      p.data.skills[id] = now;
      p.dirty = true;
      p.skillsDirty = true;
      p.line('good', known <= 0 ? `${master.Name} ensina você: ${def.name}. (${now}%)` : `Você pratica ${def.name} com ${master.name}. (${now}%)`);
      if (def.weapon) p.line('system', `Com uma arma dessa família na mão: ataque ${signed(proficiencyBonus(data.tables, now))}.`);
      else if (known <= 0) p.line('system', def.kind === 'passive' ? 'Essa funciona por conta própria: não precisa de comando.' : `Para usar: ${usage(def)}.`);
      game.world.toRoom(p.room, 'plain', `${p.name} pratica com ${master.name}.`, [p]);
      game.world.refreshRoom(p.room);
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
