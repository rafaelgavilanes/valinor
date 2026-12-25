import { contractDone } from '../engine/contracts';
import { attackOf, defenseOf, flee, startFight, whyNotAttack } from '../engine/combat';
import { preyEdge, timesKilled } from '../engine/prey';
import { conditionText, damageFactor, kindOf, repeatFactor } from '../engine/rules';
import { DAMAGE_KINDS, type CreatureKind, type DamageKind } from '../data/schema';
import { joinList } from '../text/pt';
import type { CommandDef } from './registry';

function measure(diff: number): string {
  if (diff <= -5) return 'Nem vale o suor.';
  if (diff <= -2) return 'Parece fácil.';
  if (diff <= 1) return 'Parece uma luta justa.';
  if (diff <= 3) return 'Vai dar trabalho.';
  if (diff <= 6) return 'Só com muita sorte.';
  return 'Seria suicídio.';
}

/** One creature of the kind: "É um animal." */
const KIND_ONE: Record<CreatureKind, string> = { animal: 'um animal', goblin: 'um goblin', people: 'gente', undead: 'um morto-vivo', monster: 'um monstro' };

/** Each kind of damage, as it reads after "fraco contra". */
export const DAMAGE_NAME: Record<DamageKind, string> = {
  slash: 'corte',
  pierce: 'ponta',
  blunt: 'impacto',
  fire: 'fogo',
  cold: 'frio',
  lightning: 'raio',
  energy: 'energia',
  earth: 'terra',
  poison: 'veneno',
  holy: 'luz sagrada',
};

export const fightCommands: CommandDef[] = [
  {
    name: 'matar',
    aliases: ['atacar', 'kill', 'k', 'hit'],
    run({ game, player: p, args }) {
      if (!args.length) return p.line('plain', 'Atacar quem?');
      if (!game.world.canSee(p)) return p.line('plain', 'Está escuro demais para achar um alvo.');
      const target = game.world.findMob(p.room, args) ?? game.world.findPlayer(args[0]!, game.world.visiblePlayers(p.room, p));
      if (!target) return p.line('plain', 'Não há ninguém assim aqui.');
      const why = whyNotAttack(game, p, target);
      if (why) return p.line('plain', why);
      if (p.fighting === target) return p.line('plain', 'Você já está fazendo o melhor que pode!');
      if (p.fighting) return p.line('plain', 'Uma luta de cada vez.');
      if (p.dazed > 0) return p.line('plain', 'Você ainda está no chão.');
      p.line('hit', `Você parte para cima de ${target.name}!`);
      game.world.toRoom(p.room, 'plain', `${p.name} parte para cima de ${target.name}!`, [p]);
      startFight(game, p, target);
    },
  },
  {
    name: 'fugir',
    aliases: ['flee', 'fuga'],
    run({ game, player: p }) {
      flee(game, p);
    },
  },
  {
    name: 'covardia',
    aliases: ['wimpy'],
    whileAsleep: true,
    run({ game, player: p, args }) {
      const { wimpy, wimpyMax } = game.data.tables.flee;
      const max = Math.floor(p.maxHp * wimpyMax);
      const value = args.length ? Number(args[0]) : Math.floor(p.maxHp * wimpy);
      if (!Number.isInteger(value) || value < 0) return p.line('plain', 'Use COVARDIA <vida>. Exemplo: COVARDIA 10. COVARDIA 0 desliga.');
      p.data.wimpy = Math.min(max, value);
      p.dirty = true;
      if (p.data.wimpy === 0) return p.line('plain', 'Covardia desligada. Agora é até o fim.');
      p.line('plain', `Certo. Abaixo de ${p.data.wimpy} de vida, você tenta fugir por conta própria.${value > max ? ` (O limite para você é ${max}.)` : ''}`);
    },
  },
  {
    name: 'considerar',
    aliases: ['medir', 'consider', 'con'],
    run({ game, player: p, args }) {
      if (!args.length) return p.line('plain', 'Medir forças com quem?');
      if (!game.world.canSee(p)) return p.line('plain', 'Está escuro demais para medir quem quer que seja.');
      const mob = game.world.findMob(p.room, args);
      if (!mob) return p.line('plain', 'Não há ninguém assim aqui.');
      if (mob.isNpc) return p.line('plain', `${mob.Name} não é de briga.`);
      // Level tells most of it; gear tips the scale a little.
      const edge = Math.round((mob.attack - defenseOf(game, p) / 2 - (attackOf(game, p) - mob.defense / 2)) * 0.6);
      p.line('plain', `${mob.Name}: ${measure(mob.level - p.level + Math.max(-1, Math.min(1, edge)))}`);
      p.line('plain', `${mob.Name} está ${conditionText(mob.hp, mob.maxHp)}${mob.asleep ? ', e dorme' : ''}.`);
      const kind = kindOf(mob.def);
      const by = (hard: boolean): string[] => DAMAGE_KINDS.filter((k) => (hard ? damageFactor(game.data.tables, mob.def, k) < 1 : damageFactor(game.data.tables, mob.def, k) > 1)).map((k) => DAMAGE_NAME[k]);
      const weak = by(false);
      const hard = by(true);
      if (kind) p.line('plain', `É ${KIND_ONE[kind]}.${weak.length ? ` Sente mais: ${joinList(weak)}.` : ''}${hard.length ? ` Aguenta bem: ${joinList(hard)}.` : ''}`);
      const times = timesKilled(p, mob.key);
      if (times > 0) {
        const worth = Math.round(repeatFactor(game.data.tables, times) * 100);
        const edge = preyEdge(game, p, mob);
        p.line('plain', `Você abateu ${times === 1 ? 'um destes' : `${times} destes`} há pouco: ${worth ? `a experiência é ${worth}% da cheia` : 'não rende mais experiência por enquanto'}.${edge ? ` Mas já conhece o jeito dele: acerto +${edge * 5}%.` : ''}`);
      }
      if (p.data.contract?.mob === mob.key && !contractDone(p.data.contract)) p.line('quest', `É o alvo do seu contrato: ${p.data.contract.n} de ${p.data.contract.need}.`);
    },
  },
];
