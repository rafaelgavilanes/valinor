import { hurt } from '../engine/combat';
import { isFainted, mayWake } from '../engine/faint';
import type { Game } from '../game';
import type { Position } from '../store/types';
import { g } from '../text/pt';
import type { Player } from '../world/player';
import type { CommandDef } from './registry';

function change(game: Game, p: Player, to: Position, you: string, others: string): void {
  p.data.position = to;
  p.dirty = true;
  p.line('plain', you);
  game.world.toRoom(p.room, 'player', `${p.name} ${others}`, [p]);
  game.world.refreshEntity(p);
  p.send(game.world.vitalsView(p));
}

export const positionCommands: CommandDef[] = [
  {
    name: 'desistir',
    aliases: ['morrer'],
    whileAsleep: true,
    whileFainted: true,
    run({ game, player: p }) {
      if (!isFainted(p)) return p.line('plain', `Você está ${g(p.gender, 'vivo e inteiro', 'viva e inteira')}. DESISTIR é para quem caiu sem sentidos e não quer esperar. Para largar uma missão: ABANDONAR <nome>.`);
      if (mayWake(game, p)) return p.line('plain', 'Ainda não é o fim: com sorte, você volta a si.');
      p.line('bad', 'Você solta o que ainda segurava.');
      hurt(game, p, p.maxHp * 10, null, true);
    },
  },
  {
    name: 'levantar',
    aliases: ['stand'],
    whileAsleep: true,
    run({ game, player: p }) {
      switch (p.data.position) {
        case 'standing':
          return p.line('plain', 'Você já está em pé.');
        case 'fighting':
          return p.line('plain', 'Você já está em pé, e lutando!');
        case 'sleeping':
          return change(game, p, 'standing', 'Você acorda e se levanta.', 'acorda e se levanta.');
        default:
          return change(game, p, 'standing', 'Você se levanta.', 'se levanta.');
      }
    },
  },
  {
    name: 'sentar',
    aliases: ['sit'],
    run({ game, player: p }) {
      switch (p.data.position) {
        case 'sitting':
          return p.line('plain', `Você já está ${g(p.gender, 'sentado', 'sentada')}.`);
        case 'fighting':
          return p.line('plain', 'Sentar no meio da luta? Melhor não.');
        case 'resting':
          return change(game, p, 'sitting', 'Você para de descansar e se senta direito.', 'se senta direito.');
        default:
          return change(game, p, 'sitting', 'Você se senta.', 'se senta.');
      }
    },
  },
  {
    name: 'descansar',
    aliases: ['rest'],
    run({ game, player: p }) {
      switch (p.data.position) {
        case 'resting':
          return p.line('plain', 'Você já está descansando.');
        case 'fighting':
          return p.line('plain', 'Descansar no meio da luta? Melhor não.');
        default:
          return change(game, p, 'resting', 'Você se acomoda para descansar.', 'se acomoda para descansar.');
      }
    },
  },
  {
    name: 'dormir',
    aliases: ['sleep'],
    whileAsleep: true,
    run({ game, player: p }) {
      switch (p.data.position) {
        case 'sleeping':
          return p.line('plain', 'Você já está dormindo.');
        case 'fighting':
          return p.line('plain', 'Dormir no meio da luta? Melhor não.');
        default:
          return change(game, p, 'sleeping', 'Você se deita e adormece. Digite ACORDAR para despertar.', 'se deita e adormece.');
      }
    },
  },
  {
    name: 'acordar',
    aliases: ['wake'],
    whileAsleep: true,
    run({ game, player: p }) {
      if (p.data.position !== 'sleeping') return p.line('plain', `Você já está ${g(p.gender, 'acordado', 'acordada')}.`);
      change(game, p, 'standing', 'Você acorda e se levanta.', 'acorda e se levanta.');
    },
  },
];
