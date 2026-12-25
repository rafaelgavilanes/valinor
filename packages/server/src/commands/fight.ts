import { contractDone } from '../engine/contracts';
import { isEvil, smite } from '../engine/standing';
import { attackOf, defenseOf, flee, startFight, whyNotAttack } from '../engine/combat';
import { conditionText, kindOf } from '../engine/rules';
import { KIND_NAME, KIND_ONE, foeEdge } from '../engine/strike';
import type { CommandDef } from './registry';

function measure(diff: number): string {
  if (diff <= -5) return 'Nem vale o suor.';
  if (diff <= -2) return 'Parece fácil.';
  if (diff <= 1) return 'Parece uma luta justa.';
  if (diff <= 3) return 'Vai dar trabalho.';
  if (diff <= 6) return 'Só com muita sorte.';
  return 'Seria suicídio.';
}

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
    run({ player: p, args }) {
      const max = Math.floor(p.maxHp / 2);
      if (!args.length) {
        return p.line('plain', p.data.wimpy > 0 ? `Você foge por conta própria quando a vida cai abaixo de ${p.data.wimpy}. COVARDIA 0 desliga.` : `A covardia está desligada. COVARDIA <vida> liga, até ${max}.`);
      }
      const value = Number(args[0]);
      if (!Number.isInteger(value) || value < 0) return p.line('plain', 'Use COVARDIA <vida>. Exemplo: COVARDIA 10.');
      p.data.wimpy = Math.min(max, value);
      p.dirty = true;
      if (p.data.wimpy === 0) return p.line('plain', 'Covardia desligada. Agora é até o fim.');
      p.line('plain', `Certo. Abaixo de ${p.data.wimpy} de vida, você foge por conta própria.${value > max ? ` (O limite é metade da sua vida: ${max}.)` : ''}`);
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
      const edge = Math.round((mob.attack - defenseOf(game, p) - (attackOf(game, p) - mob.defense)) / 3);
      p.line('plain', `${mob.Name}: ${measure(mob.level - p.level + Math.max(-1, Math.min(1, edge)))}`);
      p.line('plain', `${mob.Name} está ${conditionText(mob.hp, mob.maxHp)}${mob.asleep ? ', e dorme' : ''}.`);
      const kind = kindOf(mob.def);
      const foe = foeEdge(game, p, mob);
      if (kind) p.line('plain', `É ${KIND_ONE[kind]}.${foe ? ` Você bate mais forte em ${KIND_NAME[kind]}: dano +${foe}%.` : ''}`);
      if (isEvil(game.data.tables, mob)) {
        const zeal = smite(game.data.tables, p, mob);
        p.line('plain', `É criatura má: abatê-la puxa você para o bem.${zeal ? ` Por ser de bem, você tem ataque +${zeal} contra ela.` : ''}`);
      }
      if (p.data.contract?.mob === mob.key && !contractDone(p.data.contract)) p.line('quest', `É o alvo do seu contrato: ${p.data.contract.n} de ${p.data.contract.need}.`);
    },
  },
];
