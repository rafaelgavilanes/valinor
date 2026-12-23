import { DIRECTIONS, type Direction } from '@aurinor/shared';
import { conditionText } from '../engine/rules';
import type { Game } from '../game';
import { DIR_TEXT, kindName, normalize } from '../text/pt';
import { floorFor } from '../engine/once';
import { findPet, petLine } from '../engine/pets';
import type { Player } from '../world/player';
import { positionText } from '../world/world';
import { findOwned, itemFacts, pickOne, pieceBrief, showContents, showEquipment, showWorth } from './describe';
import { span } from '../text/rich';
import { shelfPick, showShelf } from './trade';
import { matchesKeywords } from './parser';
import type { CommandDef } from './registry';

function exitsLine(p: Player): string {
  const dirs = p.room.exitDirs(p).map((d) => {
    const exit = p.room.exits[d]!;
    return exit.closed ? `${DIR_TEXT[d].name} (porta ${exit.locked ? 'trancada' : 'fechada'})` : DIR_TEXT[d].name;
  });
  return `[ Saídas: ${dirs.length ? dirs.join(', ') : 'nenhuma'} ]`;
}

export function describe(game: Game, subject: Player): string {
  const race = kindName(game.data.races[subject.rec.race], subject.gender, subject.rec.race);
  const cls = kindName(game.data.classes[subject.rec.cls], subject.gender, subject.rec.cls);
  return `${subject.name}, ${race} ${cls} de nível ${subject.rec.level}`;
}

const squash = (s: string): string => s.replace(/\s+/g, ' ').trim();

/** The text picture of the room the player is in. */
export function look(game: Game, p: Player, brief = false): void {
  const room = p.room;
  if (!game.world.canSee(p)) {
    p.line('room', 'Escuridão');
    p.line('desc', 'Está escuro como breu. Você não enxerga a própria mão. Com uma luz acesa seria outra conversa: SEGURAR TOCHA.');
    p.line('exits', exitsLine(p));
    return;
  }
  p.line('room', room.name);
  if (!brief) p.line('desc', squash(room.def.desc));
  p.line('exits', exitsLine(p));
  if (room.fire > 0) p.line('item', room.fire <= 2 ? 'Uma fogueira arde baixo aqui, quase no fim.' : 'Uma fogueira arde aqui.');
  for (const { item, count } of game.world.floorPiles(room, p)) {
    const text = squash(item.def.room ?? `${item.Name} está no chão.`);
    p.line('item', count > 1 ? `(${count}) ${text}` : text);
  }
  for (const mob of room.mobs) {
    const text = mob.fighting
      ? `${mob.Name} está aqui, lutando com ${mob.fighting === p ? 'você' : mob.fighting.name}.`
      : mob.asleep
        ? `${mob.Name} está aqui, dormindo um sono pesado.`
        : squash(mob.def.room ?? `${mob.Name} está aqui.`);
    p.line(mob.isNpc ? 'npc' : 'mob', text);
  }
  for (const other of game.world.visiblePlayers(room, p)) {
    if (other === p) continue;
    const how = other.fighting
      ? `está aqui, lutando com ${other.fighting.name}`
      : other.data.position === 'standing'
        ? 'está aqui'
        : `está aqui, ${positionText(other.data.position, other.gender)}`;
    p.line('player', `${other.name} ${how}.${other.linkDeadAt ? ' (sem conexão)' : ''}`);
    const pet = petLine(game, other, p);
    if (pet) p.line('npc', pet);
  }
  const mine = petLine(game, p, p);
  if (mine) p.line('npc', mine);
}

const DIR_WORDS: Record<string, Direction> = Object.fromEntries(DIRECTIONS.map((d) => [DIR_TEXT[d].name, d]));

export const lookCommands: CommandDef[] = [
  {
    name: 'olhar',
    aliases: ['ver', 'examinar', 'ler', 'look', 'examine', 'read'],
    run({ game, player: p, args }) {
      if (!args.length) {
        look(game, p);
        game.world.sendScene(p);
        return;
      }
      const sees = game.world.canSee(p);
      const target = sees ? game.world.findPlayer(args[0]!, game.world.visiblePlayers(p.room, p)) : null;
      if (target === p || args[0] === 'mim' || args[0] === 'eu') {
        p.line('plain', `Você é ${describe(game, p)}.`);
        if (!showEquipment(p, p, true)) p.line('plain', 'Você não veste nada de especial.');
        return;
      }
      if (target) {
        p.line('player', `${describe(game, target)}.`);
        if (target.data.desc) p.line('desc', target.data.desc);
        p.line('plain', `${target.name} está ${conditionText(target.hp, target.maxHp)}.`);
        if (showEquipment(p, target, false) === false) p.line('plain', `${target.name} não veste nada de especial.`);
        if (target.linkDeadAt) p.line('system', `${target.name} está sem conexão.`);
        target.line('plain', `${p.name} olha para você.`);
        return;
      }
      const mob = sees ? game.world.findMob(p.room, args) : null;
      if (mob) {
        p.line(mob.isNpc ? 'npc' : 'mob', squash(mob.def.desc ?? `Você não vê nada de especial em ${mob.name}.`));
        if (!mob.isNpc) p.line('plain', `${mob.Name} está ${conditionText(mob.hp, mob.maxHp)}.`);
        if (mob.def.talk.length) p.line('system', `Para conversar: FALAR ${mob.handle.toUpperCase()}.`);
        return;
      }
      const pet = sees ? findPet(game, p, args[0]!, normalize) : null;
      if (pet) {
        p.line('npc', pet.owner === p ? `${pet.name} é ${pet.def.name}, e anda com você. MASCOTE diz o que faz.` : `${pet.name} é ${pet.def.name}, e anda com ${pet.owner.name}.`);
        return;
      }
      // What is on the character can be felt in the dark; what is on the floor cannot.
      const item = findOwned(p, args[0]!) ?? (sees ? pickOne(floorFor(game, p, p.room), args[0]!) : null);
      if (item) {
        p.line('item', squash(item.def.desc ?? `Você não vê nada de especial em ${item.name}.`));
        for (const fact of itemFacts(game, item)) p.line('plain', fact);
        showWorth(game, p, item);
        if (item.def.type === 'container') showContents(p, item);
        return;
      }
      if (!sees) return p.line('plain', 'Está escuro demais para ver qualquer coisa.');
      const extra = p.room.def.extras.find((x) => matchesKeywords(x.keywords, args));
      if (extra) {
        for (const line of extra.text.trim().split('\n')) p.line('desc', line.trim());
        return;
      }
      // What a shop sells can be looked at from the counter, before it is paid for. A detail of the room with the same name is seen first.
      const shelf = shelfPick(game, p, args[0]!);
      if (shelf) return showShelf(game, p, shelf);
      const dir = Object.entries(DIR_WORDS).find(([word]) => word.startsWith(args[0]!))?.[1];
      if (dir) {
        const exit = p.room.sees(dir, p) ? p.room.exits[dir] : undefined;
        const dest = exit ? game.world.rooms.get(exit.to) : undefined;
        if (exit?.closed) return p.line('plain', `Uma porta ${exit.locked ? 'trancada' : 'fechada'} tapa a vista.`);
        p.line('plain', exit?.home ? 'A claridade é forte demais para ver o que há depois dela.' : dest ? `${DIR_TEXT[dir].toward.replace(/^para /, 'Para ')} fica: ${dest.name}.` : 'Não há saída nessa direção.');
        return;
      }
      p.line('plain', 'Você não vê isso aqui.');
    },
  },
  {
    name: 'saidas',
    aliases: ['exits'],
    run({ game, player: p }) {
      p.line('exits', exitsLine(p));
      for (const dir of p.room.exitDirs(p)) {
        const dest = game.world.rooms.get(p.room.exits[dir]!.to);
        const exit = p.room.exits[dir]!;
        if (exit.closed) p.line('plain', `  ${DIR_TEXT[dir].name}: uma porta ${exit.locked ? 'trancada' : 'fechada'}`);
        else if (dest) p.line('plain', `  ${DIR_TEXT[dir].name}: ${exit.home ? 'a claridade' : dest.name}${exit.door ? ' (porta aberta)' : ''}`);
      }
    },
  },
];

/** Registered after the commands of every day, so that COM and CO still mean what they always did. */
export const compareCommands: CommandDef[] = [
  {
    name: 'comparar',
    aliases: ['compare', 'comp'],
    run({ game, player: p, args }) {
      if (!args.length) return p.line('plain', 'Comparar o quê? Uma peça da bolsa, do chão ou da loja: COMPARAR GORRO.');
      const sees = game.world.canSee(p);
      // The bag and the floor first; then what the shop in the room sells.
      const item = pickOne(p.inventory, args[0]!) ?? (sees ? (pickOne(p.room.items, args[0]!) ?? shelfPick(game, p, args[0]!)) : null) ?? findOwned(p, args[0]!);
      if (!item) return p.line('plain', sees ? 'Você não vê isso aqui, nem na bolsa.' : 'Está escuro demais para ver qualquer coisa.');
      if (!item.def.wear) return p.line('plain', `${item.Name} não é de vestir nem de empunhar: não há com o que comparar.`);
      p.rich('title', [item.Name, ...(pieceBrief(item) ? [span('dim', ` · ${pieceBrief(item)}`)] : [])]);
      const before = p.lineCount;
      showWorth(game, p, item);
      if (p.lineCount === before) p.line('plain', 'Não muda os seus números.');
    },
  },
];
