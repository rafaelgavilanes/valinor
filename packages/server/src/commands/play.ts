import { formatName } from '../account/creation';
import { advice, wayTo } from '../engine/advice';
import { homeRoom, refugePrice } from '../engine/death';
import { petBonus, petKind, petOf, type PetDef } from '../engine/pets';
import type { Game } from '../game';
import type { Player } from '../world/player';
import { between } from '../engine/rules';
import { capitalize, inPlace, normalize } from '../text/pt';
import { span } from '../text/rich';
import type { CommandDef } from './registry';

const STYLES = [
  { id: 'defensive', name: 'defensivo' },
  { id: undefined, name: 'padrão' },
  { id: 'aggressive', name: 'agressivo' },
] as const;

const signed = (n: number): string => (n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : '0');

/** How an animal fights, in one line: "morde: acerta 75%, dano 1 a 3 +2". */
function petFacts(def: PetDef, level: number): string {
  const [n, sides] = def.damage;
  const bonus = petBonus(def, level);
  return `${def.verb}: acerta ${def.hit}%, dano ${n} a ${n * sides}${bonus ? ` +${bonus}` : ''}${def.forage ? `; traz moedas do corpo ${def.forage}% das vezes` : ''}`;
}

const PET_PURR: Record<string, string> = {
  hound: 'abana o rabo com o corpo inteiro',
  wildcat: 'fecha os olhos e finge que não gostou',
  ferret: 'se enrola no seu pulso e tenta entrar na manga',
};

function petSeller(game: Game, p: Player) {
  return [...p.room.mobs].find((m) => m.has('pets')) ?? null;
}

function petShop(game: Game, p: Player): void {
  const seller = petSeller(game, p);
  const mine = petOf(game, p);
  if (mine) {
    p.rich('title', [mine.name, span('dim', `, ${mine.def.name}`)]);
    p.rich('plain', [span('dim', `  ${petFacts(mine.def, p.level)}`)]);
    p.rich('plain', [span('cmd', 'MASCOTE NOME <nome>'), ' troca o nome. ', span('cmd', 'MASCOTE SOLTAR'), ' deixa o bicho ir.']);
    return;
  }
  if (!seller) return p.line('plain', 'Você não tem mascote. Tolen, na Estrebaria do Portão, cria bichos: lá, MASCOTE mostra os que ele tem.');
  p.rich('title', [`Os bichos de ${seller.name}`]);
  for (const [id, def] of Object.entries(game.data.tables.pets)) {
    p.rich('item', [span('label', `  ${def.short.padEnd(7)}`), span('value', `${String(def.price).padStart(4)} de ouro`), span('dim', `  ${def.blurb}`)], [{ cmd: `mascote comprar ${normalize(def.short)}`, label: `Levar ${petKind(def)}` }]);
    void id;
  }
  p.rich('plain', [span('cmd', 'MASCOTE COMPRAR CAO'), ' leva um. Ele anda com você, ajuda na luta, não come e não morre.']);
}

export const playCommands: CommandDef[] = [
  {
    name: 'mascote',
    aliases: ['bicho', 'pet'],
    whileAsleep: true,
    run({ game, player: p, args, rest }) {
      const sub = args[0] ? normalize(args[0]) : '';
      const mine = petOf(game, p);
      if (!sub) return petShop(game, p);
      if ('comprar'.startsWith(sub) || sub === 'levar' || sub === 'adotar') {
        const seller = petSeller(game, p);
        if (!seller) return p.line('plain', 'Não há quem venda bicho aqui. Tolen, na Estrebaria do Portão, cria alguns.');
        if (mine) return p.line('npc', `${seller.Name} diz: 'Um bicho só, que dois brigam. Você já anda com ${mine.name}.'`);
        const word = normalize(args[1] ?? '');
        const found = word ? Object.entries(game.data.tables.pets).find(([, def]) => normalize(def.short).startsWith(word) || normalize(def.name).includes(word)) : undefined;
        if (!found) return petShop(game, p);
        const [kind, def] = found;
        if (p.data.gold < def.price) return p.line('npc', `${seller.Name} diz: '${capitalize(petKind(def))} sai por ${def.price} de ouro, e você tem ${p.data.gold}. Bicho meu não vai fiado.'`);
        p.data.gold -= def.price;
        p.data.pet = { kind, name: def.startName };
        p.dirty = true;
        p.vitalsDirty = true;
        p.line('npc', `${seller.Name} conta as ${def.price} moedas, cochicha alguma coisa no ouvido do bicho e o põe no chão, ao seu lado.`);
        p.line('good', `Agora ${def.name} anda com você. Por enquanto atende por ${def.startName}: MASCOTE NOME <nome> dá o nome que você quiser.`);
        game.world.toRoom(p.room, 'plain', `${p.name} sai da conversa com ${def.name} nos calcanhares.`, [p]);
        game.world.refreshRoom(p.room);
        void game.save(p);
        return;
      }
      if (!mine) return p.line('plain', 'Você não tem mascote. Tolen, na Estrebaria do Portão, cria bichos.');
      if (sub === 'nome' || sub === 'chamar' || sub === 'batizar') {
        const raw = rest.split(/\s+/).slice(1).join('');
        if (!/^\p{Script=Latin}{2,12}$/u.test(raw)) return p.line('plain', 'O nome do bicho tem de 2 a 12 letras, sem espaço nem número: MASCOTE NOME FAISCA.');
        const name = formatName(raw);
        const old = mine.name;
        p.data.pet = { kind: p.data.pet!.kind, name };
        p.dirty = true;
        p.line('good', `${capitalize(petKind(mine.def))} levanta a orelha. De ${old} passa a ${name}.`);
        game.world.refreshRoom(p.room);
        return;
      }
      if (sub === 'soltar' || sub === 'dispensar') {
        if (normalize(args[1] ?? '') !== 'sim') return p.line('system', `Soltar ${mine.name} é para sempre, e o ouro não volta. Para confirmar: MASCOTE SOLTAR SIM.`, [{ cmd: 'mascote soltar sim', label: `Soltar ${mine.name}` }]);
        delete p.data.pet;
        p.dirty = true;
        p.line('plain', `${mine.name} olha para trás uma vez, só uma, e some entre as pernas de quem passa.`);
        game.world.toRoom(p.room, 'plain', `${p.name} solta ${petKind(mine.def)} que andava com ${p.gender === 'f' ? 'ela' : 'ele'}.`, [p]);
        game.world.refreshRoom(p.room);
        return;
      }
      if (sub === 'afagar' || sub === 'carinho') {
        p.line('emote', `Você afaga ${mine.name}, que ${PET_PURR[p.data.pet!.kind] ?? 'gosta'}.`);
        game.world.toRoom(p.room, 'emote', `${p.name} afaga ${mine.name}.`, [p]);
        return;
      }
      p.line('plain', 'MASCOTE mostra o seu bicho. MASCOTE NOME <nome>, MASCOTE AFAGAR, MASCOTE SOLTAR.');
    },
  },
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
        // The school, for whoever has left it, and the way of the dead are not places to go to.
        if (area.once && p.room.areaId !== area.id) continue;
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
    name: 'abrigo',
    aliases: ['refugio', 'home'],
    run({ game, player: p, args }) {
      const now = homeRoom(game, p);
      const here = p.room;
      const price = refugePrice(p, here);
      const free = here.def.refuge && here !== now;
      if (args.length) {
        if (!['aqui', 'marcar', 'sim'].includes(normalize(args[0]!))) return p.line('plain', 'ABRIGO mostra onde você acorda se morrer. ABRIGO AQUI troca para a sala onde você está.');
        if (!here.def.refuge) return p.line('plain', 'Aqui ninguém acorda. Serve o templo, na cidade, ou um abrigo no caminho, daqueles onde ninguém luta. ABRIGO mostra os que você conhece.');
        if (!free) return p.line('plain', `Já está marcado: se você morrer, acorda ${inPlace(here.name)}.`);
        if (p.data.gold < price) return p.line('plain', `Marcar o abrigo aqui custa ${price} de ouro, e você tem ${p.data.gold}.`);
        p.data.gold -= price;
        if (here.id === game.data.tables.death.room) delete p.data.home;
        else p.data.home = here.id;
        p.dirty = true;
        p.vitalsDirty = true;
        p.line('good', `Pronto. Se você morrer, acorda ${inPlace(here.name)}${price ? `. Custou ${price} de ouro` : ''}.`);
        game.world.refreshRoomFor(p);
        p.send(game.world.mapView(p));
        return;
      }
      p.rich('plain', ['Se você morrer, acorda ', span('value', inPlace(now.name)), '.']);
      const known = [...game.world.rooms.values()].filter((r) => r.def.refuge && r !== now && p.data.visited.includes(r.id));
      for (const r of known) {
        const cost = refugePrice(p, r);
        const text = [span('label', `  ${r.name}`.padEnd(30)), span('dim', `${cost ? `${cost} de ouro` : 'de graça'}${r === here ? '' : `, ${wayTo(game, p, (x) => x === r) || 'sem caminho daqui'}`}`)];
        p.rich('plain', text, r === here ? [{ cmd: 'abrigo aqui', label: 'Acordar aqui' }] : []);
      }
      p.rich('plain', [span('dim', free ? 'ABRIGO AQUI marca esta sala.' : 'Para trocar, vá até um abrigo e use ABRIGO AQUI.')]);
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
