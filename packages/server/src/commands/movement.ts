import { setting } from './config';
import type { Direction } from '@aurinor/shared';
import { reveal } from '../engine/affects';
import { followers } from '../engine/group';
import type { Game } from '../game';
import { DIR_TEXT, OPPOSITE, g } from '../text/pt';
import type { Player } from '../world/player';
import { look } from './look';
import type { CommandDef } from './registry';

export function move(game: Game, p: Player, dir: Direction): void {
  const { world, data } = game;
  const exit = p.room.exits[dir];
  const dest = exit ? world.rooms.get(exit.to) : undefined;
  if (!dest) {
    p.line('plain', 'Você não pode ir nessa direção.');
    return;
  }
  if (p.fighting || p.data.position === 'fighting') {
    p.line('plain', 'Você está no meio de uma luta! Para sair dela, FUGIR.');
    return;
  }
  if (p.data.position !== 'standing') {
    p.line('plain', 'Levante-se primeiro.');
    return;
  }
  if (exit?.closed) {
    p.line('plain', exit.locked ? `A porta ${DIR_TEXT[dir].from} está trancada.` : `A porta ${DIR_TEXT[dir].from} está fechada. ABRIR ${DIR_TEXT[dir].name.toUpperCase()} resolve.`, [
      { cmd: `${exit.locked ? 'destrancar' : 'abrir'} ${DIR_TEXT[dir].name}`, label: exit.locked ? 'Destrancar' : 'Abrir' },
    ]);
    return;
  }
  if (dest.def.inn && p.data.inn <= 0 && !p.isAdmin) {
    p.line('plain', 'Os quartos são de quem pagou. Para pagar o seu, ALUGAR.');
    return;
  }
  const cost = Math.max(1, (data.tables.moveCost[dest.def.scene?.kind ?? 'street'] ?? 1) - (data.races[p.rec.race]?.traits.lightStep ?? 0));
  if (p.data.move < cost) {
    p.line('plain', `Você está ${g(p.gender, 'exausto', 'exausta')} demais para dar mais um passo. DESCANSAR devolve o fôlego.`);
    return;
  }
  p.data.move -= cost;
  p.vitalsDirty = true;
  // Whoever walks leaves the shadows behind.
  reveal(game, p);
  const from = p.room;
  const light = p.hasLight;
  const found = exit?.hidden === true && !from.sees(dir, p);
  world.toRoom(from, 'player', `${p.name} parte ${DIR_TEXT[dir].toward}.`, [p]);
  world.announceEntity(p, 'leave', dir, from);
  world.place(p, dest);
  // A light that leaves a dark room takes the picture with it; one that arrives brings it.
  if (light && from.def.dark) world.relight(from);
  if (light && dest.def.dark) for (const other of dest.players) if (other !== p) world.sendScene(other);
  p.line('echo', `Você segue ${DIR_TEXT[dir].toward}.`);
  if (found) p.line('good', 'Você achou uma passagem escondida! Daqui em diante ela aparece entre as saídas.');
  world.toRoom(dest, 'player', `${p.name} chega ${DIR_TEXT[OPPOSITE[dir]].from}.`, [p]);
  world.announceEntity(p, 'enter', OPPOSITE[dir]);
  look(game, p, setting(p, 'brief'));
  world.sendScene(p);
  // Whoever walks behind goes along, if still standing in the room that was left.
  for (const f of followers(game, p)) {
    if (f.room !== from || f.gone) continue;
    f.line('echo', `${p.name} parte ${DIR_TEXT[dir].toward}, e você vai atrás.`);
    move(game, f, dir);
  }
}

// Portuguese first; the English words are there for hands trained on older MUDs.
const DIRS: Array<[Direction, string, string[]]> = [
  ['north', 'norte', ['n', 'north']],
  ['south', 'sul', ['s', 'south']],
  ['east', 'leste', ['l', 'e', 'east']],
  ['west', 'oeste', ['o', 'w', 'west']],
  ['up', 'cima', ['c', 'subir', 'up']],
  ['down', 'baixo', ['b', 'descer', 'down']],
];

export const movementCommands: CommandDef[] = DIRS.map(([dir, name, aliases]) => ({
  name,
  aliases,
  run: ({ game, player }) => move(game, player, dir),
}));
