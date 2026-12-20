import type { TapAction } from '@aurinor/shared';
import { EQUIP_POSITIONS, POSITION_LABEL, type Item } from '../world/item';
import type { Player } from '../world/player';
import { pickItems } from '../world/world';
import { span } from '../text/rich';

const SLOT_TEXT: Record<string, string> = {
  light: 'segura-se como luz',
  head: 'veste-se na cabeça',
  neck: 'veste-se no pescoço',
  body: 'veste-se no tronco',
  back: 'veste-se nas costas',
  arms: 'veste-se nos braços',
  hands: 'veste-se nas mãos',
  finger: 'veste-se no dedo',
  waist: 'veste-se na cintura',
  legs: 'veste-se nas pernas',
  feet: 'veste-se nos pés',
  shield: 'usa-se como escudo',
  wield: 'empunha-se',
  hold: 'segura-se na mão',
};

const WEAPON_KIND = { slash: 'cortante', pierce: 'perfurante', blunt: 'de impacto' } as const;

const MOD_TEXT: Record<string, string> = {
  hit: 'acerto',
  dam: 'dano',
  armor: 'defesa',
  hp: 'vida',
  mana: 'mana',
  move: 'movimento',
  str: 'Força',
  int: 'Inteligência',
  wis: 'Sabedoria',
  dex: 'Destreza',
  con: 'Constituição',
};

/** Equal objects gathered in one line: "(3) um pão". */
export function piles(items: readonly Item[]): Array<{ item: Item; count: number }> {
  const out: Array<{ item: Item; count: number }> = [];
  for (const item of items) {
    const pile = item.contents.length || item.corpse ? undefined : out.find((p) => p.item.key === item.key && p.item.charge === item.charge && !p.item.contents.length);
    if (pile) pile.count++;
    else out.push({ item, count: 1 });
  }
  return out;
}

export function pileText({ item, count }: { item: Item; count: number }): string {
  return count > 1 ? `(${count}) ${item.name}` : item.name;
}

/** What a tap on a carried object offers, by what the object is for. */
export function carriedActions(item: Item): TapAction[] {
  const h = item.handle;
  const actions: TapAction[] = [];
  switch (item.def.type) {
    case 'food':
      actions.push({ cmd: `comer ${h}`, label: 'Comer' });
      break;
    case 'drink':
      actions.push({ cmd: `beber ${h}`, label: 'Beber' });
      break;
    case 'potion':
      actions.push({ cmd: `tomar ${h}`, label: 'Tomar' });
      break;
    case 'scroll':
      actions.push({ cmd: `recitar ${h}`, label: 'Recitar' });
      break;
    default:
  }
  if (item.def.wear) actions.push({ cmd: `vestir ${h}`, label: item.def.wear === 'wield' ? 'Empunhar' : item.def.wear === 'hold' || item.def.wear === 'light' ? 'Segurar' : 'Vestir' });
  actions.push({ cmd: `olhar ${h}`, label: 'Olhar' }, { cmd: `largar ${h}`, label: 'Largar' });
  return actions;
}

/** The facts about an object, after its description. */
export function itemFacts(item: Item): string[] {
  const d = item.def;
  const lines: string[] = [];
  if (d.weapon) lines.push(`Arma ${WEAPON_KIND[d.weapon.kind]}, dano ${d.weapon.dice[0]}d${d.weapon.dice[1]}.`);
  if (d.armor) lines.push(`Defesa ${d.armor}.`);
  const mods = Object.entries(d.mods ?? {}).map(([k, v]) => `${MOD_TEXT[k]} ${v! > 0 ? '+' : ''}${v}`);
  if (mods.length) lines.push(`Enquanto em uso: ${mods.join(', ')}.`);
  if (d.wear) lines.push(`${item.Name} ${SLOT_TEXT[d.wear]}.${d.level > 1 ? ` Pede nível ${d.level}.` : ''}`);
  if (d.type === 'drink') lines.push(item.charge > 0 ? `Tem ${item.charge} ${item.charge === 1 ? 'gole' : 'goles'}, de ${d.sips}.` : 'Está vazio.');
  if (d.type === 'light') lines.push(d.ticks === undefined ? 'Não se apaga.' : `Queima por mais ${item.charge} ${item.charge === 1 ? 'minuto' : 'minutos'}.`);
  if (d.type === 'food') lines.push('Dá para comer.');
  if (d.type === 'container' && !item.corpse) lines.push(`Cabem ${d.capacity} de peso.`);
  if (!item.corpse) lines.push(`Peso ${item.weight}.${d.value > 0 ? ` Numa loja, custa ${d.value} de ouro.` : ''}`);
  return lines;
}

/** Writes to `p` what is inside a container. */
export function showContents(p: Player, container: Item): void {
  if (!container.contents.length && !container.gold) {
    p.line('plain', container.corpse ? 'Não há nada nele.' : 'Está vazio.');
    return;
  }
  p.line('plain', container.corpse ? 'Com ele:' : 'Dentro:');
  if (container.gold) p.line('item', `  ${container.gold} de ouro`, [{ cmd: `pegar ouro ${container.handle}`, label: 'Pegar' }]);
  for (const pile of piles(container.contents)) {
    p.line('item', `  ${pileText(pile)}`, [{ cmd: `pegar ${pile.count > 1 ? 'tudo.' : ''}${pile.item.handle} ${container.handle}`, label: 'Pegar' }]);
  }
}

/** Writes to `viewer` what `subject` wears. Returns false when it wears nothing. */
export function showEquipment(viewer: Player, subject: Player, withActions: boolean): boolean {
  let any = false;
  for (const pos of EQUIP_POSITIONS) {
    const item = subject.equipment[pos];
    if (!item) continue;
    any = true;
    viewer.rich('item', [span('dim', `  ${POSITION_LABEL[pos].padEnd(13)} `), item.name], withActions ? [{ cmd: `remover ${item.handle}`, label: 'Remover' }, { cmd: `olhar ${item.handle}`, label: 'Olhar' }] : undefined);
  }
  return any;
}

/** An object the character has on them, by keyword: carried first, then worn. */
export function findOwned(p: Player, word: string): Item | null {
  const worn = EQUIP_POSITIONS.map((pos) => p.equipment[pos]).filter((i): i is Item => i !== undefined);
  return pickOne([...p.inventory, ...worn], word);
}


export function pickOne(list: readonly Item[], word: string): Item | null {
  const found = pickItems(list, word);
  return found.length === 1 || (found.length > 1 && !/^(tudo|todos)/.test(word)) ? found[0]! : null;
}
