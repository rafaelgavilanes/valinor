import { de, em } from '../text/pt';
import { look } from './look';
import { dropAffects } from '../engine/affects';
import { corpseChanged } from '../engine/corpses';
import { feed } from '../engine/needs';
import { floorFor, markFound } from '../engine/once';
import { changeSpans, numbersOf, oddsLines, whyNotWear, type Numbers } from '../engine/numbers';
import { carryLimit } from '../engine/rules';
import { normalize } from '../text/pt';
import { showVault, storeInVault } from './trade';
import { handling, learned, recall } from '../engine/skills';
import type { Game } from '../game';
import { EQUIP_POSITIONS, positionsFor, type EquipPos, type Item } from '../world/item';
import type { Player } from '../world/player';
import { pickItems, type Room } from '../world/world';
import { carriedActions, gearTag, handlingLine, pickOne, pileText, piles, showEquipment, wornTotal } from './describe';
import { span } from '../text/rich';
import { shareGold } from '../engine/group';
import type { CommandDef } from './registry';

const GOLD_WORDS = new Set(['ouro', 'moedas', 'moeda', 'dinheiro', 'gold', 'coins']);
const WATER_WORDS = new Set(['fonte', 'chafariz', 'agua', 'poco', 'bica']);

function limit(game: Game, p: Player): number {
  return carryLimit(game.data.tables, p.attr('str'));
}

function fits(game: Game, p: Player, item: Item): boolean {
  return p.load + item.weight <= limit(game, p);
}

function remove<T>(list: T[], value: T): void {
  const i = list.indexOf(value);
  if (i >= 0) list.splice(i, 1);
}

/**
 * Something about the character's look or numbers changed with what it wears. `before` is how the numbers read
 * until then: the character is told what the change was worth, in numbers and in blows.
 */
function equipmentChanged(game: Game, p: Player, lightChanged: boolean, before: Numbers, wielded?: Item): void {
  const d = p.data;
  const after = numbersOf(game, p);
  const changed = changeSpans(before, after);
  if (changed.length) {
    p.rich('plain', changed);
    for (const line of oddsLines(game, p.level, before, after)) p.line('plain', line);
  }
  // A weapon the hand does not know, or knows well: say where the attack went.
  const skill = wielded && handling(game, p, wielded.def)?.bonus ? handlingLine(game, p, wielded) : null;
  if (skill) p.rich('plain', skill);
  d.hp = Math.min(d.hp, p.maxHp);
  d.mana = Math.min(d.mana, p.maxMana);
  d.move = Math.min(d.move, p.maxMove);
  p.dirty = true;
  p.vitalsDirty = true;
  if (lightChanged && p.room.def.dark) {
    game.world.relight(p.room);
    if (game.world.canSee(p)) look(game, p);
  } else game.world.refreshEntity(p);
}

// ------------------------------------------------------------ taking

function mayOpen(p: Player, container: Item): string | null {
  const owner = container.corpse?.ownerId;
  // The body of a fallen character opens for its owner and for the owner's group.
  if (!owner || owner === p.id || p.group?.members.some((m) => m.id === owner)) return null;
  return 'Esse corpo não é seu. Só quem o deixou, ou alguém do grupo dele, pode mexer nele.';
}

export function takeFromContainer(game: Game, p: Player, room: Room, container: Item, word: string, onFloor: boolean): void {
  if (container.def.type !== 'container') return p.line('plain', `${container.Name} não é um recipiente.`);
  const denied = mayOpen(p, container);
  if (denied) return p.line('plain', denied);
  const wantsGold = GOLD_WORDS.has(word);
  const everything = word === 'tudo' || word === 'todos';
  let took = false;
  if ((wantsGold || everything) && container.gold > 0) {
    p.line('item', `Você pega ${container.gold} de ouro ${de(container.name)}.`);
    // What a creature carried is the group's; what a companion dropped by dying is the companion's, and goes into one hand.
    if (container.corpse && !container.corpse.ownerId) shareGold(game, p, container.gold);
    else p.data.gold += container.gold;
    container.gold = 0;
    took = true;
  } else if (wantsGold) return p.line('plain', 'Não há ouro ali.');
  if (!wantsGold) {
    const wanted = pickItems(container.contents, word);
    if (!wanted.length && !took) return p.line('plain', container.contents.length ? 'Não há isso ali dentro.' : `${container.Name} não tem nada dentro.`);
    for (const item of wanted) {
      // What comes out of a bag already on the back weighs the same in the hand.
      if (onFloor && !fits(game, p, item)) {
        p.line('plain', `${item.Name} é peso demais para você agora.`);
        continue;
      }
      remove(container.contents, item);
      p.inventory.push(item);
      p.line('item', `Você pega ${item.name} ${de(container.name)}.`);
      took = true;
    }
  }
  if (!took) return;
  p.dirty = true;
  p.vitalsDirty = true;
  game.world.toRoom(room, 'plain', `${p.name} mexe ${em(container.name)}.`, [p]);
  if (container.corpse?.ownerId) {
    corpseChanged(game, room, container);
    game.world.refreshRoom(room);
  }
}

function takeFromFloor(game: Game, p: Player, word: string): void {
  const room = p.room;
  const wanted = pickItems(floorFor(game, p, room), word);
  const all = word.startsWith('tudo') || word.startsWith('todos');
  if (!wanted.length) return p.line('plain', all ? 'Não há nada para pegar aqui.' : 'Você não vê isso aqui.');
  let took = 0;
  for (const item of wanted) {
    if (item.def.flags.includes('notake')) {
      if (!all) p.line('plain', item.corpse ? 'Um corpo não se leva embora. Para pegar o que está nele: PEGAR TUDO CORPO.' : `${item.Name} não sai daqui.`);
      continue;
    }
    if (!fits(game, p, item)) {
      p.line('plain', `${item.Name} é peso demais para você agora.`);
      continue;
    }
    remove(room.items, item);
    delete item.litter;
    markFound(p, item);
    p.inventory.push(item);
    p.line('item', `Você pega ${item.name}.`);
    game.world.toRoom(room, 'plain', `${p.name} pega ${item.name}.`, [p]);
    took++;
  }
  if (!took) return;
  p.dirty = true;
  game.world.refreshRoom(room);
}

// ------------------------------------------------------------ wearing

const WEAR_TEXT: Partial<Record<EquipPos, [string, string]>> = {
  wield: ['Você empunha', 'empunha'],
  hold: ['Você segura', 'segura'],
  light: ['Você acende e ergue', 'acende'],
  shield: ['Você prende ao braço', 'prende ao braço'],
  dual: ['Você empunha na outra mão', 'empunha na outra mão'],
};

function unwear(game: Game, p: Player, pos: EquipPos, quiet = false): Item | null {
  const item = p.equipment[pos];
  if (!item) return null;
  delete p.equipment[pos];
  p.inventory.push(item);
  p.line('item', `Você ${item.def.type === 'light' ? 'apaga e guarda' : pos === 'wield' || pos === 'dual' || pos === 'hold' || pos === 'shield' ? 'guarda' : 'tira'} ${item.name}.`);
  if (!quiet) game.world.toRoom(p.room, 'plain', `${p.name} guarda ${item.name}.`, [p]);
  return item;
}

/** With the first hand empty, the weapon of the other one comes to it. */
function shiftHands(p: Player): void {
  const second = p.equipment.dual;
  if (!second || p.equipment.wield) return;
  delete p.equipment.dual;
  p.equipment.wield = second;
  p.line('plain', `${second.Name} passa para a mão principal.`);
}

/** Why a second weapon does not go in the other hand now, or null when it does. */
function whyNotDual(game: Game, p: Player, item: Item): string | null {
  const skill = Object.entries(game.data.skills).find(([, s]) => s.passive === 'dual-wield');
  if (!skill || learned(p, skill[0]) <= 0) return `Lutar com duas armas é perícia que se aprende. ${skill?.[1].classes[p.rec.cls] ? `A sua classe aprende no nível ${skill[1].classes[p.rec.cls]}.` : 'A sua classe não aprende.'}`;
  if (item.def.wear !== 'wield') return `${item.Name} não é arma.`;
  if (!p.equipment.wield) return 'Primeiro uma arma na mão principal: EMPUNHAR <arma>.';
  if (p.equipment.shield || p.equipment.hold) return `A outra mão está ocupada com ${(p.equipment.shield ?? p.equipment.hold)!.name}. REMOVER primeiro.`;
  return whyNotWear(p, item);
}

function wear(game: Game, p: Player, item: Item): boolean {
  const slot = item.def.wear;
  if (!slot) {
    p.line('plain', `${item.Name} não é coisa de vestir nem de empunhar.`);
    return false;
  }
  const denied = whyNotWear(p, item) ?? (p.equipment.dual && (slot === 'shield' || slot === 'hold') ? 'Você tem uma arma em cada mão. REMOVER uma delas primeiro.' : null);
  if (denied) {
    p.line('plain', denied);
    return false;
  }
  if (item.def.type === 'light' && !item.shines) {
    p.line('plain', `${item.Name} já queimou até o fim.`);
    return false;
  }
  const places = positionsFor(slot);
  const pos = places.find((x) => !p.equipment[x]) ?? places[0]!;
  // The place is taken: what was there goes back to the bag.
  if (p.equipment[pos]) unwear(game, p, pos, true);
  remove(p.inventory, item);
  p.equipment[pos] = item;
  const [you, they] = WEAR_TEXT[pos] ?? ['Você veste', 'veste'];
  p.line('item', `${you} ${item.name}.`);
  game.world.toRoom(p.room, 'plain', `${p.name} ${they} ${item.name}.`, [p]);
  return true;
}

function wearCommand(name: string, aliases: string[], verb: string): CommandDef {
  return {
    name,
    aliases,
    run({ game, player: p, args }) {
      if (!args.length) return p.line('plain', `${verb} o quê?`);
      const wanted = pickItems(p.inventory, args[0]!);
      if (!wanted.length) return p.line('plain', 'Você não carrega isso.');
      const all = wanted.length > 1;
      const before = numbersOf(game, p);
      const held = p.equipment.wield;
      let light = false;
      let any = false;
      for (const item of wanted) {
        // With "tudo", only what has a free place goes on, and nothing complains.
        if (all && (!item.def.wear || positionsFor(item.def.wear).every((x) => p.equipment[x]) || p.level < item.def.level || item.def.notFor.includes(p.rec.cls))) continue;
        if (wear(game, p, item)) {
          any = true;
          light ||= item.def.type === 'light';
        }
      }
      if (any) equipmentChanged(game, p, light, before, p.equipment.wield !== held ? p.equipment.wield : undefined);
      else if (all) p.line('plain', 'Nada do que você carrega tem lugar livre no corpo.');
    },
  };
}

// ------------------------------------------------------------ eating, drinking, using

function applyUse(game: Game, p: Player, item: Item): void {
  const use = item.def.use ?? {};
  const d = p.data;
  if (use.heal) {
    d.hp = Math.min(p.maxHp, d.hp + use.heal);
    p.line('good', 'Um calor bom corre pelo seu corpo. Você se sente melhor.');
    game.world.fx(p.room, 'heal', p);
    game.world.refreshEntity(p);
  }
  if (use.mana) {
    d.mana = Math.min(p.maxMana, d.mana + use.mana);
    p.line('good', 'Sua mente clareia.');
  }
  if (use.move) {
    d.move = Math.min(p.maxMove, d.move + use.move);
    p.line('good', 'Suas pernas se firmam.');
  }
  if (use.cure) {
    const marks = use.cure;
    const gone = dropAffects(game, p, (a) => a.flags?.some((f) => marks.includes(f)) === true);
    p.line(gone ? 'good' : 'plain', gone ? 'O amargo desce queimando, e o que envenenava você larga o seu sangue.' : 'Não havia nada para tirar. O gosto, pelo menos, fica.');
  }
  p.dirty = true;
  p.vitalsDirty = true;
  if (use.recall) recall(game, p);
}

function useCommand(name: string, aliases: string[], type: 'potion' | 'scroll', you: string, they: string, ask: string): CommandDef {
  return {
    name,
    aliases,
    run({ game, player: p, args }) {
      if (!args.length) return p.line('plain', ask);
      const item = pickOne(p.inventory, args[0]!);
      if (!item) return p.line('plain', 'Você não carrega isso.');
      if (item.def.type !== type) return p.line('plain', type === 'potion' ? `${item.Name} não é de tomar.` : `${item.Name} não é de recitar.`);
      if (item.def.use?.recall && p.fighting) return p.line('plain', 'No meio da luta você não consegue se concentrar.');
      remove(p.inventory, item);
      p.line('item', `${you} ${item.name}.`);
      game.world.toRoom(p.room, 'plain', `${p.name} ${they} ${item.name}.`, [p]);
      applyUse(game, p, item);
    },
  };
}

function drinkWater(game: Game, p: Player): void {
  const max = game.data.tables.needs.max;
  if (p.data.thirst >= max) return p.line('plain', 'Você não está com sede.');
  feed(game, p, 'thirst', max);
  p.line('good', 'Você bebe até matar a sede. A água é fresca e boa.');
  game.world.toRoom(p.room, 'plain', `${p.name} bebe água.`, [p]);
}

export const itemCommands: CommandDef[] = [
  {
    name: 'inventario',
    aliases: ['i', 'inv', 'inventory', 'bolsa'],
    whileAsleep: true,
    run({ game, player: p }) {
      p.line('title', `Você carrega (peso ${p.load} de ${limit(game, p)})`);
      if (!p.inventory.length) p.line('plain', '  Nada.');
      for (const pile of piles(p.inventory)) {
        // A piece that would change the character's numbers says so at the end of its line.
        const tag = gearTag(game, p, pile.item);
        p.rich('item', [`  ${pileText(pile)}`, ...(tag.length ? [span('dim', '  '), ...tag] : [])], carriedActions(pile.item));
      }
      p.line('plain', `Ouro na bolsa: ${p.data.gold}.`);
    },
  },
  {
    name: 'equipamento',
    aliases: ['eq', 'equip', 'equipment'],
    whileAsleep: true,
    run({ game, player: p }) {
      p.line('title', 'Você está usando');
      if (!showEquipment(p, p, true)) return p.line('plain', '  Nada. VESTIR <peça> e EMPUNHAR <arma> resolvem isso.');
      const total = wornTotal(game, p);
      if (total.length) p.rich('plain', [span('label', 'Tudo isso soma em você: '), ...total]);
      p.rich('plain', [span('dim', 'OLHAR <peça> mostra o que cada uma dá.')]);
    },
  },
  {
    name: 'pegar',
    aliases: ['apanhar', 'get', 'take'],
    run({ game, player: p, args }) {
      if (!args.length) return p.line('plain', 'Pegar o quê?');
      if (!game.world.canSee(p)) {
        // Your own body you find by touch: the torch that would light the way is probably in it.
        const mine = args.length > 1 ? pickOne(p.room.items.filter((i) => i.corpse?.ownerId === p.id), args[args.length - 1]!) : null;
        if (!mine) return p.line('plain', 'Está escuro demais para achar qualquer coisa.');
        p.line('plain', 'Você tateia no escuro até achar o seu corpo.');
        return takeFromContainer(game, p, p.room, mine, args[0]!, true);
      }
      if (args.length === 1) {
        if (GOLD_WORDS.has(args[0]!)) return p.line('plain', 'Não há ouro solto aqui. Tente PEGAR OURO CORPO.');
        // PEGAR TUDO is everything in reach: what is on the floor and what the bodies of creatures hold.
        const bodies = args[0] === 'tudo' || args[0] === 'todos' ? p.room.items.filter((i) => i.corpse && !i.corpse.ownerId && (i.contents.length > 0 || i.gold > 0)) : [];
        for (const body of bodies) takeFromContainer(game, p, p.room, body, 'tudo', true);
        if (bodies.length && !p.room.items.some((i) => !i.def.flags.includes('notake'))) return;
        return takeFromFloor(game, p, args[0]!);
      }
      const where = args[args.length - 1]!;
      const onFloor = pickOne(floorFor(game, p, p.room), where);
      const container = onFloor ?? pickOne(p.inventory, where);
      if (!container) return p.line('plain', 'Você não vê esse recipiente aqui.');
      takeFromContainer(game, p, p.room, container, args[0]!, onFloor !== null);
    },
  },
  {
    name: 'largar',
    aliases: ['soltar', 'drop'],
    run({ game, player: p, args }) {
      if (!args.length) return p.line('plain', 'Largar o quê?');
      const wanted = pickItems(p.inventory, args[0]!);
      if (!wanted.length) return p.line('plain', 'Você não carrega isso.');
      for (const item of wanted) {
        remove(p.inventory, item);
        item.litter = game.data.tables.litterTicks;
        p.room.items.push(item);
        p.line('item', `Você larga ${item.name}.`);
        game.world.toRoom(p.room, 'plain', `${p.name} larga ${item.name}.`, [p]);
      }
      p.dirty = true;
      game.world.refreshRoom(p.room);
    },
  },
  {
    name: 'colocar',
    aliases: ['guardar', 'por', 'put'],
    run({ game, player: p, args }) {
      // At the bank, what is put away with no bag named goes into the chest.
      const banker = game.world.findService(p.room, 'banker');
      const toChest = args.length === 1 || (args.length > 1 && ['bau', 'cofre'].includes(normalize(args[args.length - 1]!)));
      if (banker && !args.length) return showVault(game, p);
      if (banker && toChest) return storeInVault(game, p, banker, args[0]!);
      if (toChest && args.length > 1) return p.line('plain', 'Guardar objetos no baú, só no banco.');
      if (args.length < 2) return p.line('plain', 'Use COLOCAR <objeto> <recipiente>. Exemplo: COLOCAR PAO MOCHILA. No banco, GUARDAR <objeto> põe no seu baú.');
      const where = args[args.length - 1]!;
      const container = pickOne(p.inventory, where) ?? pickOne(p.room.items, where);
      if (!container) return p.line('plain', 'Você não vê esse recipiente aqui.');
      if (container.def.type !== 'container' || container.corpse) return p.line('plain', `Não dá para guardar nada ${em(container.name)}.`);
      const wanted = pickItems(p.inventory, args[0]!).filter((i) => i !== container);
      if (!wanted.length) return p.line('plain', 'Você não carrega isso.');
      let inside = container.contents.reduce((sum, i) => sum + i.weight, 0);
      for (const item of wanted) {
        if (item.def.type === 'container') {
          p.line('plain', `${item.Name} não cabe: um recipiente não vai dentro de outro.`);
          continue;
        }
        if (inside + item.weight > (container.def.capacity ?? 0)) {
          p.line('plain', `${item.Name} não cabe ${em(container.name)}.`);
          continue;
        }
        remove(p.inventory, item);
        container.contents.push(item);
        inside += item.weight;
        p.line('item', `Você guarda ${item.name} ${em(container.name)}.`);
      }
      p.dirty = true;
    },
  },
  {
    name: 'dar',
    aliases: ['entregar', 'give'],
    run({ game, player: p, args }) {
      const gold = /^\d+$/.test(args[0] ?? '') && GOLD_WORDS.has(args[1] ?? '');
      const who = args[gold ? 2 : 1];
      if (!who) return p.line('plain', 'Use DAR <objeto> <jogador> ou DAR <quantia> OURO <jogador>.');
      const target = game.world.findPlayer(who, p.room.players);
      if (!target || target === p) return p.line('plain', game.world.findMob(p.room, [who]) ? 'Só dá para entregar coisas a outros jogadores.' : 'Não há ninguém assim aqui.');
      if (gold) {
        const amount = Number(args[0]);
        if (amount < 1 || amount > p.data.gold) return p.line('plain', `Você tem ${p.data.gold} de ouro na bolsa.`);
        p.data.gold -= amount;
        target.data.gold += amount;
        p.line('item', `Você entrega ${amount} de ouro a ${target.name}.`);
        target.line('item', `${p.name} entrega ${amount} de ouro a você.`);
      } else {
        const item = pickOne(p.inventory, args[0]!);
        if (!item) return p.line('plain', 'Você não carrega isso.');
        if (!fits(game, target, item)) return p.line('plain', `${target.name} não aguenta mais peso.`);
        remove(p.inventory, item);
        target.inventory.push(item);
        p.line('item', `Você entrega ${item.name} a ${target.name}.`);
        target.line('item', `${p.name} entrega ${item.name} a você.`);
        game.world.toRoom(p.room, 'plain', `${p.name} entrega ${item.name} a ${target.name}.`, [p, target]);
      }
      for (const x of [p, target]) {
        x.dirty = true;
        x.vitalsDirty = true;
      }
    },
  },
  wearCommand('vestir', ['usar', 'wear'], 'Vestir'),
  wearCommand('empunhar', ['wield'], 'Empunhar'),
  {
    name: 'duas',
    aliases: ['dual', 'ambidestro'],
    run({ game, player: p, args }) {
      if (!args.length) return p.line('plain', 'DUAS <arma> põe uma segunda arma na outra mão. Exemplo: DUAS ADAGA.');
      const item = pickOne(p.inventory, args[0]!);
      if (!item) return p.line('plain', 'Você não carrega isso.');
      const denied = whyNotDual(game, p, item);
      if (denied) return p.line('plain', denied);
      const before = numbersOf(game, p);
      if (p.equipment.dual) unwear(game, p, 'dual', true);
      remove(p.inventory, item);
      p.equipment.dual = item;
      p.line('item', `${WEAR_TEXT.dual![0]} ${item.name}.`);
      game.world.toRoom(p.room, 'plain', `${p.name} ${WEAR_TEXT.dual![1]} ${item.name}.`, [p]);
      equipmentChanged(game, p, false, before, item);
    },
  },
  wearCommand('segurar', ['acender', 'hold', 'light'], 'Segurar'),
  {
    name: 'remover',
    aliases: ['tirar', 'desvestir', 'remove'],
    run({ game, player: p, args }) {
      if (!args.length) return p.line('plain', 'Remover o quê?');
      const worn = EQUIP_POSITIONS.filter((pos) => p.equipment[pos]);
      const items = pickItems(worn.map((pos) => p.equipment[pos]!), args[0]!);
      if (!items.length) return p.line('plain', 'Você não está usando isso.');
      const before = numbersOf(game, p);
      let light = false;
      for (const pos of worn) {
        const item = p.equipment[pos]!;
        if (!items.includes(item)) continue;
        light ||= item.def.type === 'light';
        unwear(game, p, pos);
      }
      shiftHands(p);
      equipmentChanged(game, p, light, before);
    },
  },
  {
    name: 'comer',
    aliases: ['eat'],
    run({ game, player: p, args }) {
      if (!args.length) return p.line('plain', 'Comer o quê?');
      const item = pickOne(p.inventory, args[0]!);
      if (!item) return p.line('plain', 'Você não carrega isso.');
      if (item.def.type !== 'food') return p.line('plain', `${item.Name} não é de comer.`);
      if (item.def.raw) return p.line('plain', `${item.Name} está cru. COZINHAR ${item.def.keywords[0]!.toUpperCase()} primeiro, diante de um fogo.`);
      const max = game.data.tables.needs.max;
      if (p.data.hunger >= max) return p.line('plain', 'Você está de barriga cheia.');
      remove(p.inventory, item);
      feed(game, p, 'hunger', item.def.fill ?? 1);
      p.line('good', `Você come ${item.name}.${p.data.hunger >= max ? ' Agora sim, barriga cheia.' : ''}`);
      game.world.toRoom(p.room, 'plain', `${p.name} come ${item.name}.`, [p]);
    },
  },
  {
    name: 'beber',
    aliases: ['drink'],
    run({ game, player: p, args }) {
      const max = game.data.tables.needs.max;
      if (args.length && WATER_WORDS.has(args[0]!)) {
        return p.room.def.water ? drinkWater(game, p) : p.line('plain', 'Não há água para beber aqui.');
      }
      const item = args.length ? pickOne(p.inventory, args[0]!) : (p.inventory.find((i) => i.def.type === 'drink' && i.charge > 0) ?? null);
      if (!item) {
        if (!args.length && p.room.def.water) return drinkWater(game, p);
        return p.line('plain', args.length ? 'Você não carrega isso.' : 'Você não tem o que beber. Um odre cheio resolve.');
      }
      if (item.def.type === 'potion') return p.line('plain', `Poção se toma: TOMAR ${item.handle.toUpperCase()}.`);
      if (item.def.type !== 'drink') return p.line('plain', `${item.Name} não é de beber.`);
      if (item.charge <= 0) return p.line('plain', `${item.Name} está vazio. ENCHER ${item.handle.toUpperCase()} numa fonte resolve.`);
      if (p.data.thirst >= max) return p.line('plain', 'Você não está com sede.');
      item.charge--;
      feed(game, p, 'thirst', 10);
      p.line('good', `Você bebe um gole de ${item.name}.${item.charge === 0 ? ' Era o último.' : ''}`);
      game.world.toRoom(p.room, 'plain', `${p.name} bebe de ${item.name}.`, [p]);
    },
  },
  {
    name: 'encher',
    aliases: ['fill'],
    run({ game, player: p, args }) {
      if (!p.room.def.water) return p.line('plain', 'Não há água aqui para encher nada.');
      const item = args.length ? pickOne(p.inventory, args[0]!) : (p.inventory.find((i) => i.def.type === 'drink') ?? null);
      if (!item) return p.line('plain', args.length ? 'Você não carrega isso.' : 'Você não tem o que encher.');
      if (item.def.type !== 'drink') return p.line('plain', `${item.Name} não guarda água.`);
      if (item.charge >= (item.def.sips ?? 0)) return p.line('plain', `${item.Name} já está cheio.`);
      item.charge = item.def.sips ?? 0;
      p.dirty = true;
      p.line('good', `Você enche ${item.name}.`);
      game.world.toRoom(p.room, 'plain', `${p.name} enche ${item.name}.`, [p]);
    },
  },
  useCommand('tomar', ['quaff'], 'potion', 'Você toma', 'toma', 'Tomar o quê?'),
  useCommand('recitar', ['recite'], 'scroll', 'Você recita', 'recita', 'Recitar o quê?'),
];
