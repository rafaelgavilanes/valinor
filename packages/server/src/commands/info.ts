import { petOf } from '../engine/pets';
import type { CardPart } from '@aurinor/shared';
import { attackOf, defenseOf } from '../engine/combat';
import { isWarning, NEED_LABEL, needEffect, needLevel, needName, NEEDS } from '../engine/needs';
import { ATTR_NAME, SHEET_ORDER, attrEffect, damageText, numbersOf, proficiencyScale, signed } from '../engine/numbers';
import { capOf, carryLimit, loadFactor, xpToNext } from '../engine/rules';
import { findSkill, handling } from '../engine/skills';
import { usage } from './skills';
import { mindEdge, mindHit, mindName } from '../engine/mind';
import { renownRank } from '../engine/standing';
import { capitalize, kindName, normalize } from '../text/pt';
import { bar, cell, grid, span } from '../text/rich';
import type { CommandDef } from './registry';

export const infoCommands: CommandDef[] = [
  {
    name: 'ficha',
    whileAsleep: true,
    whileFainted: true,
    aliases: ['status', 'score', 'sc'],
    run({ game, player: p }) {
      const d = p.data;
      const race = kindName(game.data.races[p.rec.race], p.gender, p.rec.race);
      const cls = kindName(game.data.classes[p.rec.cls], p.gender, p.rec.cls);
      const capped = p.rec.level >= game.data.tables.levelCap;
      const need = xpToNext(game.data.tables, p.rec.level);
      const body = NEEDS.map((need) => {
        const level = needLevel(game, p, need);
        return { label: NEED_LABEL[need], name: needName(p, level), effect: needEffect(need, level), warn: isWarning(level), bonus: level.regen > 1 };
      });
      const attack = attackOf(game, p);
      const defense = defenseOf(game, p);
      const limit = carryLimit(game.data.tables, p.attr('str'));
      const tired = loadFactor(game.data.tables, p.load, limit);
      const xpNote = capped ? 'nível máximo desta fase' : `faltam ${Math.max(0, need - d.xp)} para o nível ${p.rec.level + 1}`;
      // Text, laid out in columns that line up in the log and coloured by what each piece is.
      p.rich('title', [p.name]);
      p.rich('plain', [span('dim', `${race} ${cls} · nível ${p.rec.level}`)]);
      const gauge = (label: string, tone: 'hp' | 'mana' | 'move', value: number, max: number): void =>
        p.rich('plain', [span('label', label.padEnd(12)), ...bar(tone, value, max), span('value', `  ${value}/${max}`)]);
      gauge('Vida', 'hp', d.hp, p.maxHp);
      if (p.maxMana > 0) gauge('Mana', 'mana', d.mana, p.maxMana);
      gauge('Movimento', 'move', d.move, p.maxMove);
      p.rich('plain', [span('label', 'Experiência '), ...bar('xp', capped ? 1 : Math.min(d.xp, need), capped ? 1 : need), span('value', `  ${d.xp}`), ...(capped ? [] : [span('dim', `/${need}`)])]);
      p.rich('plain', [span('dim', `${' '.repeat(12)}${xpNote}`)]);

      const block = (title: string, cells: Array<[string, string]>): void => {
        p.rich('plain', [span('head', title)]);
        for (const row of grid(cells.map(([label, value]) => cell(label, value, 12, 4)), 2)) p.rich('plain', row);
      };
      // Each attribute with what its value gives: body first, then mind.
      p.rich('plain', [span('head', 'Atributos')]);
      for (const a of SHEET_ORDER) p.rich('plain', [...cell(ATTR_NAME[a], String(p.attr(a)), 12, 3), span('dim', `  ${attrEffect(game.data, a, p.attr(a))}`)]);
      block('Combate', [['Ataque', String(attack)], ['Abates', String(d.kills)], ['Defesa', String(defense)], ['Mortes', String(d.deaths)]]);
      p.rich('plain', [span('label', 'Dano'.padEnd(12)), span('value', ` ${damageText(numbersOf(game, p).damage)} por golpe`)]);
      const hand = handling(game, p, p.equipment.wield?.def);
      if (hand) p.rich('plain', [span('label', 'Arma'.padEnd(12)), span('value', ` ${hand.def.name} ${hand.known}%`), p.level < game.data.tables.weapons.from ? span('dim', `  pesa do nível ${game.data.tables.weapons.from} em diante`) : span(hand.bonus > 0 ? 'good' : hand.bonus < 0 ? 'bad' : 'dim', `  ataque ${signed(hand.bonus)}`)]);
      p.rich('plain', [span('label', 'Carga'.padEnd(12)), span('value', ` ${p.load} de ${limit}`), ...(tired > 1 ? [span('bad', `  o peso cansa: movimento ×${String(tired).replace('.', ',')}`)] : [])]);
      p.rich('plain', [span('dim', 'De onde vem cada número: '), span('cmd', 'ATRIBUTOS')], [{ cmd: 'atributos', label: 'Ver de onde vem' }]);
      block('Posses', [['Ouro', String(d.gold)], ['No banco', String(d.bank)], ['Práticas', String(d.practices)]]);
      p.rich('plain', [span('label', 'Renome'.padEnd(12)), span('value', ` ${d.renown ?? 0}`), span('dim', `  ${renownRank(game.data.tables, d.renown ?? 0)}`)]);
      const pet = petOf(game, p);
      if (pet) p.rich('plain', [span('label', 'Mascote'.padEnd(12)), span('value', ` ${pet.name}`), span('dim', `  ${pet.def.short}`)], [{ cmd: 'mascote', label: 'Ver o mascote' }]);
      if (d.attrPoints) p.rich('plain', [span('label', 'Pontos'.padEnd(12)), span('good', ` ${d.attrPoints} de atributo: `), span('cmd', 'MELHORAR')], [{ cmd: 'melhorar', label: 'Melhorar um atributo' }]);
      p.rich('plain', [span('head', 'Corpo e cabeça')]);
      const edge = mindEdge(game.data.tables, p);
      p.rich('plain', [span('label', 'Mente '), span(Math.abs(d.mind) >= 30 ? 'bad' : Math.abs(d.mind) <= 10 ? 'good' : 'value', mindName(p)), span('dim', ` (${d.mind})`)]);
      p.rich('plain', [span('dim', `${' '.repeat(6)}ataque ${signed(mindHit(game.data.tables, p))} · perícias ${signed(edge)}%`)]);
      for (const b of body) {
        p.rich('plain', [span('label', b.label.padEnd(6)), span(b.warn ? 'bad' : b.bonus ? 'good' : 'value', b.name)]);
        p.rich('plain', [span('dim', `${' '.repeat(6)}${b.effect}`)]);
      }
      if (d.wimpy > 0) p.rich('plain', [span('label', 'Covardia'.padEnd(12)), span('value', ` foge abaixo de ${d.wimpy} de vida`)]);
    },
  },
  {
    name: 'quem',
    whileAsleep: true,
    whileFainted: true,
    aliases: ['who'],
    run({ game, player: p }) {
      const players = [...game.world.players.values()].sort((a, b) => b.rec.level - a.rec.level || a.name.localeCompare(b.name, 'pt-BR'));
      p.rich('title', ['Aventureiros em Aurinor']);
      for (const o of players) {
        const race = kindName(game.data.races[o.rec.race], o.gender, o.rec.race);
        const cls = kindName(game.data.classes[o.rec.cls], o.gender, o.rec.cls);
        const fame = (o.data.renown ?? 0) >= (game.data.tables.renown.ranks[1]?.at ?? 1) ? ` · ${renownRank(game.data.tables, o.data.renown ?? 0)}` : '';
        const tags = `${fame}${o === p ? ' (você)' : ''}${o.isAdmin ? ' [admin]' : ''}${o.linkDeadAt ? ' (sem conexão)' : ''}`;
        p.rich('player', [span('dim', '  ['), span('value', String(o.rec.level).padStart(2)), span('label', ` ${race} ${cls}`), span('dim', '] '), o.name, ...(o.data.title ? [span('label', `${/^[,.]/.test(o.data.title) ? '' : ' '}${o.data.title}`)] : []), span('dim', tags)]);
      }
      p.rich('plain', [span('dim', players.length === 1 ? 'Só você on-line agora.' : `${players.length} on-line.`)]);
    },
  },
  {
    name: 'ajuda',
    whileAsleep: true,
    whileFainted: true,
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
        const kind = s.weapon ? 'proficiência em arma' : s.kind === 'spell' ? 'magia' : s.kind === 'passive' ? 'perícia passiva' : 'perícia';
        const who = Object.entries(s.classes).map(([cls, level]) => `${game.data.classes[cls]?.name ?? cls} (nível ${level}, até ${capOf(game.data.tables, s, cls)}%)`);
        const cost = [s.cost.mana ? `${s.cost.mana} de mana` : '', s.cost.move ? `${s.cost.move} de movimento` : ''].filter(Boolean);
        const tw = game.data.tables;
        const passive = s.weapon
          ? `Vale sozinha, com uma arma dessa família na mão. O mestre começa, e daí em diante ela sobe a cada golpe, certo ou errado. ${capitalize(proficiencyScale(tw))}.`
          : 'Funciona por conta própria, sem comando. Quanto mais praticada, mais vezes acontece.';
        const how = `Como usar: ${usage(s)}.${cost.length ? ` Custa ${cost.join(' e ')}.` : ''} Ocupa ${s.wait} segundos.`;
        const parts: CardPart[] = [{ k: 'text', s: s.desc }];
        if (s.kind === 'passive') parts.push({ k: 'text', s: passive });
        else {
          parts.push({ k: 'text', s: `Como usar: ${usage(s)}` });
          const facts = [...(cost.length ? [{ l: 'Custo', v: cost.join(' e ') }] : []), { l: 'Ocupa você por', v: `${s.wait} segundos` }];
          if (facts.length) parts.push({ k: 'stats', items: facts });
        }
        parts.push({ k: 'head', s: 'Quem aprende' }, { k: 'rows', items: Object.entries(s.classes).map(([cls, level]) => ({ l: game.data.classes[cls]?.name ?? cls, r: `nível ${level}, até ${capOf(tw, s, cls)}%` })) });
        parts.push({ k: 'chips', items: [{ cmd: 'ajuda', label: 'Todos os temas' }] });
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
