import type { SpanClass } from '@aurinor/shared';
import { ATTRS } from '../data/schema';
import { blowOf } from '../engine/combat';
import { ATTR_NAME, SHEET_ORDER, attrEffect, attrUses, damageText, numbersOf, odds, proficiencyScale, signed } from '../engine/numbers';
import { mindHit } from '../engine/mind';
import { handling, knownPassive, passiveOdds } from '../engine/skills';
import { attrGives, classAttack } from '../engine/rules';
import { capitalize, kindName, normalize } from '../text/pt';
import { span } from '../text/rich';
import { affectMod } from '../world/affects';
import type { CommandDef } from './registry';

const tone = (n: number): SpanClass => (n > 0 ? 'good' : n < 0 ? 'bad' : 'dim');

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
    whileFainted: true,
    run({ game, player: p }) {
      const cls = game.data.classes[p.rec.cls];
      const n = numbersOf(game, p);
      p.rich('title', ['O que os seus números dão']);
      const t = game.data.tables;
      // Body first, then mind: the order of the sheet.
      for (const a of SHEET_ORDER) {
        const worn = n.attrs[a] - p.data.attrs[a];
        p.rich('plain', [span('head', ATTR_NAME[a]), span('value', ` ${n.attrs[a]}`), ...(worn ? [span('dim', `  (${p.data.attrs[a]} seus, ${signed(worn)} de equipamento e efeitos)`)] : [])]);
        p.rich('plain', [span('label', `${capitalize(attrUses(a).join(', '))}. `), span('value', `${capitalize(attrEffect(game.data, a, n.attrs[a]))}.`)]);
      }
      const hit = affectMod(p, 'hit');
      const armor = affectMod(p, 'armor');
      const dam = affectMod(p, 'dam');
      const blow = blowOf(game, p);
      const weapon = p.equipment.wield;
      const hand = handling(game, p, weapon?.def);
      const trained = Math.floor(classAttack(cls, p.level));
      const fight = odds(game, n, p.level);
      p.rich('plain', [span('head', 'Ataque'), span('value', ` ${n.attack}`)]);
      p.rich('plain', [
        span('dim', sumOf([`${kindName(cls, p.gender, p.rec.cls)} de nível ${p.level}: ${trained}`, ['Força', attrGives(t, 'strHit', n.attrs.str)], ...(hand ? [[`proficiência em ${hand.def.name}`, hand.bonus] as [string, number]] : []), ['equipamento', p.mod('hit') - hit], ['efeitos', hit], ['cabeça', mindHit(t, p)]])),
      ]);
      if (hand) p.rich('plain', [span('label', `Proficiência em ${hand.def.name}: `), span('value', `${hand.known}%`), span('dim', `. ${capitalize(proficiencyScale(game.data.tables))}.`)]);
      else if (!weapon) p.rich('plain', [span('dim', 'De mãos vazias não há proficiência: o ataque não ganha nem perde.')]);
      p.rich('plain', ['Você acerta ', span('value', `${fight.hit}%`), ' dos golpes numa criatura do seu nível. O golpe é um dado de 20, e cada ponto de ataque vale ', span('value', '5%'), '.']);
      p.rich('plain', [span('head', 'Defesa'), span('value', ` ${n.defense}`)]);
      p.rich('plain', [
        span('dim', sumOf([`armadura ${p.mod('armor') - armor}`, ['Destreza', attrGives(t, 'dexArmor', n.attrs.dex)], ['raça', game.data.races[p.rec.race]?.traits.defense ?? 0], ['efeitos', armor]])),
      ]);
      p.rich('plain', ['Uma criatura do seu nível acerta ', span('value', `${fight.hurt}%`), ' dos golpes em você. Cada ', String(t.combat.armorStep), ' pontos de defesa tiram ', span('value', '5%'), '.']);
      p.rich('plain', [span('head', 'Dano'), span('value', ` ${damageText(n.damage)} por golpe`)]);
      p.rich('plain', [
        span('dim', sumOf([`${weapon ? weapon.name : 'punhos'} ${blow.dice[0]}d${blow.dice[1]}`, ['Força', attrGives(t, 'strDam', n.attrs.str)], ['equipamento', p.mod('dam') - dam], ['efeitos', dam], ...(blow.times > 1 ? [`golpe pesado ×${blow.times.toFixed(2).replace('.', ',')}`] : [])])),
      ]);
      // What works by itself in a round, against somebody of the same level.
      const more = (['second-attack', 'third-attack', 'dual-wield', 'dodge', 'parry'] as const)
        .map((kind) => ({ skill: knownPassive(game, p, kind), chance: Math.round(passiveOdds(game, p, kind)) }))
        .filter((x) => x.skill && !(x.skill.def.passive === 'dual-wield' && !p.equipment.dual) && !(x.skill.def.passive === 'parry' && !weapon));
      if (more.length) p.rich('plain', [span('head', 'Por rodada'), ...more.flatMap((x, i) => [span('dim', i ? ' · ' : ' '), span('label', `${x.skill!.def.name} `), span('value', `${x.chance}%`)])]);
      p.rich('plain', [span('dim', 'Os atributos são os da criação do personagem. Só equipamento e magias somam por cima, e OLHAR <objeto> mostra o que cada peça muda.')]);
    },
  },
  {
    name: 'melhorar',
    aliases: ['evoluir', 'improve'],
    whileAsleep: true,
    run({ game, player: p, args }) {
      const { attrMax } = game.data.tables.levelUp;
      const points = p.data.attrPoints ?? 0;
      if (!args.length) {
        p.rich('title', ['Melhorar um atributo']);
        if (points <= 0) return p.line('plain', 'Você não tem pontos para gastar. Os atributos são os que você escolheu ao nascer: de lá para cá, só equipamento e magias somam.');
        p.rich('plain', [span('dim', `Pontos guardados do tempo em que os níveis davam atributo. Cada um sobe um atributo em 1, até ${attrMax}.`)]);
        for (const a of SHEET_ORDER) {
          const own = p.data.attrs[a];
          const now = p.attr(a);
          const what = own >= attrMax ? 'no máximo' : `${attrEffect(game.data, a, now)} → ${attrEffect(game.data, a, now + 1)}`;
          p.rich('item', [span('label', ATTR_NAME[a].padEnd(13)), span('value', String(own).padStart(2)), span('dim', `  ${what}`)], own < attrMax ? [{ cmd: `melhorar ${normalize(ATTR_NAME[a])}`, label: `Subir ${ATTR_NAME[a]}` }] : []);
        }
        p.rich('plain', ['Você tem ', span('value', String(points)), points === 1 ? ' ponto' : ' pontos', ' para gastar. ', span('cmd', 'MELHORAR FORÇA'), ', ou toque numa linha. Não dá para desfazer.']);
        return;
      }
      const word = normalize(args[0]!);
      const attr = ATTRS.find((a) => a === word || normalize(ATTR_NAME[a]).startsWith(word));
      if (!attr) return p.line('plain', 'Melhorar o quê? Força, Destreza, Constituição, Inteligência ou Sabedoria.');
      if (points <= 0) return p.line('plain', 'Você não tem ponto de atributo para gastar. Só equipamento e magias somam agora.');
      if (p.data.attrs[attr] >= attrMax) return p.line('plain', `${ATTR_NAME[attr]} já está no máximo, ${attrMax}.`);
      p.data.attrs[attr]++;
      p.data.attrPoints = points - 1;
      p.dirty = true;
      p.vitalsDirty = true;
      p.line('good', `${ATTR_NAME[attr]}: ${p.data.attrs[attr] - 1} → ${p.data.attrs[attr]}. Agora: ${attrEffect(game.data, attr, p.attr(attr))}.`);
      if (attr === 'con') p.line('system', 'A vida a mais vem nos próximos níveis.');
      p.line('system', p.data.attrPoints ? `Restam ${p.data.attrPoints}.` : 'ATRIBUTOS mostra o que mudou nos seus números.');
    },
  },
];
