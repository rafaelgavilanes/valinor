import { carryLimit, weaponTypeOf } from '../engine/rules';
import type { Game } from '../game';
import type { ObjectDef } from '../data/schema';
import type { Mob } from '../world/mob';
import type { Player } from '../world/player';
import type { Shop } from '../world/world';
import { span } from '../text/rich';
import { EQUIP_POSITIONS, Item } from '../world/item';
import { changeSpans, numbersOf } from '../engine/numbers';
import { mendPrice, wearText } from '../engine/wear';
import { matchesKeywords, parseTarget } from './parser';
import { findOwned, itemFacts, pickOne, pileText, piles, shelfTag, showWorth } from './describe';
import type { CommandDef } from './registry';

function shopHere(game: Game, p: Player): { shop: Shop; keeper: Mob } | null {
  const found = game.world.findShop(p.room);
  if (!found) p.line('plain', 'Não há loja aqui.');
  return found;
}

function stockOf(game: Game, shop: Shop): Array<{ key: string; def: ObjectDef }> {
  return shop.stock.map((key) => ({ key, def: game.world.objects.get(key)! })).filter((x) => x.def);
}

type Stock = Array<{ key: string; def: ObjectDef }>;
/** How many levels ahead of the character a shelf shows: the next step up, to save for. */
const SHELF_AHEAD = 3;

/**
 * What of a shelf is worth showing to this character: what the class can use, of a level within reach,
 * and of each family of weapon and each place on the body only the best piece already usable and what comes after it.
 */
function inReach(p: Player, stock: Stock): Stock {
  const usable = stock.filter((x) => !x.def.notFor.includes(p.rec.cls) && x.def.level <= p.level + SHELF_AHEAD);
  const group = (def: ObjectDef): string | null => weaponTypeOf(def) ?? (def.type === 'armor' ? (def.wear ?? null) : null);
  const best = new Map<string, number>();
  for (const { def } of usable) {
    const g = group(def);
    if (g && def.level <= p.level) best.set(g, Math.max(best.get(g) ?? 0, def.level));
  }
  return usable.filter(({ def }) => {
    const g = group(def);
    return !g || def.level >= (best.get(g) ?? 0);
  });
}

function offer(game: Game, shop: Shop, def: ObjectDef): number {
  const types = shop.def.buys ?? [...new Set(stockOf(game, shop).map((x) => x.def.type))];
  return types.includes(def.type) ? Math.floor(def.value * game.data.tables.shop.buyRate) : 0;
}

/** What a thing costs this character: each people haggles in its own way. */
export function priceFor(game: Game, p: Player, def: ObjectDef): number {
  return def.value > 0 ? Math.max(1, Math.round(def.value * (game.data.races[p.rec.race]?.price ?? 1))) : 0;
}

function amount(p: Player, word: string | undefined, have: number): number | null {
  if (word === 'tudo' || word === 'todo') return have;
  const n = Number(word);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function service(game: Game, p: Player, flag: 'banker' | 'innkeeper', missing: string): Mob | null {
  const mob = game.world.findService(p.room, flag);
  if (!mob) p.line('plain', missing);
  return mob;
}

/** Something the shop in the room sells, by keyword: made for the look, and never put in anybody's bag. */
export function shelfPick(game: Game, p: Player, word: string): Item | null {
  const here = game.world.findShop(p.room);
  if (!here) return null;
  const target = parseTarget(word);
  const pick = stockOf(game, here.shop).filter((x) => matchesKeywords(x.def.keywords, [target.keyword]))[target.index - 1];
  return pick ? new Item(pick.key, pick.def) : null;
}

/** Writes to `p` one thing off the shelf: what it is, what it does, how it compares with what is in use, and the price. */
export function showShelf(game: Game, p: Player, item: Item): void {
  const { def } = item;
  const price = priceFor(game, p, def);
  p.rich('title', [item.Name, span('dim', ` · à venda por ${price} de ouro`)]);
  if (def.desc) p.line('item', def.desc.replace(/\s+/g, ' ').trim());
  // The price is in the title, and the shelf is where it already is.
  for (const fact of itemFacts(game, item)) p.line('plain', fact.replace(/ Preço de tabela: \d+ de ouro\.$/, ''));
  showWorth(game, p, item);
  const short = price - p.data.gold;
  if (short > 0) p.rich('plain', [span('dim', `Custa ${price} de ouro. Você tem ${p.data.gold}: faltam ${short}.`)]);
  else p.rich('item', [span('cmd', `COMPRAR ${def.keywords[0]!.toUpperCase()}`), span('dim', ` leva por ${price} de ouro. Você tem ${p.data.gold}.`)], [{ cmd: `comprar ${def.keywords[0]}`, label: `Comprar por ${price}` }]);
}

/** What is in the character's chest at the bank, made into objects. */
function vaultItems(game: Game, p: Player): Item[] {
  return (p.data.vault ?? []).map((s) => game.world.loadItem(s)).filter((i): i is Item => i !== null);
}

export function showVault(game: Game, p: Player): void {
  const items = vaultItems(game, p);
  const atBank = game.world.findService(p.room, 'banker') !== null;
  const { slots } = game.data.tables.vault;
  p.rich('title', ['Seu baú no banco', span('dim', ` · ${items.length} de ${slots}`)]);
  for (const pile of piles(items)) p.rich('item', [`  ${pileText(pile)}`], atBank ? [{ cmd: `sacar ${pile.item.handle}`, label: 'Tirar do baú' }] : []);
  if (!items.length) p.rich('plain', [span('dim', '  Vazio.')]);
  p.rich('plain', [span('cmd', 'GUARDAR <objeto>'), ' põe no baú, ', span('cmd', 'SACAR <objeto>'), ' tira. O que está nele não se perde na morte.']);
  if (!atBank) p.rich('plain', [span('dim', 'Para mexer nele, só no banco.')]);
}

function takeFromVault(game: Game, p: Player, banker: Mob, word: string): void {
  const items = vaultItems(game, p);
  const item = pickOne(items, word);
  if (!item) return p.line('plain', items.length ? 'Não há isso no seu baú. BAU mostra o que há. Para ouro: SACAR <quantia>.' : 'Use SACAR <quantia> ou SACAR TUDO. O seu baú está vazio.');
  if (p.load + item.def.weight > carryLimit(game.data.tables, p.attr('str'))) return p.line('plain', 'É peso demais para você carregar agora.');
  items.splice(items.indexOf(item), 1);
  p.data.vault = items.map((i) => i.save());
  p.inventory.push(item);
  p.dirty = true;
  p.line('npc', `${banker.Name} destranca o seu baú e lhe entrega ${item.name}.`);
  void game.save(p);
}

/** GUARDAR <objeto>, at the bank: the object goes into the character's chest. */
export function storeInVault(game: Game, p: Player, banker: Mob, word: string): void {
  const item = pickOne(p.inventory, word);
  if (!item) return p.line('plain', 'Você não carrega isso. O que está vestido precisa ser removido antes.');
  if (item.contents.length) return p.line('plain', `Esvazie ${item.name} antes de guardar.`);
  const { slots } = game.data.tables.vault;
  const kept = p.data.vault ?? [];
  if (kept.length >= slots) return p.line('npc', `${banker.Name} diz: 'Seu baú está cheio: são ${slots} objetos. Tire alguma coisa antes.'`);
  p.inventory.splice(p.inventory.indexOf(item), 1);
  p.data.vault = [...kept, item.save()];
  p.dirty = true;
  p.line('npc', `${banker.Name} tranca ${item.name} no seu baú. (${kept.length + 1} de ${slots})`);
  void game.save(p);
}

export const tradeCommands: CommandDef[] = [
  {
    name: 'bau',
    aliases: ['cofre', 'guardados', 'vault'],
    whileAsleep: true,
    run({ game, player: p }) {
      showVault(game, p);
    },
  },
  {
    name: 'lista',
    aliases: ['list', 'loja'],
    run({ game, player: p, args }) {
      const here = shopHere(game, p);
      if (!here) return;
      const whole = stockOf(game, here.shop);
      const all = args[0] === 'tudo' || args[0] === 'toda' || args[0] === 'inteira';
      const stock = all ? whole : inReach(p, whole);
      if (args.length && !all) {
        // "lista gorro": one thing off the shelf, turned over in the hand before paying for it.
        const pick = shelfPick(game, p, args[0]!);
        if (!pick) return p.line('npc', `${here.keeper.Name} diz: 'Isso eu não tenho, freguês. Peça a LISTA.'`);
        return showShelf(game, p, pick);
      }
      p.rich('title', [`${here.keeper.Name} tem à venda`, span('dim', ' · preço em ouro')]);
      for (const { key, def } of stock) {
        const item = new Item(key, def);
        const price = priceFor(game, p, def);
        const tag = shelfTag(game, p, item);
        p.rich('item', [span('gold', `  ${String(price).padStart(3)}`), `  ${def.name}`, ...(tag.length ? [span('dim', '  '), ...tag] : [])], [
          { cmd: `lista ${def.keywords[0]}`, label: 'Ver' },
          { cmd: `comprar ${def.keywords[0]}`, label: `Comprar por ${price}` },
        ]);
      }
      p.rich('plain', [span('dim', 'No fim da linha: o que muda em você, contra o que você usa agora.')]);
      if (whole.length > stock.length) p.rich('plain', [span('dim', `Ficaram de fora ${whole.length - stock.length} peças que não servem para você agora. LISTA TUDO mostra a prateleira inteira.`)]);
      p.line('plain', `Você tem ${p.data.gold} de ouro. LISTA <objeto> compara com o que você usa; COMPRAR <objeto> leva; VENDER <objeto> passa adiante o que sobrou.`);
    },
  },
  {
    name: 'comprar',
    aliases: ['buy'],
    run({ game, player: p, args }) {
      const here = shopHere(game, p);
      if (!here) return;
      // "comprar pao" or "comprar 3 pao"
      const many = /^\d+$/.test(args[0] ?? '') && args.length > 1;
      const count = many ? Math.max(1, Math.min(20, Number(args[0]))) : 1;
      const word = args[many ? 1 : 0];
      if (!word) return p.line('plain', 'Comprar o quê? LISTA mostra o que há.');
      const target = parseTarget(word);
      const matches = stockOf(game, here.shop).filter((x) => matchesKeywords(x.def.keywords, [target.keyword]));
      const pick = matches[target.index - 1];
      if (!pick) return p.line('npc', `${here.keeper.Name} diz: 'Isso eu não tenho, freguês. Peça a LISTA.'`);
      const price = priceFor(game, p, pick.def) * count;
      if (price > p.data.gold) return p.line('npc', `${here.keeper.Name} diz: 'São ${price} de ouro, e você tem ${p.data.gold}.'`);
      if (p.load + pick.def.weight * count > carryLimit(game.data.tables, p.attr('str'))) return p.line('plain', 'É peso demais para você carregar agora.');
      for (let i = 0; i < count; i++) p.inventory.push(game.world.makeItem(pick.key)!);
      p.data.gold -= price;
      p.dirty = true;
      p.vitalsDirty = true;
      p.line('item', `Você compra ${count > 1 ? `${count} × ` : ''}${pick.def.name} por ${price} de ouro.`);
      game.world.toRoom(p.room, 'plain', `${p.name} compra ${pick.def.name}.`, [p]);
      void game.save(p);
    },
  },
  {
    name: 'vender',
    aliases: ['sell'],
    run({ game, player: p, args }) {
      const here = shopHere(game, p);
      if (!here) return;
      if (!args.length) return p.line('plain', 'Vender o quê?');
      const item = pickOne(p.inventory, args[0]!);
      if (!item) return p.line('plain', 'Você não carrega isso. O que está em uso precisa ser removido antes.');
      const price = offer(game, here.shop, item.def);
      if (price <= 0) return p.line('npc', `${here.keeper.Name} diz: 'Isso não me serve, freguês.'`);
      if (item.contents.length) return p.line('plain', `Esvazie ${item.name} antes de vender.`);
      p.inventory.splice(p.inventory.indexOf(item), 1);
      p.data.gold += price;
      p.dirty = true;
      p.vitalsDirty = true;
      p.line('item', `Você vende ${item.name} por ${price} de ouro.`);
      game.world.toRoom(p.room, 'plain', `${p.name} vende ${item.name}.`, [p]);
      void game.save(p);
    },
  },
  {
    name: 'consertar',
    aliases: ['reparar', 'repair', 'conserto'],
    run({ game, player: p, args }) {
      const smith = [...p.room.mobs].find((m) => m.def.mends);
      if (!smith) return p.line('plain', 'Aqui ninguém conserta nada. Procure um ferreiro.');
      const worn = [...EQUIP_POSITIONS.map((pos) => p.equipment[pos]), ...p.inventory].filter((i): i is Item => i !== undefined && i.wear > 0);
      if (!worn.length) return p.line('npc', `${smith.Name} olha você de cima a baixo: 'Está tudo inteiro. Volte quando apanhar mais.'`);
      const whole = Math.ceil(worn.reduce((sum, i) => sum + mendPrice(game, i), 0) * (1 + game.data.tables.wear.all));
      if (!args.length) {
        p.rich('title', [`O que ${smith.name} pode consertar`, span('dim', ' · preço em ouro')]);
        for (const item of worn) p.rich('item', [span('gold', `  ${String(mendPrice(game, item)).padStart(3)}`), `  ${item.name}`, span('dim', `  ${wearText(item)}`)], [{ cmd: `consertar ${item.handle}`, label: 'Consertar' }]);
        p.rich('plain', [span('cmd', 'CONSERTAR TUDO'), ` sai por ${whole} de ouro, com a pressa incluída. Você tem ${p.data.gold}.`], [{ cmd: 'consertar tudo', label: `Consertar tudo por ${whole}` }]);
        return;
      }
      const all = args[0] === 'tudo';
      const one = all ? null : pickOne(worn, args[0]!);
      if (!all && !one) return p.line('plain', findOwned(p, args[0]!) ? 'Isso está inteiro.' : 'Você não tem isso.');
      const price = one ? mendPrice(game, one) : whole;
      if (price > p.data.gold) return p.line('npc', `${smith.Name} diz: 'São ${price} de ouro, e você tem ${p.data.gold}. Ferro não se conserta fiado.'`);
      const before = numbersOf(game, p);
      for (const item of one ? [one] : worn) item.wear = 0;
      p.data.gold -= price;
      p.dirty = true;
      p.vitalsDirty = true;
      p.line('npc', `${smith.Name} bate, aquece e bate de novo. ${one ? `${one.Name} volta como novidade` : 'Tudo o que é seu volta como novidade'}, por ${price} de ouro.`);
      const changed = changeSpans(before, numbersOf(game, p));
      if (changed.length) p.rich('plain', changed);
      game.world.toRoom(p.room, 'plain', `${smith.Name} conserta o equipamento de ${p.name}.`, [p]);
      void game.save(p);
    },
  },
  {
    name: 'avaliar',
    aliases: ['value'],
    run({ game, player: p, args }) {
      const here = shopHere(game, p);
      if (!here) return;
      if (!args.length) return p.line('plain', 'Avaliar o quê?');
      const item = pickOne(p.inventory, args[0]!);
      if (!item) return p.line('plain', 'Você não carrega isso.');
      const price = offer(game, here.shop, item.def);
      p.line('npc', price > 0 ? `${here.keeper.Name} diz: 'Por ${item.name} eu pago ${price} de ouro.'` : `${here.keeper.Name} diz: 'Isso não me serve, freguês.'`);
    },
  },
  {
    name: 'depositar',
    aliases: ['deposit'],
    run({ game, player: p, args }) {
      const banker = service(game, p, 'banker', 'Não há banco aqui.');
      if (!banker) return;
      const n = amount(p, args[0], p.data.gold);
      if (n === null) return p.line('plain', 'Use DEPOSITAR <quantia> ou DEPOSITAR TUDO.');
      if (n > p.data.gold || n === 0) return p.line('plain', `Você tem ${p.data.gold} de ouro na bolsa.`);
      p.data.gold -= n;
      p.data.bank += n;
      p.dirty = true;
      p.vitalsDirty = true;
      p.line('npc', `${banker.Name} conta as moedas duas vezes e anota no livro. Depositado: ${n}. Saldo: ${p.data.bank}.`);
      void game.save(p);
    },
  },
  {
    name: 'sacar',
    aliases: ['retirar', 'withdraw'],
    run({ game, player: p, args }) {
      const banker = service(game, p, 'banker', 'Não há banco aqui.');
      if (!banker) return;
      const n = amount(p, args[0], p.data.bank);
      // What is not a sum is an object: it comes out of the chest.
      if (n === null && args.length) return takeFromVault(game, p, banker, args[0]!);
      if (n === null) return p.line('plain', 'Use SACAR <quantia>, SACAR TUDO, ou SACAR <objeto> para tirar do baú.');
      if (n > p.data.bank || n === 0) return p.line('plain', `Seu saldo é de ${p.data.bank} de ouro.`);
      p.data.bank -= n;
      p.data.gold += n;
      p.dirty = true;
      p.vitalsDirty = true;
      p.line('npc', `${banker.Name} conta as moedas na sua mão. Sacado: ${n}. Saldo: ${p.data.bank}.`);
      void game.save(p);
    },
  },
  {
    name: 'saldo',
    aliases: ['balance'],
    whileAsleep: true,
    run({ game, player: p }) {
      const banker = game.world.findService(p.room, 'banker');
      const kept = p.data.vault?.length ?? 0;
      p.line(banker ? 'npc' : 'plain', banker ? `${banker.Name} confere o livro: você tem ${p.data.bank} de ouro guardado e ${p.data.gold} na bolsa.` : `Pelas suas contas: ${p.data.bank} de ouro no banco e ${p.data.gold} na bolsa.`);
      if (kept) p.line('system', `No seu baú há ${kept} ${kept === 1 ? 'objeto' : 'objetos'}. BAU mostra.`);
    },
  },
  {
    name: 'alugar',
    aliases: ['hospedar', 'rent'],
    run({ game, player: p }) {
      const keeper = service(game, p, 'innkeeper', 'Não há estalagem aqui.');
      if (!keeper) return;
      const t = game.data.tables.inn;
      if (p.data.inn > 0) return p.line('npc', `${keeper.Name} diz: 'Seu quarto está pago por mais ${p.data.inn} minutos. É só subir.'`);
      const price = Math.max(t.minCost, Math.round(t.costPerLevel * p.level));
      if (price > p.data.gold) return p.line('npc', `${keeper.Name} diz: 'O quarto sai por ${price} de ouro, e você tem ${p.data.gold}.'`);
      p.data.gold -= price;
      p.data.inn = t.ticks;
      p.dirty = true;
      p.vitalsDirty = true;
      p.line('npc', `${keeper.Name} guarda as ${price} moedas e aponta a escada: 'O quarto é seu por ${t.ticks} minutos. Lá em cima o sono rende o dobro.'`);
      void game.save(p);
    },
  },
];
