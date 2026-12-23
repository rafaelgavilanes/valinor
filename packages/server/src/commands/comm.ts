import { reveal } from '../engine/affects';
import type { Game } from '../game';
import { g } from '../text/pt';
import type { Player } from '../world/player';
import type { CommandDef } from './registry';

function tell(game: Game, p: Player, target: Player, text: string): void {
  p.line('tell', `Você sussurra para ${target.name}: '${text}'`);
  target.line('tell', `${p.name} sussurra para você: '${text}'`);
  target.lastTell = p.name;
  if (target.linkDeadAt) p.line('system', `${target.name} está sem conexão e pode não ver agora.`);
}

export const commCommands: CommandDef[] = [
  {
    name: 'dizer',
    aliases: ['d', 'diz', 'say'],
    run({ game, player: p, rest }) {
      if (!rest) return p.line('plain', 'Dizer o quê?');
      reveal(game, p);
      // The way of saying follows the end of the sentence.
      const [me, other] = rest.endsWith('?') ? ['pergunta', 'pergunta'] : rest.endsWith('!') ? ['exclama', 'exclama'] : ['diz', 'diz'];
      p.line('say', `Você ${me}: '${rest}'`);
      game.world.toRoom(p.room, 'say', `${p.name} ${other}: '${rest}'`, [p]);
    },
  },
  {
    name: 'gritar',
    aliases: ['grita', 'shout', 'yell'],
    run({ game, player: p, rest }) {
      if (!rest) return p.line('plain', 'Gritar o quê?');
      reveal(game, p);
      p.line('shout', `Você grita: '${rest}'`);
      game.world.toArea(p.room.areaId, 'shout', `${p.name} grita: '${rest}'`, [p]);
    },
  },
  {
    name: 'conversa',
    aliases: ['chat', 'ooc'],
    run({ game, player: p, rest }) {
      if (!rest) return p.line('plain', 'Use CONVERSA <texto> (ou um ponto antes do texto) para falar com todos os jogadores.');
      game.world.toAll('chat', `[Conversa] ${p.name}: ${rest}`);
    },
  },
  {
    name: 'sussurrar',
    aliases: ['contar', 'tell'],
    run({ game, player: p, rest }) {
      const space = rest.search(/\s/);
      if (space < 0) return p.line('plain', 'Use SUSSURRAR <jogador> <texto>.');
      const target = game.world.findPlayer(rest.slice(0, space));
      const text = rest.slice(space + 1).trim();
      if (!target) return p.line('plain', 'Não há ninguém on-line com esse nome.');
      if (target === p) return p.line('plain', `Você resmunga ${g(p.gender, 'sozinho', 'sozinha')}.`);
      tell(game, p, target, text);
    },
  },
  {
    name: 'responder',
    aliases: ['reply'],
    run({ game, player: p, rest }) {
      if (!p.lastTell) return p.line('plain', 'Ninguém sussurrou para você ainda.');
      if (!rest) return p.line('plain', 'Responder o quê?');
      const target = game.world.findPlayer(p.lastTell);
      if (!target) return p.line('plain', `${p.lastTell} não está mais on-line.`);
      tell(game, p, target, rest);
    },
  },
  {
    name: 'emote',
    aliases: ['eu', 'me'],
    run({ game, player: p, rest }) {
      if (!rest) return p.line('plain', 'Fazer o quê? Exemplo: EMOTE coça a cabeça.');
      reveal(game, p);
      game.world.toRoom(p.room, 'emote', `${p.name} ${rest}`);
    },
  },
];
