import type { QuestView } from '@aurinor/shared';
import type { MobDef } from '../data/schema';
import type { Game } from '../game';
import type { Contract } from '../store/types';
import type { Mob } from '../world/mob';
import type { Player } from '../world/player';
import { gainXp } from './advance';
import { between, killXp, mobXp } from './rules';
import { gainRenown } from './standing';

interface Target {
  key: string;
  def: MobDef;
  area: string;
}

/** Every creature the world keeps alive somewhere, that a contract may ask for. */
function targets(game: Game): Target[] {
  const out = new Map<string, Target>();
  for (const area of game.data.areas) {
    // Nobody is sent to a place that lets nobody back in.
    if (area.once) continue;
    for (const reset of area.resets) {
      if (!('mob' in reset)) continue;
      const key = reset.mob.includes(':') ? reset.mob : `${area.id}:${reset.mob}`;
      const [areaId, id] = key.split(':') as [string, string];
      const def = game.data.areas.find((a) => a.id === areaId)?.mobs[id];
      if (!def || def.flags.some((f) => f === 'npc' || f === 'boss' || f === 'passive')) continue;
      out.set(key, { key, def, area: area.name });
    }
  }
  return [...out.values()];
}

/** The creature of a contract and where it lives. */
export function contractTarget(game: Game, contract: Contract): Target | undefined {
  return targets(game).find((t) => t.key === contract.mob);
}

/** Draws a contract for `p`: a creature of its level or a little below, a count and the pay. */
export function drawContract(game: Game, p: Player): Contract | undefined {
  const t = game.data.tables.contracts;
  const all = targets(game);
  let pool = all.filter((x) => x.def.level <= p.level && x.def.level >= p.level - t.levelsBelow);
  // Nothing that near: the strongest the character can face.
  if (!pool.length) {
    const top = Math.max(0, ...all.filter((x) => x.def.level <= p.level).map((x) => x.def.level));
    pool = all.filter((x) => x.def.level === top);
  }
  const pick = pool[between(game.rng, 0, pool.length - 1)];
  if (!pick) return undefined;
  const need = between(game.rng, t.kills[0], t.kills[1]);
  const each = killXp(pick.def.xp ?? mobXp(game.data.tables, pick.def.level), p.level, pick.def.level);
  return { mob: pick.key, need, n: 0, gold: Math.round(need * pick.def.level * t.goldPerLevel), xp: Math.round(need * each * t.xpFactor) };
}

/** The line of a contract: what, how many, where, and the pay. */
export function contractText(game: Game, contract: Contract): string {
  const target = contractTarget(game, contract);
  return `${target?.def.name ?? 'uma criatura'}, ${contract.need} abates${target ? ` (${target.area})` : ''}`;
}

export function contractDone(contract: Contract): boolean {
  return contract.n >= contract.need;
}

/** A creature died at the hands of these characters. */
export function contractKill(game: Game, sharers: Player[], mob: Mob): void {
  for (const p of sharers) {
    const contract = p.data.contract;
    if (p.gone || !contract || contract.mob !== mob.key || contractDone(contract)) continue;
    contract.n++;
    p.dirty = true;
    p.questsDirty = true;
    if (contractDone(contract)) p.line('quest', '[Contrato da guarda] Cumprido. Leve a notícia a quem contratou: CONTRATO.');
    else p.line('quest', `[Contrato da guarda] ${contract.n} de ${contract.need}.`);
  }
}

/** Pays a fulfilled contract. */
export function payContract(game: Game, p: Player, giver: Mob): void {
  const contract = p.data.contract!;
  delete p.data.contract;
  p.data.gold += contract.gold;
  p.dirty = true;
  p.questsDirty = true;
  p.vitalsDirty = true;
  p.line('npc', `${giver.Name} diz: 'Serviço feito, serviço pago.'`);
  p.line('item', `Você recebe ${contract.gold} de ouro.`);
  if (p.level < game.data.tables.levelCap) gainXp(game, p, contract.xp);
  gainRenown(game.data.tables, p, game.data.tables.renown.contract);
  if (!p.gone) game.world.refreshRoomFor(p);
}

/** The contract as an entry of the quest panel. */
export function contractView(game: Game, p: Player): QuestView | undefined {
  const contract = p.data.contract;
  if (!contract) return undefined;
  const target = contractTarget(game, contract);
  const step = contractDone(contract) ? 'Cumprido. Volte a quem contratou: CONTRATO.' : `Abata ${target?.def.name ?? 'a criatura'}${target ? ` (${target.area})` : ''}.`;
  return { id: 'contract', name: 'Contrato da guarda', step, progress: `${Math.min(contract.n, contract.need)}/${contract.need}` };
}
