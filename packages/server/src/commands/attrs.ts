import type { SpanClass } from '@aurinor/shared';
import { ATTRS, type Attr } from '../data/schema';
import { blowOf } from '../engine/combat';
import { needMod } from '../engine/needs';
import { ATTR_NAME, SHEET_ORDER, attrUses, damageText, mentalAttr, numbersOf, odds, proficiencyScale, signed, skillsOn } from '../engine/numbers';
import { handling } from '../engine/skills';
import { attrBonus, learnAt, learnOdds } from '../engine/rules';
import { critChance, foesOf, KIND_NAME } from '../engine/strike';
import type { Game } from '../game';
import { capitalize, joinList, kindName, normalize } from '../text/pt';
import { span } from '../text/rich';
import { affectMod } from '../world/affects';
import type { Player } from '../world/player';
import type { CommandDef } from './registry';

type Row = [label: string, value: string, tone: SpanClass];

const tone = (n: number): SpanClass => (n > 0 ? 'good' : n < 0 ? 'bad' : 'dim');
/** A bonus that only ever helps: a weak attribute takes nothing away here. */
const gain = (label: string, bonus: number): Row => [label, signed(Math.max(0, bonus)), tone(Math.max(0, bonus))];
const plain = (label: string, bonus: number): Row => [label, signed(bonus), tone(bonus)];

/** Everything one attribute is doing for this character right now, a line each. */
function attrRows(game: Game, p: Player, a: Attr): Row[] {
  const { data } = game;
  const t = data.tables;
  const b = attrBonus(p.attr(a));
  const cls = p.rec.cls;
  const casts = Object.values(data.skills).some((s) => s.kind === 'spell' && s.classes[cls] !== undefined);
  const mana: Row[] = casts && mentalAttr(data, cls) === a ? [gain('Mana a cada nível', b)] : [];
  const names = skillsOn(data, cls, a);
  const skills: Row[] = names.length ? [gain(`Dano de ${names.length > 3 ? `${names.slice(0, 3).join(', ')} e outras` : joinList(names)}`, b)] : [];
  // Mana comes back by the better of the two attributes of the mind.
  const mind: Row[] = (a === 'int' ? p.attr('int') >= p.attr('wis') : a === 'wis' && p.attr('wis') > p.attr('int')) ? [gain('Mana que volta por minuto', b)] : [];
  switch (a) {
    case 'str':
      return [plain('Ataque e dano (corte, impacto, punhos)', b), ...skills, ['Carga máxima', `${t.carry.base + t.carry.perStr * p.attr('str')} de peso`, 'value']];
    case 'dex':
      return [
        plain('Defesa', b),
        plain('Ataque e dano (arma perfurante)', b),
        ...skills,
        ['Chance de FUGIR', `${Math.max(20, Math.min(95, t.combat.fleeChance + 5 * b))}%`, 'value'],
        gain('Movimento a cada nível e por minuto', b),
      ];
    case 'con':
      return [plain('Vida a cada nível', b), gain('Vida que volta por minuto', b)];
    case 'int':
      return [...mana, ...skills, ...mind, ['O que o mestre ensina começa em', `${learnAt(t, p.attr(a))}%`, 'value'], [`Com a perícia em ${t.practice.good}%, cada uso ensina`, `${learnOdds(t, t.practice.good, p.attr(a))}% das vezes`, 'value']];
    case 'wis':
      return [...mana, ...skills, ...mind, gain('Práticas a cada nível', b)];
  }
}

/** The pieces a number is the sum of, without the ones that add nothing: "nível 1 · Força +2". */
function sumOf(parts: Array<[string, number] | string>): string {
  return parts
    .filter((part) => typeof part === 'string' || part[1] !== 0)
    .map((part) => (typeof part === 'string' ? part : `${part[0]} ${signed(part[1])}`))
    .join(' · ');
}

export const attrCommands: CommandDef[] = [
  {
    name: 'atributos',
    aliases: ['atr', 'attr', 'attributes', 'bonus', 'numeros'],
    whileAsleep: true,
    run({ game, player: p }) {
      const cls = game.data.classes[p.rec.cls];
      const n = numbersOf(game, p);
      p.rich('title', ['O que os seus números dão']);
      p.rich('plain', [span('dim', 'O bônus de um atributo é +1 a cada 2 pontos acima de 10: vem no 12, no 14, no 16. Abaixo de 10 ele tira.')]);
      // Body first, then mind: the order of the sheet.
      for (const a of SHEET_ORDER) {
        const b = attrBonus(n.attrs[a]);
        const worn = n.attrs[a] - p.data.attrs[a];
        p.rich('plain', [span('head', ATTR_NAME[a]), span('value', ` ${n.attrs[a]}`), span(tone(b), `  bônus ${signed(b)}`), ...(worn ? [span('dim', `  (${p.data.attrs[a]} seus, ${signed(worn)} de equipamento e efeitos)`)] : [])]);
        for (const [label, value, c] of attrRows(game, p, a)) p.rich('plain', [span('label', `${label} `), span(c, value)]);
      }
      const hit = affectMod(p, 'hit');
      const armor = affectMod(p, 'armor');
      const dam = affectMod(p, 'dam');
      const blow = blowOf(game, p);
      const weapon = p.equipment.wield;
      const hand = handling(game, p, weapon?.def);
      const trained = Math.floor(p.level * (cls?.attackFactor ?? 0.5));
      const fight = odds(game, n, p.level);
      p.rich('plain', [span('head', 'Ataque'), span('value', ` ${n.attack}`)]);
      p.rich('plain', [
        span('dim', sumOf([`${kindName(cls, p.gender, p.rec.cls)} de nível ${p.level}: ${trained}`, [ATTR_NAME[blow.attr], attrBonus(n.attrs[blow.attr])], ...(hand ? [[`proficiência em ${hand.def.name}`, hand.bonus] as [string, number]] : []), ['equipamento', p.mod('hit') - hit], ['efeitos', hit], ['fome', needMod(game, p, 'hit')]])),
      ]);
      if (hand) p.rich('plain', [span('label', `Proficiência em ${hand.def.name}: `), span('value', `${hand.known}%`), span('dim', `. ${capitalize(proficiencyScale(game.data.tables))}.`)]);
      else if (!weapon) p.rich('plain', [span('dim', 'De mãos vazias não há proficiência: o ataque não ganha nem perde.')]);
      p.rich('plain', ['Você acerta ', span('value', `${fight.hit}%`), ' dos golpes numa criatura do seu nível. Cada ponto de ataque vale ', span('value', `${game.data.tables.combat.hitPerPoint}%`), '.']);
      p.rich('plain', [span('head', 'Defesa'), span('value', ` ${n.defense}`)]);
      p.rich('plain', [
        span('dim', sumOf([`armadura ${p.mod('armor') - armor}`, ['Destreza', attrBonus(n.attrs.dex)], ['raça', game.data.races[p.rec.race]?.traits.defense ?? 0], ['efeitos', armor], ['sede', needMod(game, p, 'armor')]])),
      ]);
      p.rich('plain', ['Uma criatura do seu nível acerta ', span('value', `${fight.hurt}%`), ' dos golpes em você. Cada ponto de defesa tira ', span('value', `${game.data.tables.combat.hitPerPoint}%`), '.']);
      p.rich('plain', [span('head', 'Dano'), span('value', ` ${damageText(n.damage)} por golpe`)]);
      p.rich('plain', [
        span('dim', sumOf([`${weapon ? weapon.name : 'punhos'} ${blow.dice[0]}d${blow.dice[1]}`, [ATTR_NAME[blow.attr], attrBonus(n.attrs[blow.attr])], ['equipamento', p.mod('dam') - dam], ['efeitos', dam]])),
      ]);
      p.rich('plain', [span('head', 'Acerto crítico'), span('value', ` ${critChance(game, p)}%`), span('dim', ` dos golpes que acertam: dano ×${game.data.tables.crit.times}. Destreza e classe aumentam.`)]);
      p.rich('plain', [span('head', 'Você bate mais forte em'), ...[...foesOf(game.data, p.rec.race, p.rec.cls)].flatMap(([kind, percent], i) => [span('dim', i ? ' · ' : ' '), span('label', `${KIND_NAME[kind]} `), span('good', `+${percent}%`)])]);
      p.rich('plain', [span('dim', 'Os pontos de atributo vêm da criação do personagem. Equipamento e magias somam por cima, e OLHAR <objeto> mostra o que cada peça muda.')]);
    },
  },
  {
    name: 'melhorar',
    aliases: ['evoluir', 'improve'],
    whileAsleep: true,
    run({ game, player: p, args }) {
      const { attrEvery, attrMax } = game.data.tables.levelUp;
      const points = p.data.attrPoints ?? 0;
      if (!args.length) {
        p.rich('title', ['Melhorar um atributo']);
        p.rich('plain', [span('dim', `Você ganha 1 ponto a cada ${attrEvery} níveis. Cada ponto sobe um atributo em 1, até ${attrMax}. O bônus vem a cada 2.`)]);
        for (const a of SHEET_ORDER) {
          const own = p.data.attrs[a];
          const now = attrBonus(p.attr(a));
          const then = attrBonus(p.attr(a) + 1);
          const gain = own >= attrMax ? span('dim', '  no máximo') : then > now ? span('good', `  bônus ${signed(now)} → ${signed(then)}`) : span('dim', `  bônus ${signed(now)} (sobe no ${p.attr(a) + 2})`);
          p.rich('item', [span('label', ATTR_NAME[a].padEnd(13)), span('value', String(own).padStart(2)), gain, span('dim', `  ${attrUses(game.data, p.rec.cls, a)[0]}`)], points > 0 && own < attrMax ? [{ cmd: `melhorar ${normalize(ATTR_NAME[a])}`, label: `Subir ${ATTR_NAME[a]}` }] : []);
        }
        if (points > 0) p.rich('plain', ['Você tem ', span('value', String(points)), points === 1 ? ' ponto' : ' pontos', ' para gastar. ', span('cmd', 'MELHORAR FORÇA'), ', ou toque numa linha. Não dá para desfazer.']);
        else p.rich('plain', [span('dim', p.level >= game.data.tables.levelCap ? 'Você não tem pontos para gastar.' : `Você não tem pontos agora. O próximo vem no nível ${(Math.floor(p.level / attrEvery) + 1) * attrEvery}.`)]);
        return;
      }
      const word = normalize(args[0]!);
      const attr = ATTRS.find((a) => a === word || normalize(ATTR_NAME[a]).startsWith(word));
      if (!attr) return p.line('plain', 'Melhorar o quê? Força, Destreza, Constituição, Inteligência ou Sabedoria.');
      if (points <= 0) return p.line('plain', 'Você não tem ponto de atributo para gastar. MELHORAR mostra quando vem o próximo.');
      if (p.data.attrs[attr] >= attrMax) return p.line('plain', `${ATTR_NAME[attr]} já está no máximo, ${attrMax}.`);
      const before = attrBonus(p.attr(attr));
      p.data.attrs[attr]++;
      p.data.attrPoints = points - 1;
      p.dirty = true;
      p.vitalsDirty = true;
      const after = attrBonus(p.attr(attr));
      p.line('good', `${ATTR_NAME[attr]}: ${p.data.attrs[attr] - 1} → ${p.data.attrs[attr]}.${after > before ? ` Bônus ${signed(before)} → ${signed(after)}.` : ` O bônus sobe no ${p.attr(attr) + 1}.`}`);
      if (attr === 'con' && after > before) p.line('system', 'A vida a mais vem nos próximos níveis.');
      p.line('system', p.data.attrPoints ? `Restam ${p.data.attrPoints}.` : 'ATRIBUTOS mostra o que mudou nos seus números.');
    },
  },
];
