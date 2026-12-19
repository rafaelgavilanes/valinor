import { ATTRS, type Attr } from '../data/schema';
import { attackOf, defenseOf } from '../engine/combat';
import { carryLimit, xpToNext } from '../engine/rules';
import { findSkill } from '../engine/skills';
import { usage } from './skills';
import { capitalize, kindName, normalize } from '../text/pt';
import type { CommandDef } from './registry';

export const ATTR_NAME: Record<Attr, string> = {
  str: 'Força',
  int: 'Inteligência',
  wis: 'Sabedoria',
  dex: 'Destreza',
  con: 'Constituição',
};

function alignText(a: number): string {
  if (a >= 350) return 'bom';
  if (a <= -350) return 'mau';
  return 'neutro';
}

export const infoCommands: CommandDef[] = [
  {
    name: 'ficha',
    whileAsleep: true,
    aliases: ['status', 'score', 'sc'],
    run({ game, player: p }) {
      const d = p.data;
      const race = kindName(game.data.races[p.rec.race], p.gender, p.rec.race);
      const cls = kindName(game.data.classes[p.rec.cls], p.gender, p.rec.cls);
      p.line('title', `${p.name}, ${race} ${cls} — nível ${p.rec.level}`);
      p.line('plain', `Vida ${d.hp}/${p.maxHp}   Mana ${d.mana}/${p.maxMana}   Movimento ${d.move}/${p.maxMove}`);
      p.line('plain', ATTRS.map((a) => `${ATTR_NAME[a]} ${p.attr(a)}`).join('   '));
      p.line('plain', `Ataque ${attackOf(game, p)}   Defesa ${defenseOf(game, p)}   Carga ${p.load} de ${carryLimit(game.data.tables, p.attr('str'))}`);
      const capped = p.rec.level >= game.data.tables.levelCap;
      const need = xpToNext(game.data.tables, p.rec.level);
      p.line('plain', capped ? `Experiência ${d.xp} (nível máximo desta fase)` : `Experiência ${d.xp} (faltam ${Math.max(0, need - d.xp)} para o nível ${p.rec.level + 1})`);
      p.line('plain', `Ouro ${d.gold} (banco ${d.bank})   Práticas ${d.practices}   Alinhamento ${alignText(d.align)}`);
      const state = [d.hunger <= 0 ? 'com fome' : '', d.thirst <= 0 ? 'com sede' : '', d.wimpy > 0 ? `covardia em ${d.wimpy}` : ''].filter(Boolean);
      p.line('plain', `Abates ${d.kills}   Mortes ${d.deaths}${state.length ? `   (${state.join(', ')})` : ''}`);
    },
  },
  {
    name: 'quem',
    whileAsleep: true,
    aliases: ['who'],
    run({ game, player: p }) {
      const players = [...game.world.players.values()].sort((a, b) => b.rec.level - a.rec.level || a.name.localeCompare(b.name, 'pt-BR'));
      p.line('title', 'Aventureiros em Aurinor');
      for (const o of players) {
        const race = kindName(game.data.races[o.rec.race], o.gender, o.rec.race);
        const cls = kindName(game.data.classes[o.rec.cls], o.gender, o.rec.cls);
        const tags = `${o === p ? ' (você)' : ''}${o.isAdmin ? ' [admin]' : ''}${o.linkDeadAt ? ' (sem conexão)' : ''}`;
        p.line('player', `  [${String(o.rec.level).padStart(2)} ${race} ${cls}] ${o.name}${tags}`);
      }
      p.line('plain', players.length === 1 ? 'Só você on-line agora.' : `${players.length} on-line.`);
    },
  },
  {
    name: 'ajuda',
    whileAsleep: true,
    aliases: ['help', 'comandos', '?'],
    run({ game, player: p, args }) {
      const topics = game.data.help.filter((t) => p.isAdmin || !t.admin);
      if (!args.length) {
        p.line('title', 'Ajuda');
        for (const t of topics) p.line('plain', `  ${t.id.padEnd(10)} ${t.commands.join(', ')}`);
        p.line('system', 'Digite AJUDA <tema> ou AJUDA <comando>. Exemplo: AJUDA SUSSURRAR.');
        return;
      }
      const q = args.join(' ');
      const kinds = ['skill', 'spell', 'passive'] as const;
      const topicOf = (name: string | undefined) => (name ? topics.find((t) => t.commands.includes(name)) : undefined);
      // A whole name wins over a beginning, and a theme or command over a skill. Every skill explains itself from its own data.
      let topic = topics.find((t) => t.id === q || normalize(t.title) === q) ?? topicOf(game.commands.whole(args[0]!, p.isAdmin)?.name);
      let skill = topic ? null : findSkill(game, p, args, [...kinds], true);
      if (!topic && !skill) topic = topicOf(game.commands.resolve(args[0]!, p.isAdmin)?.name) ?? topics.find((t) => t.id.startsWith(q) || normalize(t.title).startsWith(q));
      if (!topic && !skill) skill = findSkill(game, p, args, [...kinds]);
      if (!topic && skill) {
        const s = skill.def;
        const kind = s.kind === 'spell' ? 'magia' : s.kind === 'passive' ? 'perícia passiva' : 'perícia';
        const who = Object.entries(s.classes).map(([cls, level]) => `${game.data.classes[cls]?.name ?? cls} (nível ${level})`);
        const cost = [s.cost.mana ? `${s.cost.mana} de mana` : '', s.cost.move ? `${s.cost.move} de movimento` : ''].filter(Boolean);
        p.line('title', `${capitalize(s.name)} — ${kind}`);
        p.line('plain', s.desc);
        p.line('plain', `Quem aprende: ${who.join(', ')}.`);
        if (s.kind !== 'passive') p.line('plain', `Como usar: ${usage(s)}.${cost.length ? ` Custa ${cost.join(' e ')}.` : ''}${s.cooldown ? ` Fica pronta de novo em ${s.cooldown} rodadas.` : ''}`);
        else p.line('plain', 'Funciona por conta própria, sem comando. Quanto mais praticada, mais vezes acontece.');
        return;
      }
      if (!topic) return p.line('plain', 'Não há ajuda sobre isso. Digite AJUDA para ver os temas.');
      p.line('title', topic.title);
      for (const line of topic.text.trim().split('\n')) p.line('plain', line);
    },
  },
];
