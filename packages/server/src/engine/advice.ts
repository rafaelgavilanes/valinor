import type { TapAction } from '@aurinor/shared';
import { setting } from '../commands/config';
import type { Game } from '../game';
import { DIR_TEXT } from '../text/pt';
import type { Player } from '../world/player';
import type { Room } from '../world/world';
import { contractDone } from './contracts';
import { onThePath } from './death';
import { isWarning, needLevel } from './needs';
import { isFainted, mayWake } from './faint';
import { routeTo } from './paths';
import { active, offers } from './quests';
import { classSkills, learned, whereToLearn } from './skills';

/** Until this level the game speaks up by itself when the character stands idle. */
const TIPS_UNTIL_LEVEL = 5;
const IDLE_MS = 90_000;

export interface Advice {
  text: string;
  actions?: TapAction[];
}

/** "a 6 salas: sul, sul, leste…": the way from where the character stands to a room. */
export function wayTo(game: Game, p: Player, wanted: (room: Room) => boolean): string {
  const path = routeTo(game, p.room, wanted);
  if (!path) return '';
  if (!path.length) return 'aqui mesmo';
  const first = path.slice(0, 4).map((d) => DIR_TEXT[d].name).join(', ');
  return `a ${path.length} ${path.length === 1 ? 'sala' : 'salas'}: ${first}${path.length > 4 ? '…' : ''}`;
}

/** The one thing most worth doing now, for a character in this state. */
export function advice(game: Game, p: Player): Advice {
  const { tables } = game.data;
  const d = p.data;
  const has = (test: (type: string) => boolean) => p.inventory.find((i) => test(i.def.type));
  if (isFainted(p)) return mayWake(game, p) ? { text: 'Você desmaiou, e a ferida é rasa. A cada 10 segundos é na sorte: melhora ou piora. Um companheiro resolve na hora com SOCORRER.' } : { text: 'Só um companheiro salva você agora: SOCORRER ou uma magia de cura. DESISTIR acaba com a espera.', actions: [{ cmd: 'desistir', label: 'Desistir' }] };
  if (p.fighting) {
    if (d.hp < p.maxHp * 0.3) return { text: 'Sua vida está acabando. FUGIR tira você da luta; uma poção, TOMAR, devolve vida.', actions: [{ cmd: 'fugir', label: 'Fugir' }] };
    return { text: 'Você está lutando. A luta segue sozinha; as suas perícias (PERICIAS) dão golpes a mais.' };
  }
  if (onThePath(game, p.room)) return { text: 'O caminho só segue para o norte. No fim dele você acorda, com o seu corpo ao lado.', actions: [{ cmd: 'norte', label: 'Seguir para o norte' }] };
  const corpse = d.corpses[0];
  if (corpse) {
    const way = wayTo(game, p, (r) => r.id === corpse.roomId);
    return { text: `O que você carregava está no seu corpo, em ${game.world.rooms.get(corpse.roomId)?.name ?? 'algum lugar'}${way ? ` (${way})` : ''}. Lá, PEGAR TUDO CORPO.` };
  }
  if (!game.world.canSee(p)) {
    const light = has((t) => t === 'light');
    return light ? { text: `Está escuro. SEGURAR ${light.def.keywords[0]!.toUpperCase()} acende a sua luz.`, actions: [{ cmd: `segurar ${light.def.keywords[0]}`, label: 'Acender a luz' }] } : { text: 'Está escuro e você não tem luz. Volte por onde veio e compre uma tocha ou uma lamparina.' };
  }
  for (const need of ['thirst', 'hunger'] as const) {
    if (!isWarning(needLevel(game, p, need))) continue;
    const item = has((t) => t === (need === 'hunger' ? 'food' : 'drink'));
    const verb = need === 'hunger' ? 'COMER' : 'BEBER';
    if (item) return { text: `Você está com ${need === 'hunger' ? 'fome' : 'sede'}. ${verb} ${item.def.keywords[0]!.toUpperCase()} resolve.`, actions: [{ cmd: `${verb.toLowerCase()} ${item.def.keywords[0]}`, label: need === 'hunger' ? 'Comer' : 'Beber' }] };
    return { text: need === 'hunger' ? 'Você está com fome e sem comida. Compre pão no armazém ou na taverna (LISTA mostra o que há).' : 'Você está com sede e sem água. Beba de uma fonte ou de um poço (BEBER FONTE), ou compre um odre no armazém.' };
  }
  if (d.hp < p.maxHp * 0.5) return { text: 'Você está ferido. DESCANSAR ou DORMIR traz a vida de volta; no Templo da Fonte, FALAR TEODRIC cura na hora.', actions: [{ cmd: 'descansar', label: 'Descansar' }] };
  if (!p.equipment.wield) {
    const weapon = p.inventory.find((i) => i.def.weapon);
    if (weapon) return { text: `Você está de mãos vazias. EMPUNHAR ${weapon.def.keywords[0]!.toUpperCase()} põe a arma na mão.`, actions: [{ cmd: `empunhar ${weapon.def.keywords[0]}`, label: 'Empunhar' }] };
  }
  const broken = Object.values(p.equipment).find((i) => i.broken);
  if (broken) return { text: `${broken.Name} não serve mais para nada do jeito que está. CONSERTAR, com o ferreiro Odran, resolve${((way) => (way ? ` (${way})` : ''))(wayTo(game, p, (r) => [...r.mobs].some((m) => m.def.mends)))}.` };
  if (d.attrPoints) return { text: 'Você tem ponto de atributo para gastar. MELHORAR mostra onde.', actions: [{ cmd: 'melhorar', label: 'Melhorar um atributo' }] };
  const toLearn = classSkills(game, p.rec.cls).filter((s) => s.level <= p.level && learned(p, s.id) === 0);
  if (d.practices > 0 && toLearn.length) {
    const where = whereToLearn(game, p.rec.cls);
    return { text: `Você tem ${d.practices} ${d.practices === 1 ? 'prática' : 'práticas'} e ${toLearn.length === 1 ? 'uma coisa nova' : `${toLearn.length} coisas novas`} para aprender. PRATICAR, diante de um mestre, mostra a lista. ${where}`.trim() };
  }
  if (d.contract && contractDone(d.contract)) {
    const way = wayTo(game, p, (r) => [...r.mobs].some((m) => m.has('contracts')));
    return { text: `O seu contrato está cumprido. Leve a notícia ao sargento Raddock${way ? ` (${way})` : ''}: CONTRATO.` };
  }
  const quest = active(game, p)[0];
  if (quest) return { text: `Missão "${quest.quest.def.name}": ${quest.step.def.text.replace(/\s+/g, ' ').trim()}`, actions: [{ cmd: 'missoes', label: 'Ver o diário' }] };
  const giver = (r: Room) => [...r.mobs].find((m) => offers(game, p, m.key).length > 0);
  const path = routeTo(game, p.room, (r) => giver(r) !== undefined);
  if (path) {
    let room = p.room;
    for (const dir of path) room = game.world.rooms.get(room.exits[dir]!.to)!;
    const mob = giver(room)!;
    const way = wayTo(game, p, (r) => r === room);
    return { text: `${mob.Name} tem uma missão para você, em ${room.name} (${way}). Lá, FALAR ${mob.handle.toUpperCase()}.` };
  }
  if (d.contract) return { text: 'Você tem um contrato da guarda em aberto. CONTRATO mostra o alvo e onde ele vive.', actions: [{ cmd: 'contrato', label: 'Ver o contrato' }] };
  if (p.level >= tables.levelCap) return { text: 'Você chegou ao nível máximo. CONTRATO, com o sargento Raddock, paga ouro e renome; os chefes das regiões pagam renome a quem os derruba em grupo.' };
  return { text: 'Nenhuma missão à vista. AREAS mostra a região do seu nível, e CONTRATO, com o sargento Raddock, dá um serviço pago.', actions: [{ cmd: 'areas', label: 'Ver as regiões' }] };
}

/** Once a minute: whoever is new and stands idle hears what to do next, once per piece of advice. */
export function autoTip(game: Game, p: Player): void {
  if (p.level > TIPS_UNTIL_LEVEL || !setting(p, 'tips') || p.fighting || p.data.position === 'sleeping' || p.data.position === 'fainted' || p.linkDeadAt !== null) return;
  if (Date.now() - p.lastInputAt < IDLE_MS) return;
  const tip = advice(game, p);
  if (tip.text === p.lastTip) return;
  const first = !p.lastTip;
  p.lastTip = tip.text;
  p.line('system', `Dica: ${tip.text}`, tip.actions ?? []);
  if (first) p.line('system', '(DICA pede outra quando quiser. CONFIG DICAS desliga as automáticas.)');
}
