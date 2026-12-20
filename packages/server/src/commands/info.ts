import type { CardPart } from '@aurinor/shared';
import { ATTRS, type Attr } from '../data/schema';
import { attackOf, defenseOf } from '../engine/combat';
import { isWarning, NEED_LABEL, needEffect, needLevel, needName, NEEDS } from '../engine/needs';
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
      const capped = p.rec.level >= game.data.tables.levelCap;
      const need = xpToNext(game.data.tables, p.rec.level);
      const body = NEEDS.map((need) => {
        const level = needLevel(game, p, need);
        return { label: NEED_LABEL[need], name: needName(p, level), effect: needEffect(need, level), warn: isWarning(level) };
      });
      const state = [...body.filter((b) => b.warn).map((b) => b.name), d.wimpy > 0 ? `covardia em ${d.wimpy}` : ''].filter(Boolean);
      const attack = attackOf(game, p);
      const defense = defenseOf(game, p);
      const limit = carryLimit(game.data.tables, p.attr('str'));
      const xpNote = capped ? 'nível máximo desta fase' : `faltam ${Math.max(0, need - d.xp)} para o nível ${p.rec.level + 1}`;
      p.card(
        {
          title: p.name,
          sub: `${race} ${cls} · nível ${p.rec.level}`,
          parts: [
            {
              k: 'bars',
              items: [
                { l: 'Vida', v: d.hp, max: p.maxHp, tone: 'hp' },
                { l: 'Mana', v: d.mana, max: p.maxMana, tone: 'mana' },
                { l: 'Movimento', v: d.move, max: p.maxMove, tone: 'move' },
                { l: 'Experiência', v: capped ? 1 : Math.min(d.xp, need), max: capped ? 1 : need, tone: 'xp', note: capped ? `${d.xp} · ${xpNote}` : `${d.xp} de ${need} · ${xpNote}` },
              ],
            },
            { k: 'head', s: 'Atributos' },
            { k: 'stats', items: ATTRS.map((a) => ({ l: ATTR_NAME[a], v: String(p.attr(a)) })) },
            { k: 'head', s: 'Combate' },
            {
              k: 'stats',
              items: [
                { l: 'Ataque', v: String(attack) },
                { l: 'Defesa', v: String(defense) },
                { l: 'Carga', v: `${p.load} de ${limit}` },
                { l: 'Abates', v: String(d.kills) },
                { l: 'Mortes', v: String(d.deaths) },
              ],
            },
            { k: 'head', s: 'Posses' },
            {
              k: 'stats',
              items: [
                { l: 'Ouro', v: String(d.gold) },
                { l: 'No banco', v: String(d.bank) },
                { l: 'Práticas', v: String(d.practices) },
                { l: 'Alinhamento', v: alignText(d.align) },
              ],
            },
            { k: 'head', s: 'Corpo' },
            { k: 'rows', items: body.map((b) => ({ l: b.label, s: b.effect, r: b.name })) },
            ...(d.wimpy > 0 ? [{ k: 'note' as const, s: `Covardia em ${d.wimpy}: abaixo disso de vida, você foge da luta.` }] : []),
          ],
        },
        [
          `${p.name}, ${race} ${cls} — nível ${p.rec.level}`,
          `Vida ${d.hp}/${p.maxHp}   Mana ${d.mana}/${p.maxMana}   Movimento ${d.move}/${p.maxMove}`,
          ATTRS.map((a) => `${ATTR_NAME[a]} ${p.attr(a)}`).join('   '),
          `Ataque ${attack}   Defesa ${defense}   Carga ${p.load} de ${limit}`,
          `Experiência ${d.xp} (${xpNote})`,
          `Ouro ${d.gold} (banco ${d.bank})   Práticas ${d.practices}   Alinhamento ${alignText(d.align)}`,
          `Abates ${d.kills}   Mortes ${d.deaths}${state.length ? `   (${state.join(', ')})` : ''}`,
          ...body.map((b) => `${b.label}: ${b.name} (${b.effect})`),
        ],
      );
    },
  },
  {
    name: 'quem',
    whileAsleep: true,
    aliases: ['who'],
    run({ game, player: p }) {
      const players = [...game.world.players.values()].sort((a, b) => b.rec.level - a.rec.level || a.name.localeCompare(b.name, 'pt-BR'));
      const plain = ['Aventureiros em Aurinor'];
      const rows = players.map((o) => {
        const race = kindName(game.data.races[o.rec.race], o.gender, o.rec.race);
        const cls = kindName(game.data.classes[o.rec.cls], o.gender, o.rec.cls);
        const tags = `${o === p ? ' (você)' : ''}${o.isAdmin ? ' [admin]' : ''}${o.linkDeadAt ? ' (sem conexão)' : ''}`;
        plain.push(`  [${String(o.rec.level).padStart(2)} ${race} ${cls}] ${o.name}${tags}`);
        return { l: `${o.name}${tags}`, s: `${race} ${cls}`, r: `nível ${o.rec.level}`, dim: !!o.linkDeadAt };
      });
      const count = players.length === 1 ? 'Só você on-line agora.' : `${players.length} on-line.`;
      plain.push(count);
      p.card({ title: 'Aventureiros em Aurinor', sub: count, parts: [{ k: 'rows', items: rows }] }, plain);
    },
  },
  {
    name: 'ajuda',
    whileAsleep: true,
    aliases: ['help', 'comandos', '?'],
    run({ game, player: p, args }) {
      const topics = game.data.help.filter((t) => p.isAdmin || !t.admin);
      if (!args.length) {
        const tip = 'Digite AJUDA <tema> ou AJUDA <comando>. Exemplo: AJUDA SUSSURRAR.';
        p.card(
          {
            title: 'Ajuda',
            sub: 'Toque num tema para ler',
            parts: [{ k: 'rows', items: topics.map((t) => ({ l: t.title, s: t.commands.join(', ') || undefined, a: [{ cmd: `ajuda ${t.id}`, label: 'Ler' }] })) }, { k: 'note', s: tip }],
          },
          ['Ajuda', ...topics.map((t) => `  ${t.id.padEnd(10)} ${t.commands.join(', ')}`), tip],
        );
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
        const passive = 'Funciona por conta própria, sem comando. Quanto mais praticada, mais vezes acontece.';
        const how = `Como usar: ${usage(s)}.${cost.length ? ` Custa ${cost.join(' e ')}.` : ''}${s.cooldown ? ` Fica pronta de novo em ${s.cooldown} rodadas.` : ''}`;
        const parts: CardPart[] = [{ k: 'text', s: s.desc }];
        if (s.kind === 'passive') parts.push({ k: 'text', s: passive });
        else {
          parts.push({ k: 'text', s: `Como usar: ${usage(s)}` });
          const facts = [...(cost.length ? [{ l: 'Custo', v: cost.join(' e ') }] : []), ...(s.cooldown ? [{ l: 'Pronta de novo em', v: `${s.cooldown} rodadas` }] : [])];
          if (facts.length) parts.push({ k: 'stats', items: facts });
        }
        parts.push({ k: 'head', s: 'Quem aprende' }, { k: 'rows', items: Object.entries(s.classes).map(([cls, level]) => ({ l: game.data.classes[cls]?.name ?? cls, r: `nível ${level}` })) });
        p.card({ title: capitalize(s.name), sub: capitalize(kind), parts }, [`${capitalize(s.name)} — ${kind}`, s.desc, `Quem aprende: ${who.join(', ')}.`, s.kind !== 'passive' ? how : passive]);
        return;
      }
      if (!topic) return p.line('plain', 'Não há ajuda sobre isso. Digite AJUDA para ver os temas.');
      const lines = topic.text.trim().split('\n');
      p.card(
        {
          title: topic.title,
          sub: topic.commands.length ? `Ajuda · ${topic.commands.join(', ')}` : 'Ajuda',
          parts: [...lines.filter((line) => line.trim()).map((line) => ({ k: 'text' as const, s: line.trim() })), { k: 'chips', items: [{ cmd: 'ajuda', label: 'Todos os temas' }] }],
        },
        [topic.title, ...lines],
      );
    },
  },
];
