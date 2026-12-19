import type { SocialDef } from '../data/schema';
import { reveal } from '../engine/affects';
import type { Game } from '../game';
import { g, normalize } from '../text/pt';
import type { Player } from '../world/player';
import type { CommandDef } from './registry';

/** The social that answers to a word: the whole word first, then, unless `exactOnly`, its beginning. */
export function findSocial(game: Game, word: string, exactOnly = false): { id: string; def: SocialDef } | null {
  const socials = game.data.socials;
  const w = normalize(word);
  if (!w) return null;
  for (const [id, def] of Object.entries(socials)) if (id === w || def.aliases.some((a) => normalize(a) === w)) return { id, def };
  if (exactOnly || w.length < 3) return null;
  for (const [id, def] of Object.entries(socials)) if (id.startsWith(w)) return { id, def };
  return null;
}

/** Every word that names a social. Character names may not collide with these. */
export function socialWords(game: Game): string[] {
  return Object.entries(game.data.socials).flatMap(([id, def]) => [id, ...def.aliases.map(normalize)]);
}

export function doSocial(game: Game, p: Player, def: SocialDef, args: string[]): void {
  const { world } = game;
  const fill = (text: string, target = ''): string => text.replaceAll('$n', p.name).replaceAll('$N', target).replaceAll('$o', g(p.gender, 'o', 'a'));
  if (!args.length || !def.target) {
    reveal(game, p);
    p.line('emote', fill(def.none.you));
    world.toRoom(p.room, 'emote', fill(def.none.room), [p]);
    return;
  }
  const other = world.findPlayer(args[0]!, world.visiblePlayers(p.room, p));
  const mob = other ? null : world.canSee(p) ? world.findMob(p.room, args) : null;
  if (other === p) {
    reveal(game, p);
    p.line('emote', fill(def.none.you));
    world.toRoom(p.room, 'emote', fill(def.none.room), [p]);
    return;
  }
  const target = other ?? mob;
  if (!target) return p.line('plain', 'Não há ninguém assim aqui.');
  reveal(game, p);
  p.line('emote', fill(def.target.you, target.name));
  if (other && other.data.position !== 'sleeping') other.line('emote', fill(def.target.victim, target.name));
  world.toRoom(p.room, 'emote', fill(def.target.room, target.name), [p, other]);
}

export const socialCommands: CommandDef[] = [
  {
    name: 'sociais',
    aliases: ['socials', 'gestos'],
    whileAsleep: true,
    run({ game, player: p }) {
      const names = Object.keys(game.data.socials).sort();
      p.line('title', 'Gestos prontos');
      for (let i = 0; i < names.length; i += 4) p.line('plain', '  ' + names.slice(i, i + 4).map((n) => n.padEnd(13)).join('').trimEnd());
      p.line('system', 'Digite o gesto, com ou sem alvo: SORRIR, ou SORRIR <nome>. Para um gesto que não está na lista: EMOTE <texto>.');
    },
  },
];
