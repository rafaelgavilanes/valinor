import type { Direction } from '@aurinor/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { DIR_TEXT, normalize } from '../src/text/pt';
import type { Player } from '../src/world/player';
import type { Room } from '../src/world/world';
import { clock, makeGame, TestClient } from './helpers';

beforeEach(() => clock.install());

const REFUSED = /^(Hã\?|Você não vê isso aqui|Não há ninguém assim|Você não pode ir nessa direção)/;

/**
 * Walks the whole world with the commands a player types, from the gate of the school to the last room, through
 * every exit of every room, and tries everything each room offers: what can be looked at, touched and talked to.
 */
async function walk() {
  const made = makeGame({}, null);
  const { game } = made;
  // The point is the ways, not the fights.
  for (const area of game.data.areas) for (const mob of Object.values(area.mobs)) mob.flags = mob.flags.filter((f) => f !== 'aggressive' && f !== 'wander');
  const c = new TestClient(made.gateway, game);
  await c.create('ana@example.com', 'Ana');
  const p: Player = game.world.findPlayer('Ana')!;
  p.rec.level = 15;
  p.equipment.light = game.world.makeItem('valdoren:oil-lamp')!;
  p.data.inn = 100_000;

  const problems: string[] = [];
  const seen = new Set<string>();
  const crossed = new Set<string>();

  const say = async (text: string): Promise<string[]> => {
    Object.assign(p.data, { hp: p.maxHp, move: 500, hunger: 48, thirst: 48, position: 'standing' });
    c.clear();
    await c.cmd(text);
    return c.text();
  };

  const visit = async (room: Room): Promise<void> => {
    seen.add(room.id);
    const bad = (what: string): void => void problems.push(`${room.id}: ${what}`);
    await say('olhar');
    if (c.last('room')?.id !== room.id && !c.text().includes(room.name)) bad('OLHAR não mostra a sala');
    for (const extra of room.def.extras) for (const word of extra.keywords) if (REFUSED.test((await say(`olhar ${word}`))[0] ?? '')) bad(`OLHAR ${word} não acha nada`);
    for (const prop of room.def.scene?.props ?? []) if (prop.tap && REFUSED.test((await say(prop.tap))[0] ?? '')) bad(`tocar em ${prop.piece} (${prop.tap}) não acha nada`);
    for (const mob of [...room.mobs]) {
      if (REFUSED.test((await say(`olhar ${mob.handle}`))[0] ?? '')) bad(`OLHAR ${mob.handle} não acha ninguém`);
      if (mob.isNpc && mob.def.talk.length) {
        for (let i = 0; i < mob.def.talk.length; i++) if (REFUSED.test((await say(`falar ${mob.handle}`))[0] ?? 'Hã?')) bad(`FALAR ${mob.handle} não responde`);
      }
      for (const word of mob.def.keywords) if (REFUSED.test((await say(`olhar ${word}`))[0] ?? '')) bad(`${mob.key} não atende por "${word}"`);
    }
    // What the description writes in capitals is something to look at, or a command.
    for (const [word] of room.def.desc.matchAll(/(?<![\p{L}])\p{Lu}{3,}(?![\p{L}])/gu)) {
      const key = normalize(word);
      if (key === 'aqui' || room.def.extras.some((e) => e.keywords.includes(key))) continue;
      if ((await say(`ajuda ${key}`)).some((l) => /^Não há ajuda/.test(l)) && REFUSED.test((await say(`olhar ${key}`))[0] ?? '')) bad(`"${word}" está em destaque e não é nada`);
    }
    // Every way out is told in the text, and the text tells of no way that is not there.
    const text = normalize(room.def.desc);
    for (const dir of ['north', 'south', 'east', 'west'] as const) {
      const exit = room.exits[dir];
      if (exit && !exit.hidden && !new RegExp(`\\b${normalize(DIR_TEXT[dir].name)}\\b`).test(text)) bad(`a saída ${DIR_TEXT[dir].name} não aparece no texto`);
    }
  };

  /** Shortest list of ways from where the character stands to a room with something still to cross. */
  const next = (): Direction[] | undefined => {
    const from = new Map<string, Direction[]>([[p.room.id, []]]);
    const queue = [p.room.id];
    while (queue.length) {
      const id = queue.shift()!;
      const room = game.world.rooms.get(id)!;
      const exits = (Object.entries(room.exits) as Array<[Direction, NonNullable<Room['exits'][Direction]>]>).filter(([, e]) => e);
      const open = exits.find(([dir, e]) => !crossed.has(`${id}:${dir}`) && !e.oneWay && !e.home) ?? exits.find(([dir]) => !crossed.has(`${id}:${dir}`));
      if (open) return [...from.get(id)!, open[0]];
      for (const [dir, e] of exits) if (!from.has(e.to) && !e.oneWay) { from.set(e.to, [...from.get(id)!, dir]); queue.push(e.to); }
    }
    return undefined;
  };

  const roam = async (): Promise<void> => {
    if (!seen.has(p.room.id)) await visit(p.room);
    for (let way = next(); way; way = next()) {
      // A way with no return waits until everything on this side is done.
      if (way.length === 1) {
        const exit = p.room.exits[way[0]!]!;
        if (exit.oneWay || exit.home) {
          const rest = [...game.world.rooms.values()].filter((r) => r.areaId === p.room.areaId && !seen.has(r.id));
          if (rest.length && p.room.areaId === 'school') problems.push(`sai da escola sem ver ${rest.map((r) => r.id).join(', ')}`);
        }
      }
      for (const dir of way) {
        const from = p.room;
        const exit = from.exits[dir]!;
        exit.closed = false;
        exit.locked = false;
        let said = await say(DIR_TEXT[dir].name);
        if (exit.warn && p.room === from) said = await say(DIR_TEXT[dir].name);
        crossed.add(`${from.id}:${dir}`);
        if (p.room.id !== exit.to) {
          problems.push(`${from.id}: ir para ${DIR_TEXT[dir].name} deu em ${p.room.id}, e não em ${exit.to} (${said[0]})`);
          return;
        }
        if (!seen.has(p.room.id)) await visit(p.room);
      }
    }
  };
  await roam();
  // Touching the crystal of the guard post chose it to wake in; the way of the dead is walked to the temple.
  delete p.data.home;
  game.world.place(p, game.world.rooms.get(game.data.tables.death.path)!);
  await roam();
  return { game, seen, crossed, problems };
}

describe('every path of the world', () => {
  it('can be walked with the arrows, room by room, and everything the rooms offer answers', async () => {
    const { game, seen, crossed, problems } = await walk();
    expect(problems).toEqual([]);
    const rooms = [...game.world.rooms.values()];
    expect(rooms.filter((r) => !seen.has(r.id)).map((r) => r.id)).toEqual([]);
    expect(rooms.flatMap((r) => Object.keys(r.exits).map((d) => `${r.id}:${d}`)).filter((w) => !crossed.has(w))).toEqual([]);
  }, 120_000);
});
