import type { QuestsMsg, QuestView } from '@aurinor/shared';
import type { GameData, QuestDef } from '../data/schema';
import type { Game } from '../game';
import type { QuestState } from '../store/types';
import type { Item } from '../world/item';
import type { Mob } from '../world/mob';
import type { Player } from '../world/player';
import type { Room } from '../world/world';
import { gainXp } from './advance';
import { contractView } from './contracts';

/** A quest as the area file describes it, with every reference already written in full ("area:id"). */
export interface Quest {
  key: string;
  def: QuestDef;
  giver: string;
  after?: string;
  steps: Array<{ def: QuestDef['steps'][number]; goal: Goal; gives: string[] }>;
  rewardItems: string[];
  /** The area it belongs to, when that is a place nobody goes back to. */
  onlyIn?: string;
}

type Goal =
  | { kind: 'talk'; mob: string }
  | { kind: 'kill'; mob: string; count: number }
  | { kind: 'deliver'; object: string; count: number; to: string }
  | { kind: 'visit'; room: string }
  | { kind: 'dig'; room: string; finds: string };

const cache = new WeakMap<GameData, Map<string, Quest>>();

/** Every quest of the game, by its key. Built once for each load of the data files. */
export function quests(game: Game): Map<string, Quest> {
  let all = cache.get(game.data);
  if (all) return all;
  all = new Map();
  for (const area of game.data.areas) {
    const full = (r: string): string => (r.includes(':') ? r : `${area.id}:${r}`);
    for (const [id, def] of Object.entries(area.quests)) {
      all.set(`${area.id}:${id}`, {
        key: `${area.id}:${id}`,
        def,
        giver: full(def.giver),
        ...(def.after ? { after: full(def.after) } : {}),
        steps: def.steps.map((step) => {
          const g = step.goal;
          const goal: Goal =
            'talk' in g
              ? { kind: 'talk', mob: full(g.talk) }
              : 'kill' in g
                ? { kind: 'kill', mob: full(g.kill), count: g.count }
                : 'deliver' in g
                  ? { kind: 'deliver', object: full(g.deliver), count: g.count, to: full(g.to) }
                  : 'dig' in g
                    ? { kind: 'dig', room: full(g.dig), finds: full(g.finds) }
                    : { kind: 'visit', room: full(g.visit) };
          return { def: step, goal, gives: step.gives.map(full) };
        }),
        rewardItems: def.reward.items.map(full),
        ...(area.once ? { onlyIn: area.id } : {}),
      });
    }
  }
  cache.set(game.data, all);
  return all;
}

const clean = (s: string): string => s.replace(/\s+/g, ' ').trim();

/** The quests `p` is on, newest first, each with the step it is at. Quests whose definition is gone are skipped. */
export function active(game: Game, p: Player): Array<{ quest: Quest; state: QuestState; step: Quest['steps'][number] }> {
  const all = quests(game);
  const out: Array<{ quest: Quest; state: QuestState; step: Quest['steps'][number] }> = [];
  for (const [key, state] of Object.entries(p.data.quests)) {
    const quest = all.get(key);
    const step = quest?.steps[state.step];
    if (quest && step && !state.done) out.push({ quest, state, step });
  }
  return out.reverse();
}

/** The quests this creature can offer `p` right now. */
export function offers(game: Game, p: Player, mobKey: string): Quest[] {
  const out: Quest[] = [];
  for (const quest of quests(game).values()) {
    if (quest.giver !== mobKey || p.data.quests[quest.key]) continue;
    if (p.level < quest.def.level) continue;
    if (quest.after && !p.data.quests[quest.after]?.done) continue;
    out.push(quest);
  }
  // The one nearest the character's level first, whatever the file it was written in: a veteran is not sent after frogs before the king.
  return out.sort((a, b) => b.def.level - a.def.level);
}

function carried(p: Player, objectKey: string): number {
  return p.inventory.filter((i) => i.key === objectKey).length;
}

/** How far a counted step is: "2/5". */
function progress(p: Player, state: QuestState, goal: Goal): string | undefined {
  if (goal.kind === 'kill' && goal.count > 1) return `${Math.min(state.n, goal.count)}/${goal.count}`;
  if (goal.kind === 'deliver' && goal.count > 1) return `${Math.min(carried(p, goal.object), goal.count)}/${goal.count}`;
  return undefined;
}

export function questsView(game: Game, p: Player): QuestsMsg {
  return {
    t: 'quests',
    list: [
      ...active(game, p).map(({ quest, state, step }): QuestView => {
        const count = progress(p, state, step.goal);
        return { id: quest.key, name: quest.def.name, step: clean(step.def.text), ...(count ? { progress: count } : {}) };
      }),
      ...[contractView(game, p)].filter((v): v is QuestView => v !== undefined),
    ],
  };
}

/** What a creature has for `p`: the next move of a quest under way, or a quest to offer. */
export function questMark(game: Game, p: Player, mobKey: string): 'offer' | 'step' | undefined {
  for (const { step } of active(game, p)) {
    if ((step.goal.kind === 'talk' && step.goal.mob === mobKey) || (step.goal.kind === 'deliver' && step.goal.to === mobKey)) return 'step';
  }
  return offers(game, p, mobKey).length ? 'offer' : undefined;
}

function hand(game: Game, p: Player, keys: string[]): void {
  for (const key of keys) {
    const item = game.world.makeItem(key);
    if (!item) continue;
    p.inventory.push(item);
    p.line('item', `Você recebe ${item.name}.`);
  }
}

function changed(game: Game, p: Player): void {
  p.dirty = true;
  p.questsDirty = true;
  // The marks over the heads of the people involved change with it.
  if (!p.gone) {
    game.world.refreshRoomFor(p);
    p.send(game.world.mapView(p));
  }
}

/** The giver makes the offer. Returns false when it has none for `p`. */
export function offer(game: Game, p: Player, mob: Mob): boolean {
  const list = offers(game, p, mob.key);
  // Whoever hears an offer and talks again, without taking it, hears the next one.
  const quest = list[(list.findIndex((q) => q.key === p.offered) + 1) % Math.max(1, list.length)];
  if (!quest) return false;
  p.offered = quest.key;
  p.line('npc', `${mob.Name} diz: '${clean(quest.def.intro)}'`);
  p.line('quest', `Missão oferecida: ${quest.def.name}. Para aceitar: ACEITAR.`, [{ cmd: 'aceitar', label: 'Aceitar a missão' }]);
  if (list.length > 1) p.line('system', `(${mob.Name} tem mais serviço para você. FALAR ${mob.handle.toUpperCase()} de novo para ouvir outro.)`);
  return true;
}

export function accept(game: Game, p: Player, quest: Quest): void {
  p.data.quests[quest.key] = { step: 0, n: 0 };
  p.offered = null;
  const first = quest.steps[0]!;
  p.line('title', `Missão aceita: ${quest.def.name}`);
  p.line('quest', clean(first.def.text));
  hand(game, p, first.gives);
  p.line('system', 'MISSOES mostra o seu diário.');
  changed(game, p);
}

/** A step is done: on to the next one, or to the reward. */
function advance(game: Game, p: Player, quest: Quest, state: QuestState, speaker?: Mob): void {
  const done = quest.steps[state.step]!.def.done;
  if (done) p.line(speaker ? 'npc' : 'quest', speaker ? `${speaker.Name} diz: '${clean(done)}'` : clean(done));
  state.step++;
  state.n = 0;
  const next = quest.steps[state.step];
  if (next) {
    hand(game, p, next.gives);
    // What was killed before its turn came already counts.
    const goal = next.goal;
    const early = goal.kind === 'kill' ? (state.ahead?.[goal.mob] ?? 0) : 0;
    if (goal.kind === 'kill' && early) {
      delete state.ahead![goal.mob];
      if (!Object.keys(state.ahead!).length) delete state.ahead;
      state.n = Math.min(early, goal.count);
      if (state.n >= goal.count) return advance(game, p, quest, state);
    }
    p.line('quest', `[${quest.def.name}] ${clean(next.def.text)}${goal.kind === 'kill' && state.n ? ` (${state.n} de ${goal.count})` : ''}`);
    return changed(game, p);
  }
  state.done = true;
  delete state.ahead;
  const r = quest.def.reward;
  p.line('title', `Missão cumprida: ${quest.def.name}!`);
  if (r.gold) {
    p.data.gold += r.gold;
    p.vitalsDirty = true;
    p.line('item', `Você recebe ${r.gold} de ouro.`);
  }
  hand(game, p, quest.rewardItems);
  if (r.practices) {
    p.data.practices += r.practices;
    p.line('good', r.practices === 1 ? 'Você ganha 1 prática.' : `Você ganha ${r.practices} práticas.`);
  }
  if (r.xp) gainXp(game, p, r.xp);
  changed(game, p);
  // What this one opens: the same giver may have the next link of the chain ready.
  if (!p.gone && speaker && speaker.room === p.room && offers(game, p, speaker.key).length) offer(game, p, speaker);
}

/**
 * `p` talks to a creature. If a quest under way wants that, the quest moves; if the creature has one to offer,
 * it offers. Returns true when the conversation was about a quest, so that the usual small talk is skipped.
 */
export function onTalk(game: Game, p: Player, mob: Mob): boolean {
  for (const { quest, state, step } of active(game, p)) {
    const goal = step.goal;
    if (goal.kind === 'talk' && goal.mob === mob.key) {
      advance(game, p, quest, state, mob);
      return true;
    }
    if (goal.kind !== 'deliver' || goal.to !== mob.key) continue;
    const have = carried(p, goal.object);
    const sample = game.world.objects.get(goal.object);
    if (have < goal.count) {
      const what = sample?.name ?? 'o que foi pedido';
      p.line('npc', `${mob.Name} diz: '${goal.count > 1 ? `Ainda falta: você trouxe ${have} de ${goal.count}.` : `Ainda não vejo ${what} com você.`}'`);
      p.line('quest', `[${quest.def.name}] ${clean(step.def.text)}`);
      return true;
    }
    let left = goal.count;
    p.inventory = p.inventory.filter((i) => i.key !== goal.object || left-- <= 0);
    p.line('item', goal.count > 1 ? `Você entrega ${goal.count} × ${sample?.name ?? 'o pedido'} a ${mob.name}.` : `Você entrega ${sample?.name ?? 'o pedido'} a ${mob.name}.`);
    advance(game, p, quest, state, mob);
    return true;
  }
  return offer(game, p, mob);
}

/** A creature died at the hands of these characters, all in the room. */
export function onKill(game: Game, sharers: Player[], mob: Mob): void {
  for (const p of sharers) {
    if (p.gone) continue;
    for (const { quest, state, step } of active(game, p)) {
      const goal = step.goal;
      if (goal.kind !== 'kill' || goal.mob !== mob.key) {
        // A creature that a later step asks for: the kill is kept for when that step comes.
        const later = quest.steps.slice(state.step + 1).find((s) => s.goal.kind === 'kill' && s.goal.mob === mob.key)?.goal;
        if (later?.kind === 'kill' && (state.ahead?.[mob.key] ?? 0) < later.count) {
          state.ahead = { ...state.ahead, [mob.key]: (state.ahead?.[mob.key] ?? 0) + 1 };
          p.dirty = true;
        }
        continue;
      }
      state.n++;
      p.dirty = true;
      p.questsDirty = true;
      if (state.n >= goal.count) advance(game, p, quest, state);
      else p.line('quest', `[${quest.def.name}] ${state.n} de ${goal.count}.`);
    }
  }
}

/** `p` set foot in a room. */
export function onEnter(game: Game, p: Player, room: Room): void {
  if (!p.data.quests) return;
  // What was left undone in a place nobody goes back to leaves the diary.
  for (const { quest } of active(game, p)) {
    if (!quest.onlyIn || quest.onlyIn === room.areaId) continue;
    delete p.data.quests[quest.key];
    p.line('system', `A missão "${quest.def.name}" ficou para trás e saiu do seu diário.`);
    changed(game, p);
  }
  for (const { quest, state, step } of active(game, p)) {
    if (step.goal.kind === 'visit' && step.goal.room === room.id) advance(game, p, quest, state);
  }
}

/**
 * `p` dug where it stands. When a quest under way has something in this ground for it, returns the object
 * and what moves the quest on once the object is in hand. The find is the character's alone: the room keeps nothing.
 */
export function onDig(game: Game, p: Player): { item: Item; done: () => void } | null {
  for (const { quest, state, step } of active(game, p)) {
    const goal = step.goal;
    if (goal.kind !== 'dig' || goal.room !== p.room.id) continue;
    const item = game.world.makeItem(goal.finds);
    if (item) return { item, done: () => advance(game, p, quest, state) };
  }
  return null;
}
