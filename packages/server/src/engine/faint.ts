import type { Game } from '../game';
import { g } from '../text/pt';
import { isPlayer, type Being } from '../world/being';
import type { Player } from '../world/player';
import { hurt, letGo } from './combat';
import { closeFight } from './group';
import { NEEDS, needLevel } from './needs';
import { chance, wakeOdds } from './rules';

/**
 * Between standing and dead. Whoever drops to zero life, but not far below, lies fainted, and the creatures turn away.
 * A shallow fall is up to the dice: each round the character mends a point or loses one. A deeper one only gets worse, and
 * faster near the end, until somebody helps (SOCORRER, a healing spell) or the character dies. DESISTIR goes straight there.
 */

export const isFainted = (p: Player): boolean => p.data.position === 'fainted';

/** Whether hunger or thirst has got to the point of taking life. */
const starving = (game: Game, p: Player): boolean => NEEDS.some((need) => needLevel(game, p, need).drain);

/** Whether the character still has a chance to come round without help. A body with nothing left to burn does not. */
export function mayWake(game: Game, p: Player): boolean {
  return p.data.hp >= game.data.tables.faint.stun && !starving(game, p);
}

/** `p` has just dropped to zero or below: it falls, or lies a little worse than before. */
export function faint(game: Game, p: Player, by: Being | null): void {
  const { world } = game;
  if (isFainted(p)) return void world.refreshEntity(p);
  p.fellTo = by && !(isPlayer(by) && by === p) ? by.Name : null;
  letGo(game, p);
  closeFight(game, p);
  p.data.position = 'fainted';
  p.dazed = 0;
  p.queue.length = 0;
  p.dirty = true;
  p.vitalsDirty = true;
  p.groupDirty = true;
  const light = mayWake(game, p);
  p.line('bad', `Você ${by ? `cai sob ${by.name} e ` : ''}desmaia. ${light ? 'A ferida é rasa: com sorte, você volta a si.' : `${starving(game, p) ? 'Sem comer nem beber, o corpo não reage' : 'A ferida é funda'}, e a vida vai se apagando. Só um socorro salva você agora.`}`, light ? [] : [{ cmd: 'desistir', label: 'Desistir' }]);
  world.toRoom(p.room, 'bad', `${p.name} cai ${g(p.gender, 'desmaiado', 'desmaiada')}. ${light ? 'Ainda respira, mas pode piorar: SOCORRER ajuda.' : 'Está perdendo sangue: SOCORRER ou uma magia de cura ainda salva.'}`, [p]);
  world.refreshEntity(p);
}

/** `p` is back on its feet, with whatever life it has now. */
export function comeRound(game: Game, p: Player, text = 'Você abre os olhos e se levanta, sem saber quanto tempo passou.'): void {
  if (!isFainted(p)) return;
  p.data.hp = Math.max(1, p.data.hp);
  p.data.position = 'standing';
  p.fellTo = null;
  p.dirty = true;
  p.vitalsDirty = true;
  p.groupDirty = true;
  p.line('good', text);
  game.world.toRoom(p.room, 'player', `${p.name} volta a si e se levanta.`, [p]);
  game.world.refreshEntity(p);
}

/** Every few seconds: who fell lightly rolls for it, who fell hard fades. */
export function faintRound(game: Game): void {
  const { floor, stun, deep, bleed } = game.data.tables.faint;
  for (const p of [...game.world.players.values()]) {
    if (!isFainted(p)) continue;
    if (p.data.hp > 0) comeRound(game, p);
    else if (mayWake(game, p)) {
      if (chance(game.rng, wakeOdds(game.data.tables, p.attr('con')))) {
        p.hp++;
        if (p.data.hp > 0) comeRound(game, p);
        else p.line('good', 'O ar entra um pouco mais fácil.');
      } else {
        hurt(game, p, 1, null, true);
        if (p.data.hp >= stun) p.line('damage', 'A cabeça roda, e você afunda um pouco mais.');
        else {
          p.line('bad', 'A ferida se abre. Agora só um socorro salva você.', [{ cmd: 'desistir', label: 'Desistir' }]);
          game.world.toRoom(p.room, 'bad', `${p.name} piora e perde sangue: SOCORRER ou uma magia de cura ainda salva.`, [p]);
        }
      }
    } else {
      const left = p.data.hp - floor;
      if (left > 0) p.line('damage', left > 3 ? 'A sua vida escorre devagar...' : 'Tudo escurece. Falta pouco.', [{ cmd: 'desistir', label: 'Desistir' }]);
      hurt(game, p, p.data.hp <= deep ? bleed : 1, null, true);
    }
  }
}
