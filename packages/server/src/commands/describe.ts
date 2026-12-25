import type { TapAction, TextSpan } from '@aurinor/shared';
import type { AffectFlag, ObjectDef } from '../data/schema';
import { wearText } from '../engine/wear';
import { weaponTypeOf } from '../engine/rules';
import { handling, weaponSkill } from '../engine/skills';
import { changeSpans, changeTag, numbersOf, oddsLines, signed, tryOn, verdict, whyNotWear } from '../engine/numbers';
import type { Affect } from '../world/affects';
import type { Game } from '../game';
import { EQUIP_POSITIONS, POSITION_LABEL, type EquipPos, type Item } from '../world/item';
import type { Player } from '../world/player';
import { pickItems } from '../world/world';
import { capitalize } from '../text/pt';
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

export const MOD_TEXT: Record<string, string> = {
  hit: 'ataque',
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
    const pile = item.contents.length || item.corpse ? undefined : out.find((p) => p.item.key === item.key && p.item.charge === item.charge && p.item.wear === item.wear && !p.item.contents.length);
    if (pile) pile.count++;
    else out.push({ item, count: 1 });
  }
  return out;
}

export function pileText({ item, count }: { item: Item; count: number }): string {
  const worn = wearText(item);
  return `${count > 1 ? `(${count}) ` : ''}${item.name}${worn ? ` (${worn})` : ''}`;
}

/** What a tap on a carried object offers, by what the object is for. */
export function carriedActions(item: Item): TapAction[] {
  const h = item.handle;
  const actions: TapAction[] = [];
  switch (item.def.type) {
    case 'food':
      actions.push(item.def.raw ? { cmd: `cozinhar ${h}`, label: 'Cozinhar' } : { cmd: `comer ${h}`, label: 'Comer' });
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
  if (item.def.fuel) actions.push({ cmd: 'acender fogueira', label: 'Acender fogueira' });
  if (item.def.wear) actions.push({ cmd: `vestir ${h}`, label: item.def.wear === 'wield' ? 'Empunhar' : item.def.wear === 'hold' || item.def.wear === 'light' ? 'Segurar' : 'Vestir' });
  actions.push({ cmd: `olhar ${h}`, label: 'Olhar' }, { cmd: `largar ${h}`, label: 'Largar' });
  return actions;
}

const CURES: Record<string, string> = { poison: 'veneno', sleep: 'sono' };

/** What drinking a potion or reciting a scroll does, in words. */
function useText(game: Game, def: ObjectDef): string[] {
  const use = def.use ?? {};
  const verb = def.type === 'scroll' ? 'Recitar' : 'Tomar';
  const gives = [use.heal ? `${use.heal} de vida` : '', use.mana ? `${use.mana} de mana` : '', use.move ? `${use.move} de movimento` : ''].filter(Boolean);
  const lines: string[] = [];
  if (gives.length) lines.push(`${verb} devolve ${gives.join(' e ')} na hora.`);
  if (use.cure) lines.push(`${verb} tira ${use.cure.map((f) => CURES[f] ?? f).join(' e ')} do corpo.`);
  const temple = game.world.rooms.get(game.data.tables.death.room)?.name;
  if (use.recall) lines.push(`${verb} leva você de volta ao templo${temple ? ` (${temple})` : ''}, de onde estiver.`);
  return lines;
}

/** The facts about an object, after its description: what it is and what it does for whoever uses it. */
export function itemFacts(game: Game, item: Item): string[] {
  const d = item.def;
  const t = game.data.tables;
  const lines: string[] = [];
  if (d.weapon) {
    const [n, sides] = d.weapon.dice;
    const family = weaponTypeOf(d) ? weaponSkill(game, weaponTypeOf(d)!)?.def.name : undefined;
    lines.push(`Arma ${WEAPON_KIND[d.weapon.kind]}.${family ? ` Proficiência: ${family}.` : ''} Cada golpe tira de ${n} a ${n * sides} de vida (${n}d${sides}), mais o que a sua Força soma.`);
  }
  if (d.armor) lines.push(`Defesa ${item.armor}${item.wear ? ` (nova, dava ${d.armor})` : ''}. Cada ${t.combat.armorStep} pontos de defesa tiram 5% da chance de acertarem você.`);
  if (item.wear) lines.push(`${capitalize(wearText(item))}. Um ferreiro conserta: CONSERTAR.`);
  const mods = Object.entries(d.mods ?? {}).map(([k, v]) => `${MOD_TEXT[k]} ${v! > 0 ? '+' : '−'}${Math.abs(v!)}`);
  if (mods.length) lines.push(`Enquanto em uso: ${mods.join(', ')}.`);
  if (d.wear) lines.push(`${item.Name} ${SLOT_TEXT[d.wear]}.${d.level > 1 ? ` Pede nível ${d.level}.` : ''}`);
  if (d.type === 'drink') lines.push(`${item.charge > 0 ? `Tem ${item.charge} ${item.charge === 1 ? 'gole' : 'goles'}, de ${d.sips}.` : 'Está vazio.'} Cada gole segura a sede por 10 minutos.`);
  if (d.type === 'light') lines.push(d.ticks === undefined ? 'Não se apaga.' : `Queima por mais ${item.charge} ${item.charge === 1 ? 'minuto' : 'minutos'}. Na mão, ilumina as salas escuras.`);
  if (d.type === 'food') lines.push(`Dá para comer. Segura a fome por ${d.fill ?? 1} ${(d.fill ?? 1) === 1 ? 'minuto' : 'minutos'}.`);
  if (d.type === 'potion' || d.type === 'scroll') lines.push(...useText(game, d));
  if (d.type === 'container' && !item.corpse) lines.push(`Cabem ${d.capacity} de peso.`);
  if (!item.corpse) lines.push(`Peso ${item.weight}.${d.value > 0 ? ` Preço de tabela: ${d.value} de ouro.` : ''}`);
  return lines;
}

/** What a piece is, in a few words, next to its name in a comparison: "defesa 1", "dano 1 a 6, ataque +1". */
export function pieceBrief(item: Item): string {
  const d = item.def;
  const parts: string[] = [];
  // The damage a weapon adds is part of its blow: one range, not a range and a bonus.
  const dam = d.weapon ? (d.mods?.dam ?? 0) : 0;
  if (d.weapon) parts.push(`dano ${d.weapon.dice[0] + dam} a ${d.weapon.dice[0] * d.weapon.dice[1] + dam}`);
  if (d.armor) parts.push(`defesa ${item.armor}`);
  for (const [k, v] of Object.entries(d.mods ?? {})) if (v && !(d.weapon && k === 'dam')) parts.push(`${MOD_TEXT[k]} ${signed(v)}`);
  return parts.join(', ');
}

/** How well the character handles a weapon and what that does to the attack. Nothing for what is no weapon. */
export function handlingLine(game: Game, p: Player, item: Item): TextSpan[] | null {
  const h = handling(game, p, item.def);
  if (!h) return null;
  const attack = span(h.bonus > 0 ? 'good' : h.bonus < 0 ? 'bad' : 'value', `ataque ${signed(h.bonus)}`);
  const { from } = game.data.tables.weapons;
  if (h.level === undefined && p.level < from) return [span('label', `Sua classe não treina ${h.def.name}`), span('dim', `. Do nível ${from} em diante, isso pesa no ataque.`)];
  if (h.level === undefined) return [span('label', `Sua classe não treina ${h.def.name}: `), attack, { s: ' com esta arma.' }];
  if (p.level < from) return h.known > 0 ? [span('label', `Sua proficiência em ${h.def.name}: `), span('value', `${h.known}%`), span('dim', `. Só pesa no ataque do nível ${from} em diante.`)] : null;
  if (h.known <= 0 && h.level > p.level) return [span('label', `Você só aprende ${h.def.name} no nível ${h.level}: `), attack, { s: ' com esta arma.' }];
  if (h.known <= 0) return [span('label', `Você nunca praticou ${h.def.name}: `), attack, { s: ' com esta arma. Quem ensina armas resolve isso.' }];
  return [span('label', `Sua proficiência em ${h.def.name}: `), span('value', `${h.known}%`), { s: ', ' }, attack, { s: '.' }];
}

/** How a comparison opens: what the character has in the place the piece would go to. */
function inUseLine(pos: EquipPos, there: Item | undefined): TextSpan[] {
  const brief = there ? pieceBrief(there) : '';
  const what: TextSpan[] = there ? [span('value', there.name), ...(brief ? [span('dim', ` (${brief})`)] : []), { s: '.' }] : [];
  switch (pos) {
    case 'wield':
      return there ? [span('label', 'Sua arma agora: '), ...what] : [span('label', 'Você luta de mãos vazias.')];
    case 'shield':
      return there ? [span('label', 'Seu escudo agora: '), ...what] : [span('label', 'Você não usa escudo.')];
    case 'hold':
      return there ? [span('label', 'Você segura: '), ...what] : [span('label', 'Você não segura nada na mão livre.')];
    case 'light':
      return there ? [span('label', 'Sua luz agora: '), ...what] : [span('label', 'Você não tem luz acesa.')];
    default:
      return there ? [span('label', `Você usa ${POSITION_LABEL[pos]}: `), ...what] : [span('label', `Você não usa nada ${POSITION_LABEL[pos]}.`)];
  }
}

/**
 * Writes to `p` the comparison between a piece and what the character uses now in its place: what is there,
 * the numbers that change with the piece on, what that means in a fight, and whether it helps or not.
 * Says nothing about what is not worn, wielded or held.
 */
export function showWorth(game: Game, p: Player, item: Item): void {
  const fit = tryOn(game, p, item);
  if (!fit) return;
  const changed = changeSpans(fit.without, fit.with);
  const skill = handlingLine(game, p, item);
  if (fit.worn) {
    if (skill) p.rich('plain', skill);
    if (changed.length) p.rich('plain', [span('label', 'Em uso. O que dá a você: '), ...changed]);
    return;
  }
  const denied = whyNotWear(p, item);
  if (denied) {
    p.line('plain', denied);
    p.rich('plain', [span('bad', 'Não serve para você agora.')]);
    return;
  }
  const counts = !!(item.def.weapon || item.def.armor || item.def.mods);
  // A torch, a backpack: worth having for what they do, not for a number.
  if (!changed.length && !counts) return;
  if (skill) p.rich('plain', skill);
  p.rich('plain', inUseLine(fit.pos, fit.replaces));
  if (changed.length) {
    p.rich('plain', [span('label', fit.replaces ? 'Trocando por esta peça: ' : 'Com esta peça: '), ...changed]);
    for (const line of oddsLines(game, p.level, fit.without, fit.with)) p.line('plain', line);
  }
  switch (verdict(fit.without, fit.with)) {
    case 'better':
      return p.rich('plain', [span('good', fit.replaces ? 'Ajuda você: é melhor do que o que você usa hoje.' : 'Ajuda você.')]);
    case 'worse':
      return p.rich('plain', [span('bad', 'Não ajuda: você fica pior do que está.')]);
    case 'mixed':
      return p.rich('plain', [span('gold', 'Melhora uma coisa e piora outra. A escolha é sua.')]);
    default:
      return p.rich('plain', [span('dim', fit.replaces ? 'Não ajuda: dá no mesmo que o que você usa hoje.' : 'Não muda os seus números.')]);
  }
}

/** What a piece in the bag would change if it went on, short enough for the end of its line. Nothing for what the character cannot use. */
export function gearTag(game: Game, p: Player, item: Item): TextSpan[] {
  if (!item.def.wear || whyNotWear(p, item)) return [];
  const fit = tryOn(game, p, item);
  return fit ? changeTag(fit.without, fit.with) : [];
}

/** Everything worn, put together: the character's numbers with it all on against the same character with nothing on. */
export function wornTotal(game: Game, p: Player): TextSpan[] {
  const worn = { ...p.equipment };
  const now = numbersOf(game, p);
  // Read with the pieces off for a moment and put back: nothing else sees it.
  p.equipment = {};
  const bare = numbersOf(game, p);
  p.equipment = worn;
  return changeTag(bare, now);
}

/** What an object on a shop shelf does, short enough for the end of its line. */
export function shelfTag(game: Game, p: Player, item: Item): TextSpan[] {
  const d = item.def;
  if (d.level > p.level) return [span('dim', `pede nível ${d.level}`)];
  if (d.wear && d.notFor.includes(p.rec.cls)) return [span('dim', 'não é da sua classe')];
  const fit = tryOn(game, p, item);
  const tag = fit ? changeTag(fit.without, fit.with) : [];
  if (tag.length) return tag;
  if (fit?.replaces && (d.weapon || d.armor || d.mods)) return [span('dim', 'igual ao seu')];
  const use = d.use ?? {};
  switch (d.type) {
    case 'food':
      return [span('dim', 'comida')];
    case 'drink':
      return [span('dim', `${d.sips} goles`)];
    case 'light':
      return [span('dim', 'luz')];
    case 'container':
      return [span('dim', `cabem ${d.capacity}`)];
    case 'potion':
    case 'scroll':
      if (use.heal) return [span('dim', `cura ${use.heal}`)];
      if (use.mana) return [span('dim', `mana ${use.mana}`)];
      if (use.move) return [span('dim', `fôlego ${use.move}`)];
      if (use.cure) return [span('dim', `tira ${use.cure.map((f) => CURES[f] ?? f).join(' e ')}`)];
      if (use.recall) return [span('dim', 'volta ao templo')];
      return [];
    default:
      return [];
  }
}

const FLAG_TEXT: Partial<Record<AffectFlag, string>> = {
  sleep: 'dorme até levar um golpe',
  poison: 'quase nada volta no descanso',
  light: 'ilumina as salas escuras',
  sneak: 'anda sem ser notado',
  hidden: 'ninguém vê você',
  venom: 'seus golpes podem envenenar',
};

/** What an effect in force is doing, as pieces of one line: "ataque +2, defesa +1". */
export function affectText(a: Affect): TextSpan[] {
  const out: TextSpan[] = [];
  const add = (c: 'good' | 'bad' | 'dim', s: string): void => {
    if (out.length) out.push(span('dim', ', '));
    out.push(span(c, s));
  };
  for (const [k, v] of Object.entries(a.mods ?? {})) {
    const n = Math.round(v ?? 0);
    if (n) add(n > 0 ? 'good' : 'bad', `${MOD_TEXT[k]} ${signed(n)}`);
  }
  if (a.absorb) add('good', `tira ${a.absorb}% de cada golpe que você leva`);
  if (a.dot) add('bad', `tira ${a.dot} de vida por minuto`);
  for (const flag of a.flags ?? []) if (FLAG_TEXT[flag]) add('dim', FLAG_TEXT[flag]);
  return out;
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
    viewer.rich('item', [span('dim', `  ${POSITION_LABEL[pos].padEnd(13)} `), item.name, ...(wearText(item) ? [span('bad', ` (${wearText(item)})`)] : [])], withActions ? [{ cmd: `remover ${item.handle}`, label: 'Remover' }, { cmd: `olhar ${item.handle}`, label: 'Olhar' }] : undefined);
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
