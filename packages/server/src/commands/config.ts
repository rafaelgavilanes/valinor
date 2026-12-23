import { DIRECTIONS } from '@aurinor/shared';
import { span } from '../text/rich';
import { hasFlag } from '../world/affects';
import { DIR_TEXT } from '../text/pt';
import type { Player } from '../world/player';
import type { CommandDef } from './registry';

/** What CONFIG turns on and off, in the order it is listed. */
export const SETTINGS = {
  ouro: { key: 'gold', label: 'Ouro automático', on: 'Você recolhe sozinho o ouro do que matar.', off: 'O ouro fica no corpo até você pegar: PEGAR OURO CORPO.', standard: true },
  saque: { key: 'loot', label: 'Saque automático', on: 'Você recolhe sozinho o que a criatura morta carregava.', off: 'O que a criatura carregava fica no corpo: PEGAR TUDO CORPO.', standard: true },
  breve: { key: 'brief', label: 'Descrição breve', on: 'Ao andar, você vê só o nome da sala, as saídas e quem está nela. OLHAR mostra o texto inteiro.', off: 'Ao andar, você lê a descrição inteira de cada sala.', standard: false },
  dano: { key: 'damage', label: 'Dano em números', on: 'Cada golpe mostra entre colchetes quanto tirou.', off: 'Os golpes voltam a ser só palavras: arranha, acerta, golpeia, DILACERA.', standard: false },
  dicas: { key: 'tips', label: 'Dicas', on: 'Quando você ficar um tempo parado, o jogo sugere o próximo passo. DICA pede uma na hora.', off: 'O jogo não sugere mais nada sozinho. DICA continua valendo.', standard: true },
} as const;
export type SettingKey = (typeof SETTINGS)[keyof typeof SETTINGS]['key'];

/** Whether a setting is on for this character. What was never touched reads as the standard. */
export function setting(p: Player, key: SettingKey): boolean {
  const standard = Object.values(SETTINGS).find((s) => s.key === key)!.standard;
  return p.data.config?.[key] ?? standard;
}

const MAX_TITLE = 40;
const MAX_DESC = 240;
const tidy = (s: string): string => s.replace(/\s+/g, ' ').trim();
const minutes = (seconds: number): string => {
  const m = Math.floor(seconds / 60);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}`;
};

export const configCommands: CommandDef[] = [
  {
    name: 'config',
    aliases: ['configurar', 'opcoes', 'ajustes'],
    whileAsleep: true,
    run({ player: p, args }) {
      const names = Object.keys(SETTINGS) as Array<keyof typeof SETTINGS>;
      if (!args.length) {
        p.line('title', 'Seus ajustes');
        for (const name of names) {
          const s = SETTINGS[name];
          const on = setting(p, s.key);
          p.rich('plain', [span('label', `  ${s.label.padEnd(18)}`), span(on ? 'good' : 'dim', on ? 'ligado   ' : 'desligado'), span('dim', `  CONFIG ${name.toUpperCase()}`)], [
            { cmd: `config ${name}`, label: on ? 'Desligar' : 'Ligar' },
          ]);
        }
        p.rich('plain', [span('dim', 'CONFIG <nome> liga e desliga. Toque numa linha para trocar.')]);
        return;
      }
      const name = names.find((n) => n.startsWith(args[0]!));
      if (!name) return p.line('plain', `Não conheço esse ajuste. São estes: ${names.map((n) => n.toUpperCase()).join(', ')}.`);
      const s = SETTINGS[name];
      const on = args[1] === 'ligar' || args[1] === 'on' ? true : args[1] === 'desligar' || args[1] === 'off' ? false : !setting(p, s.key);
      p.data.config = { ...p.data.config, [s.key]: on };
      p.dirty = true;
      p.line('system', `${s.label}: ${on ? 'ligado' : 'desligado'}. ${on ? s.on : s.off}`);
    },
  },
  {
    name: 'onde',
    aliases: ['where'],
    run({ game, player: p }) {
      const area = game.data.areas.find((a) => a.id === p.room.areaId);
      const [low, high] = area?.levels ?? [1, 1];
      const forWhom = !area || high >= game.data.tables.levelCap + 10 ? 'para todos os níveis' : `para os níveis ${low} a ${high}`;
      p.rich('title', [`${p.room.areaName}`, span('dim', ` · ${forWhom}`)]);
      p.rich('plain', [span('label', '  Você'.padEnd(18)), p.room.name]);
      const others = [...game.world.players.values()].filter((o) => o !== p && o.room.areaId === p.room.areaId && !hasFlag(o, 'hidden'));
      for (const o of others.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))) p.rich('player', [span('label', `  ${o.name}`.padEnd(18)), o.room.name]);
      if (!others.length) p.rich('plain', [span('dim', 'Nenhum outro aventureiro por aqui. QUEM mostra quem está no jogo.')]);
    },
  },
  {
    name: 'espiar',
    aliases: ['espreitar', 'scan'],
    run({ game, player: p }) {
      if (!game.world.canSee(p)) return p.line('plain', 'Está escuro demais para espiar o que quer que seja.');
      p.line('title', 'Você espia em volta');
      for (const dir of DIRECTIONS) {
        const exit = p.room.exits[dir];
        if (!exit || !p.room.sees(dir, p)) continue;
        const name = `  ${DIR_TEXT[dir].name.padEnd(8)}`;
        const dest = game.world.rooms.get(exit.to);
        if (exit.closed) {
          p.rich('plain', [span('label', name), span('dim', `uma porta ${exit.locked ? 'trancada' : 'fechada'}`)]);
          continue;
        }
        if (exit.home) p.rich('plain', [span('label', name), span('dim', 'uma claridade forte demais para ver através dela')]);
        if (!dest || exit.home) continue;
        if (dest.def.dark && ![...dest.players].some((o) => o.hasLight)) {
          p.rich('plain', [span('label', name), dest.name, span('dim', ': escuro demais para ver')]);
          continue;
        }
        const seen = [...[...dest.mobs].map((m) => m.name), ...[...dest.players].filter((o) => !hasFlag(o, 'hidden')).map((o) => o.name)];
        p.rich(seen.length ? 'mob' : 'plain', [span('label', name), span('value', dest.name), span('dim', seen.length ? ': ' : ': ninguém'), seen.join(', ')], [{ cmd: DIR_TEXT[dir].name, label: 'Ir' }]);
      }
    },
  },
  {
    name: 'hora',
    aliases: ['tempo', 'time'],
    whileAsleep: true,
    run({ game, player: p }) {
      const now = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' }).format(new Date());
      p.line('plain', `São ${now}, hora de Brasília.`);
      p.line('plain', `${p.name} já jogou ${minutes(p.data.playedSeconds)} ao todo.`);
      const every = game.data.areas.find((a) => a.id === p.room.areaId)?.reset?.everyTicks;
      const left = every ? every - (game.ticks % every) : null;
      if (left !== null) p.line('plain', left <= 1 ? `${p.room.areaName} se refaz a qualquer momento: as criaturas voltam.` : `${p.room.areaName} se refaz em uns ${left} minutos: as criaturas voltam.`);
    },
  },
  {
    name: 'titulo',
    aliases: ['title'],
    whileAsleep: true,
    run({ player: p, rest }) {
      const text = tidy(rest);
      if (!text) {
        return p.line('plain', p.data.title ? `Seu título em QUEM: ${p.name} ${p.data.title}. TITULO NENHUM apaga.` : 'Você não tem título. TITULO <texto> põe um ao lado do seu nome em QUEM. Exemplo: TITULO o Caça-Ratos.');
      }
      if (/^(nenhum|apagar|limpar)$/i.test(text)) {
        delete p.data.title;
        p.dirty = true;
        return p.line('system', 'Título apagado.');
      }
      if (text.length > MAX_TITLE) return p.line('plain', `O título cabe em ${MAX_TITLE} letras. Esse tem ${text.length}.`);
      p.data.title = text;
      p.dirty = true;
      p.line('system', `Pronto. Em QUEM você aparece como: ${p.name}${/^[,.]/.test(text) ? '' : ' '}${text}`);
    },
  },
  {
    name: 'descricao',
    aliases: ['descrever', 'description'],
    whileAsleep: true,
    run({ player: p, rest }) {
      const text = tidy(rest);
      if (!text) {
        return p.line('plain', p.data.desc ? `Quem olha para você lê: ${p.data.desc} DESCRICAO NENHUMA apaga.` : 'Você não tem descrição. DESCRICAO <texto> diz o que os outros veem ao OLHAR para você.');
      }
      if (/^(nenhuma?|apagar|limpar)$/i.test(text)) {
        delete p.data.desc;
        p.dirty = true;
        return p.line('system', 'Descrição apagada.');
      }
      if (text.length > MAX_DESC) return p.line('plain', `A descrição cabe em ${MAX_DESC} letras. Essa tem ${text.length}.`);
      p.data.desc = text;
      p.dirty = true;
      p.line('system', 'Pronto. É isso que os outros leem ao OLHAR para você.');
    },
  },
];
