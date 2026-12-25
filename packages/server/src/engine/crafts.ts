import type { Craft, SkillDef, Tool } from '../data/schema';
import type { Game } from '../game';
import { capitalize, normalize } from '../text/pt';
import { EQUIP_POSITIONS, type Item } from '../world/item';
import type { Player } from '../world/player';
import type { Room } from '../world/world';
import { reveal } from './affects';
import { PULSES } from './loop';
import { chance, refKey } from './rules';
import { hasFound, markFound } from './once';
import { onDig } from './quests';
import { improve } from './skills';

/** How each trade is typed, for the examples the game gives. */
export const CRAFT_USAGE: Record<Craft, string> = {
  carve: 'FATIAR <corpo>',
  kindle: 'ACENDER FOGUEIRA',
  cook: 'COZINHAR <comida>',
  fish: 'PESCAR',
  mine: 'MINERAR',
  dig: 'CAVAR',
};

/** A fire to cook at: the hearth of the room, or a campfire somebody lit. */
export function hasFire(room: Room): boolean {
  return room.def.fire || room.fire > 0;
}

/** The tool of a trade, when the character has it in a hand. */
export function toolInHand(p: Player, tool: Tool): Item | undefined {
  return EQUIP_POSITIONS.map((pos) => p.equipment[pos]).find((i) => i?.def.tool === tool);
}

/** The first of `items` that answers to the word typed. */
function byWord(items: Item[], word: string): Item | undefined {
  const w = normalize(word);
  return items.find((i) => i.def.keywords.some((k) => normalize(k).startsWith(w)));
}

/** One of the keys, by the dice, made into an object. */
function oneOf(game: Game, areaId: string, refs: string[]): Item | null {
  const ref = refs[Math.min(refs.length - 1, Math.floor(game.rng() * refs.length))]!;
  return game.world.makeItem(refKey(areaId, ref));
}

/** What an attempt is: either the reason it cannot even begin, or what happens when it works and when it does not. */
type Job = string | { done: () => void; fail: () => void; odds?: number };

function give(game: Game, p: Player, item: Item | null, you: (name: string) => string, room: string): void {
  if (!item) return;
  p.inventory.push(item);
  p.line('item', you(item.name));
  game.world.toRoom(p.room, 'plain', `${p.name} ${room}`, [p]);
}

const JOBS: Record<Craft, (game: Game, p: Player, args: string[]) => Job> = {
  carve(game, p, args) {
    const blade = p.equipment.wield?.def.weapon;
    if (!blade || blade.kind === 'blunt') return 'Para fatiar você precisa de uma lâmina na mão: espada, adaga, faca.';
    const bodies = p.room.items.filter((i) => i.corpse && !i.corpse.ownerId);
    const word = args.find((a) => !['corpo', 'carne', 'de', 'do', 'da'].includes(a));
    const body = word ? byWord(bodies, word) : (bodies.find((b) => b.corpse!.meat) ?? bodies[0]);
    if (!body) return bodies.length ? 'Não há corpo assim aqui.' : 'Não há corpo de caça aqui para fatiar.';
    const meat = body.corpse!.meat;
    if (!meat) return `Não há carne que se aproveite n${body.name}.`;
    return {
      done() {
        delete body.corpse!.meat;
        give(game, p, game.world.makeItem(meat), (name) => `Você abre ${body.name} e tira ${name}.`, `tira um naco de carne de ${body.name}.`);
      },
      fail() {
        p.line('miss', 'A lâmina escorrega, e o corte sai torto. Nada que preste, por enquanto: dá para tentar de novo.');
      },
    };
  },
  kindle(game, p) {
    if (hasFire(p.room)) return 'Já há fogo aceso aqui.';
    if (p.room.def.water) return 'Molhado deste jeito, nada pega fogo aqui.';
    const fuel = p.inventory.find((i) => i.def.fuel);
    if (!fuel) return 'Você precisa de lenha para acender uma fogueira.';
    return {
      done() {
        p.inventory.splice(p.inventory.indexOf(fuel), 1);
        p.room.fire = game.data.tables.crafts.fireTicks;
        p.line('good', `Você arma ${fuel.name}, sopra a brasa, e a fogueira pega. Dá para COZINHAR nela.`);
        game.world.toRoom(p.room, 'plain', `${p.name} acende uma fogueira.`, [p]);
        game.world.refreshRoom(p.room);
      },
      fail() {
        p.line('miss', 'A lenha fumega, estala e não pega. Tente de novo.');
      },
    };
  },
  cook(game, p, args) {
    if (!hasFire(p.room)) return 'Para cozinhar é preciso fogo: uma lareira, um braseiro, ou uma fogueira que você mesmo acende com ACENDER FOGUEIRA.';
    const item = args.length ? byWord(p.inventory.filter((i) => i.def.raw), args[0]!) ?? byWord(p.inventory, args[0]!) : p.inventory.find((i) => i.def.raw);
    if (!item) return args.length ? 'Você não carrega isso.' : 'Você não tem nada cru para cozinhar.';
    const raw = item.def.raw;
    if (!raw) return `${item.Name} não precisa de fogo.`;
    return {
      done() {
        p.inventory.splice(p.inventory.indexOf(item), 1);
        give(game, p, game.world.makeItem(refKey(item.key.split(':')[0]!, raw)), (name) => `Você vira ${item.name} no fogo até dourar. Agora é ${name}.`, `assa ${item.name} no fogo.`);
      },
      fail() {
        p.inventory.splice(p.inventory.indexOf(item), 1);
        p.line('miss', `Você se distrai um instante, e ${item.name} vira carvão.`);
        game.world.toRoom(p.room, 'plain', `${p.name} queima ${item.name}. O cheiro não é bom.`, [p]);
      },
    };
  },
  fish(game, p) {
    const fish = p.room.def.fish;
    if (!fish) return 'Aqui não há onde pescar.';
    if (!toolInHand(p, 'rod')) return 'Para pescar você precisa de uma vara de pescar na mão: SEGURAR VARA.';
    return {
      done() {
        give(game, p, oneOf(game, p.room.areaId, fish), (name) => `Um puxão na linha! Você tira ${name} da água.`, 'tira um peixe da água.');
      },
      fail() {
        p.line('miss', 'Você espera, espera, e nada morde a isca.');
      },
    };
  },
  mine(game, p) {
    const ore = p.room.def.ore;
    if (!ore) return 'Aqui não há o que minerar.';
    if (!toolInHand(p, 'pick')) return 'Para minerar você precisa de uma picareta na mão: SEGURAR PICARETA.';
    return {
      done() {
        give(game, p, oneOf(game, p.room.areaId, ore), (name) => `A rocha cede, e você solta ${name}.`, 'solta alguma coisa da rocha.');
      },
      fail() {
        p.line('miss', 'A picareta tira faísca e lasca sem valor.');
      },
    };
  },
  dig(game, p) {
    if (p.room.def.safe) return 'Aqui não é lugar de abrir buraco.';
    const shovel = toolInHand(p, 'shovel');
    return {
      odds: shovel ? 1 : game.data.tables.crafts.noShovel,
      done() {
        // What a quest hid here comes out for whoever is on that quest, and for nobody else.
        const quest = onDig(game, p);
        if (quest) {
          give(game, p, quest.item, (name) => `${shovel ? 'A pá bate' : 'Suas mãos batem'} em alguma coisa. Você desenterra ${name}!`, 'desenterra alguma coisa.');
          return quest.done();
        }
        // What this character already dug out once stays in the ground, for the next one to come.
        const found = p.room.buried.find((i) => !hasFound(game, p, i));
        if (!found) return p.line('plain', 'Você abre um bom buraco e não acha nada. Não há nada enterrado aqui.');
        p.room.buried.splice(p.room.buried.indexOf(found), 1);
        markFound(p, found);
        give(game, p, found, (name) => `${shovel ? 'A pá bate' : 'Suas mãos batem'} em alguma coisa. Você desenterra ${name}!`, 'desenterra alguma coisa.');
      },
      fail() {
        p.line('miss', shovel ? 'Você cava, a terra desaba de volta, e o buraco não sai do lugar.' : 'Você cava com as mãos e não chega a lugar nenhum. Com uma pá na mão é bem mais fácil.');
      },
    };
  },
};

/** The use of a trade: what it needs, the breath it costs, the roll, and what comes of it. */
export function useCraft(game: Game, p: Player, id: string, def: SkillDef, args: string[], known: number): void {
  if (p.fighting) return p.line('plain', `No meio da luta não dá para ${def.name}.`);
  if (!game.world.canSee(p)) return p.line('plain', 'Está escuro demais para isso.');
  const job = JOBS[def.craft!](game, p, args);
  if (typeof job === 'string') return p.line('plain', job);
  const move = def.cost.move ?? 0;
  if (p.data.move < move) return p.line('plain', `Você está sem fôlego para ${def.name}. DESCANSAR devolve o movimento.`);
  p.wait = PULSES.round;
  if (def.cooldown > 0) p.cooldowns.set(id, def.cooldown);
  p.data.move -= move;
  p.skillsDirty = true;
  p.vitalsDirty = true;
  p.dirty = true;
  reveal(game, p, false);
  const odds = Math.round(known * (job.odds ?? 1));
  const worked = chance(game.rng, Math.max(5, Math.min(known >= 100 ? 100 : 97, odds)));
  if (worked) job.done();
  else {
    job.fail();
    game.world.toRoom(p.room, 'plain', `${capitalize(p.name)} tenta ${def.name} e não consegue.`, [p]);
  }
  improve(game, p, id, def, worked);
}

/** Puts an object under the ground of the room, out of sight. */
export function bury(game: Game, p: Player, item: Item): void {
  p.inventory.splice(p.inventory.indexOf(item), 1);
  delete item.litter;
  p.room.buried.push(item);
  p.dirty = true;
  p.line('good', `Você abre um buraco, põe ${item.name} dentro e alisa a terra por cima. Só CAVAR traz de volta.`);
  game.world.toRoom(p.room, 'plain', `${p.name} enterra alguma coisa.`, [p]);
}

/** A campfire burns down, a tick at a time. */
export function burnFires(game: Game): void {
  for (const room of game.world.rooms.values()) {
    if (room.fire <= 0 || --room.fire > 0) continue;
    game.world.toRoom(room, 'plain', 'A fogueira dá o último estalo e se apaga. Sobra a cinza.');
    game.world.refreshRoom(room);
  }
}
