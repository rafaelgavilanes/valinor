import { normalize } from '../text/pt';
import type { CommandDef } from './registry';

const MAX_ALIASES = 30;

export const systemCommands: CommandDef[] = [
  {
    name: 'alias',
    whileAsleep: true,
    aliases: ['apelido'],
    run({ game, player: p, rest }) {
      const aliases = p.data.aliases;
      if (!rest) {
        const names = Object.keys(aliases).sort();
        if (!names.length) return p.line('plain', 'Você não tem apelidos. Use ALIAS <nome> <comando> para criar um.');
        p.line('title', 'Seus apelidos');
        for (const n of names) p.line('plain', `  ${n} = ${aliases[n]}`);
        return;
      }
      const space = rest.search(/\s/);
      const name = normalize(space < 0 ? rest : rest.slice(0, space));
      const expansion = space < 0 ? '' : rest.slice(space + 1).trim();
      if (!expansion) {
        if (!Object.hasOwn(aliases, name)) return p.line('plain', 'Você não tem esse apelido.');
        delete aliases[name];
        p.dirty = true;
        return p.line('plain', `Apelido "${name}" apagado.`);
      }
      if (!/^[a-z0-9]{1,15}$/.test(name)) return p.line('plain', 'O nome do apelido é uma palavra só, de até 15 letras ou números.');
      if (game.commands.resolve(name, true)?.name === 'alias') return p.line('plain', 'Esse nome não pode virar apelido.');
      if (!Object.hasOwn(aliases, name) && Object.keys(aliases).length >= MAX_ALIASES) return p.line('plain', `Você já tem ${MAX_ALIASES} apelidos. Apague um antes.`);
      aliases[name] = expansion.slice(0, 200);
      p.dirty = true;
      p.line('plain', `Pronto: "${name}" agora executa "${aliases[name]}".`);
    },
  },
  {
    name: 'repetir',
    whileAsleep: true,
    aliases: ['repeat', 'de-novo'],
    run({ game, player: p }) {
      if (!p.lastCommand) return p.line('plain', 'Você ainda não deu nenhum comando para repetir.');
      p.line('system', `> ${p.lastCommand}`);
      game.execute(p, p.lastCommand);
    },
  },
  {
    name: 'salvar',
    whileAsleep: true,
    aliases: ['save'],
    async run({ game, player: p }) {
      await game.save(p);
      p.line('system', 'Personagem salvo. O jogo também salva sozinho a cada minuto.');
    },
  },
  {
    name: 'sair',
    whileAsleep: true,
    aliases: ['quit'],
    async run({ game, player: p }) {
      if (p.fighting) return p.line('plain', 'No meio da luta? Primeiro vença, ou então FUGIR.');
      p.line('system', 'Até a próxima. Seu personagem foi salvo.');
      await game.quit(p, `${p.name} deixa Aurinor.`);
    },
  },
];
