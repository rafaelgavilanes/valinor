import { advice, wayTo } from '../engine/advice';
import { between } from '../engine/rules';
import { normalize } from '../text/pt';
import { span } from '../text/rich';
import type { CommandDef } from './registry';

const STYLES = [
  { id: 'defensive', name: 'defensivo' },
  { id: undefined, name: 'padrão' },
  { id: 'aggressive', name: 'agressivo' },
] as const;

const signed = (n: number): string => (n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : '0');

export const playCommands: CommandDef[] = [
  {
    name: 'estilo',
    aliases: ['style', 'postura'],
    whileAsleep: true,
    run({ game, player: p, args }) {
      const { styles } = game.data.tables;
      const effect = (id: 'defensive' | 'aggressive' | undefined): string => {
        if (!id) return 'sem vantagem para nenhum lado';
        const s = styles[id];
        return `defesa ${signed(s.armor)}, dano ${signed(Math.round((s.dealt - 1) * 100))}%`;
      };
      if (!args.length) {
        p.rich('title', ['Estilo de luta']);
        for (const s of STYLES) {
          const mine = p.data.style === s.id;
          p.rich('item', [span(mine ? 'good' : 'label', `${mine ? '▸ ' : '  '}${s.name.padEnd(10)}`), span('dim', ` ${effect(s.id)}`)], mine ? [] : [{ cmd: `estilo ${normalize(s.name)}`, label: `Lutar no ${s.name}` }]);
        }
        p.rich('plain', [span('cmd', 'ESTILO AGRESSIVO'), ' troca, e vale no meio da luta.']);
        return;
      }
      const word = normalize(args[0]!);
      const pick = STYLES.find((s) => normalize(s.name).startsWith(word));
      if (!pick) return p.line('plain', 'Que estilo? DEFENSIVO, PADRÃO ou AGRESSIVO.');
      if (p.data.style === pick.id) return p.line('plain', `Você já luta no estilo ${pick.name}.`);
      if (pick.id) p.data.style = pick.id;
      else delete p.data.style;
      p.dirty = true;
      p.line('good', `Você passa a lutar no estilo ${pick.name}: ${effect(pick.id)}.`);
      if (p.fighting) game.world.toRoom(p.room, 'plain', pick.id === 'aggressive' ? `${p.name} parte para cima.` : pick.id === 'defensive' ? `${p.name} recua um passo e fecha a guarda.` : `${p.name} muda a postura.`, [p]);
    },
  },
  {
    name: 'areas',
    aliases: ['regioes', 'area'],
    whileAsleep: true,
    run({ game, player: p }) {
      const cap = game.data.tables.levelCap;
      p.rich('title', ['Regiões de Aurinor']);
      for (const area of [...game.data.areas].sort((a, b) => a.levels[0] - b.levels[0] || a.levels[1] - b.levels[1])) {
        const [low, high] = area.levels;
        const open = high >= cap + 10;
        const mine = !open && p.level >= low && p.level <= high;
        const here = p.room.areaId === area.id;
        const way = here ? 'você está aqui' : wayTo(game, p, (r) => r.areaId === area.id) || 'sem caminho conhecido';
        p.rich('plain', [span(mine ? 'good' : 'label', `  ${area.name.padEnd(22)}`), span('value', open ? 'todos os níveis' : `níveis ${low} a ${high}`)]);
        p.rich('plain', [span('dim', `      ${way}`)]);
      }
      p.rich('plain', [span('dim', 'Em verde, as do seu nível. O caminho é contado de onde você está.')]);
    },
  },
  {
    name: 'rolar',
    aliases: ['dado', 'dados', 'roll'],
    run({ game, player: p, args }) {
      const sides = args.length ? Number(args[0]) : 6;
      if (!Number.isInteger(sides) || sides < 2 || sides > 100) return p.line('plain', 'Rolar um dado de quantos lados? De 2 a 100: ROLAR 20. Sem número, são 6.');
      const got = between(game.rng, 1, sides);
      p.line('emote', `Você rola um dado de ${sides} lados: ${got}.`);
      game.world.toRoom(p.room, 'emote', `${p.name} rola um dado de ${sides} lados: ${got}.`, [p]);
    },
  },
  {
    name: 'dica',
    aliases: ['dicas', 'eagora', 'hint'],
    whileAsleep: true,
    run({ game, player: p }) {
      const tip = advice(game, p);
      p.lastTip = tip.text;
      p.line('system', `Dica: ${tip.text}`, tip.actions ?? []);
    },
  },
];
