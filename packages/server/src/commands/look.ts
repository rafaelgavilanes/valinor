import { DIRECTIONS, type Direction } from '@aurinor/shared';
import type { Game } from '../game';
import { DIR_TEXT, kindName } from '../text/pt';
import type { Player } from '../world/player';
import { positionText } from '../world/world';
import { matchesKeywords } from './parser';
import type { CommandDef } from './registry';

function exitsLine(p: Player): string {
  const dirs = p.room.exitDirs().map((d) => DIR_TEXT[d].name);
  return `[ Saídas: ${dirs.length ? dirs.join(', ') : 'nenhuma'} ]`;
}

export function describe(game: Game, subject: Player): string {
  const race = kindName(game.data.races[subject.rec.race], subject.gender, subject.rec.race);
  const cls = kindName(game.data.classes[subject.rec.cls], subject.gender, subject.rec.cls);
  return `${subject.name}, ${race} ${cls} de nível ${subject.rec.level}`;
}

/** The text picture of the room the player is in. */
export function look(_game: Game, p: Player): void {
  const room = p.room;
  p.line('room', room.name);
  p.line('desc', room.def.desc.replace(/\s+/g, ' ').trim());
  p.line('exits', exitsLine(p));
  for (const mob of room.mobs) {
    p.line(mob.isNpc ? 'npc' : 'mob', mob.def.room ?? `${mob.Name} está aqui.`);
  }
  for (const other of room.players) {
    if (other === p) continue;
    const how = other.data.position === 'standing' ? 'está aqui' : `está aqui, ${positionText(other.data.position, other.gender)}`;
    p.line('player', `${other.name} ${how}.${other.linkDeadAt ? ' (sem conexão)' : ''}`);
  }
}

const DIR_WORDS: Record<string, Direction> = Object.fromEntries(DIRECTIONS.map((d) => [DIR_TEXT[d].name, d]));

export const lookCommands: CommandDef[] = [
  {
    name: 'olhar',
    aliases: ['ver', 'examinar', 'look'],
    run({ game, player: p, args }) {
      if (!args.length) {
        look(game, p);
        game.world.sendScene(p);
        return;
      }
      const target = game.world.findPlayer(args[0]!, p.room.players);
      if (target === p) {
        p.line('plain', `Você é ${describe(game, p)}.`);
        return;
      }
      if (target) {
        p.line('player', `${describe(game, target)}.`);
        if (target.linkDeadAt) p.line('system', `${target.name} está sem conexão.`);
        target.line('plain', `${p.name} olha para você.`);
        return;
      }
      const mob = game.world.findMob(p.room, args);
      if (mob) {
        p.line(mob.isNpc ? 'npc' : 'mob', (mob.def.desc ?? `Você não vê nada de especial em ${mob.name}.`).replace(/\s+/g, ' ').trim());
        if (mob.def.talk.length) p.line('system', `Para conversar: FALAR ${mob.handle.toUpperCase()}.`);
        return;
      }
      const extra = p.room.def.extras.find((x) => matchesKeywords(x.keywords, args));
      if (extra) {
        for (const line of extra.text.trim().split('\n')) p.line('desc', line.trim());
        return;
      }
      const dir = Object.entries(DIR_WORDS).find(([word]) => word.startsWith(args[0]!))?.[1];
      if (dir) {
        const exit = p.room.exits[dir];
        const dest = exit ? game.world.rooms.get(exit.to) : undefined;
        p.line('plain', dest ? `${DIR_TEXT[dir].toward.replace(/^para /, 'Para ')} fica: ${dest.name}.` : 'Não há saída nessa direção.');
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
      for (const dir of p.room.exitDirs()) {
        const dest = game.world.rooms.get(p.room.exits[dir]!.to);
        if (dest) p.line('plain', `  ${DIR_TEXT[dir].name}: ${dest.name}`);
      }
    },
  },
];
