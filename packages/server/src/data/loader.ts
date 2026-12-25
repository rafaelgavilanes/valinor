import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { DIRECTIONS, EXIT_SPOTS, PASSABLE_PIECES, PLAYER_SPOT } from '@aurinor/shared';
import { parse } from 'yaml';
import type { ZodType } from 'zod';
import { DIR_TEXT, OPPOSITE, normalize } from '../text/pt';
import { subjectOf, subjectsTaught, weaponTypeOf } from '../engine/rules';
import { layoutArea } from '../world/layout';
import { exitTarget, roomRef } from './refs';
import { areaSchema, classesSchema, helpSchema, racesSchema, skillsSchema, socialsSchema, SUBJECTS, tablesSchema, WEAPON_TYPES, type AreaDef, type GameData, type ObjectDef } from './schema';

export interface Problem {
  level: 'error' | 'warning';
  where: string;
  message: string;
}

export class DataError extends Error {
  constructor(public problems: Problem[]) {
    super(problems.map((p) => `${p.where}: ${p.message}`).join('\n'));
  }
}

function readYaml<T>(file: string, schema: ZodType<T>, problems: Problem[]): T | null {
  let raw: unknown;
  try {
    raw = parse(readFileSync(file, 'utf8'));
  } catch (err) {
    problems.push({ level: 'error', where: path.basename(file), message: `não consegui ler: ${(err as Error).message}` });
    return null;
  }
  const result = schema.safeParse(raw);
  if (!result.success) {
    for (const issue of result.error.issues) {
      problems.push({ level: 'error', where: `${path.basename(file)} › ${issue.path.join('.') || '(raiz)'}`, message: issue.message });
    }
    return null;
  }
  return result.data;
}

/** Cross-reference checks that a schema cannot express. */
export function validateData(data: GameData): Problem[] {
  const problems: Problem[] = [];
  const rooms = new Map<string, { area: AreaDef; exits: AreaDef['rooms'][string]['exits']; scene: AreaDef['rooms'][string]['scene'] }>();
  const areaIds = new Set<string>();

  for (const area of data.areas) {
    if (areaIds.has(area.id)) problems.push({ level: 'error', where: area.id, message: 'há duas áreas com este id' });
    areaIds.add(area.id);
    for (const [local, room] of Object.entries(area.rooms)) {
      rooms.set(`${area.id}:${local}`, { area, exits: room.exits, scene: room.scene });
      if (!room.scene) problems.push({ level: 'error', where: `${area.id}:${local}`, message: 'sala sem cena' });
    }
  }

  const doorKeys: Array<{ where: string; key: string }> = [];
  for (const [id, room] of rooms) {
    for (const dir of DIRECTIONS) {
      const ref = exitTarget(room.exits[dir]);
      if (!ref) continue;
      const target = roomRef(room.area.id, ref);
      const dest = rooms.get(target);
      if (!dest) {
        problems.push({ level: 'error', where: id, message: `a saída ${dir} leva a "${target}", que não existe` });
        continue;
      }
      const back = exitTarget(dest.exits[OPPOSITE[dir]]);
      const oneWay = typeof room.exits[dir] === 'object' && (room.exits[dir].oneWay || room.exits[dir].home);
      if (!oneWay && (!back || roomRef(dest.area.id, back) !== id)) {
        problems.push({ level: 'warning', where: id, message: `a saída ${dir} leva a "${target}", mas de lá não há volta por ${OPPOSITE[dir]}` });
      }
      const exit = room.exits[dir];
      if (typeof exit !== 'object') continue;
      if ((exit.locked || exit.key) && !exit.door) problems.push({ level: 'error', where: id, message: `a saída ${dir} tem fechadura ou chave, mas não tem porta (door: true)` });
      if (exit.key) doorKeys.push({ where: id, key: roomRef(room.area.id, exit.key) });
      const other = dest.exits[OPPOSITE[dir]];
      if (exit.door && back && roomRef(dest.area.id, back) === id && !(typeof other === 'object' && other.door)) {
        problems.push({ level: 'warning', where: id, message: `a saída ${dir} tem porta, mas o outro lado ("${target}") não tem: a porta só fecha de um lado` });
      }
    }
  }

  // A piece standing on an exit marker hides it; one on the player's spot hides the player.
  for (const [id, room] of rooms) {
    for (const prop of room.scene?.props ?? []) {
      if (PASSABLE_PIECES.includes(prop.piece)) continue;
      const reach = 0.8 * (prop.scale ?? 1);
      const near = (spot: readonly [number, number]): boolean => Math.hypot(prop.at[0] - spot[0], prop.at[1] - spot[1]) < reach;
      for (const dir of DIRECTIONS) {
        if (room.exits[dir] && near(EXIT_SPOTS[dir])) {
          problems.push({ level: 'warning', where: id, message: `a peça "${prop.piece}" em [${prop.at.join(', ')}] fica em cima da seta da saída ${DIR_TEXT[dir].name}` });
        }
      }
      if (near(PLAYER_SPOT)) {
        problems.push({ level: 'warning', where: id, message: `a peça "${prop.piece}" em [${prop.at.join(', ')}] fica em cima do lugar do jogador, no meio da sala` });
      }
    }
  }

  // Two rooms of an area that would be drawn the same: same scenery, same surfaces, same pieces.
  for (const area of data.areas) {
    const seen = new Map<string, string>();
    for (const [local, room] of Object.entries(area.rooms)) {
      const s = room.scene;
      if (!s) continue;
      const pieces = (s.props ?? []).map((p) => p.piece).sort().join(',');
      const look = [s.kind, s.floor, s.walls, s.rim, s.trees, s.mood, s.tint, pieces].map((v) => v ?? '').join('|');
      const twin = seen.get(look);
      if (twin) problems.push({ level: 'warning', where: `${area.id}:${local}`, message: `a cena é igual à da sala "${twin}": mude o cenário, o chão, a borda, a hora ou as peças` });
      else seen.set(look, local);
    }
  }

  const objects = new Map<string, ObjectDef>();
  for (const area of data.areas) for (const [id, def] of Object.entries(area.objects)) objects.set(`${area.id}:${id}`, def);
  const objectRef = (areaId: string, ref: string): string => (ref.includes(':') ? ref : `${areaId}:${ref}`);

  for (const [key, def] of objects) {
    const where = key.replace(':', ' › objects.');
    const need = (ok: boolean, message: string): void => {
      if (!ok) problems.push({ level: 'error', where, message });
    };
    switch (def.type) {
      case 'weapon':
        need(def.weapon !== undefined && def.wear === 'wield', 'arma precisa de `weapon` (o dado) e de `wear: wield`');
        break;
      case 'armor':
        need(def.wear !== undefined && def.wear !== 'wield' && def.wear !== 'light', 'armadura precisa de `wear` com o lugar do corpo');
        break;
      case 'light':
        need(def.wear === 'light', 'luz precisa de `wear: light`');
        break;
      case 'container':
        need(def.capacity !== undefined, 'recipiente precisa de `capacity`');
        break;
      case 'food':
        need(def.fill !== undefined, 'comida precisa de `fill`');
        break;
      case 'drink':
        need(def.sips !== undefined, 'bebida precisa de `sips`');
        break;
      case 'potion':
      case 'scroll':
        need(def.use !== undefined && Object.keys(def.use).length > 0, 'poção e pergaminho precisam de `use` com pelo menos um efeito');
        break;
      default:
    }
    if (def.weapon && def.wear !== 'wield') problems.push({ level: 'error', where, message: 'só o que se empunha (`wear: wield`) leva `weapon`' });
    for (const cls of def.notFor) if (!data.classes[cls]) problems.push({ level: 'error', where, message: `a classe "${cls}" em notFor não existe` });
  }

  for (const area of data.areas) {
    const placedMobs = new Set<string>();
    const used = new Set<string>();
    area.resets.forEach((reset, i) => {
      const where = `${area.id} › resets[${i}]`;
      if (!area.rooms[reset.room]) problems.push({ level: 'error', where, message: `a sala "${reset.room}" não existe nesta área` });
      if ('object' in reset) {
        used.add(`${area.id}:${reset.object}`);
        if (!area.objects[reset.object]) problems.push({ level: 'error', where, message: `o objeto "${reset.object}" não existe nesta área` });
        return;
      }
      placedMobs.add(reset.mob);
      const mob = area.mobs[reset.mob];
      if (!mob) problems.push({ level: 'error', where, message: `a criatura "${reset.mob}" não existe nesta área` });
      else if (!mob.flags.includes('npc') && area.rooms[reset.room]?.safe) {
        problems.push({ level: 'warning', where, message: `"${reset.mob}" pode ser atacada, mas nasce numa sala onde ninguém luta (safe)` });
      }
    });
    // What the trades take from a room or turn an object into has to exist.
    for (const [id, room] of Object.entries(area.rooms)) {
      for (const [field, refs] of [['fish', room.fish], ['ore', room.ore], ['buried', room.buried]] as const) {
        for (const r of refs ?? []) {
          used.add(objectRef(area.id, r));
          if (!objects.has(objectRef(area.id, r))) problems.push({ level: 'error', where: `${area.id} › rooms.${id}`, message: `o objeto "${r}" de \`${field}\` não existe` });
        }
      }
      if (room.buried && room.safe) problems.push({ level: 'warning', where: `${area.id} › rooms.${id}`, message: 'tem coisa enterrada, mas ninguém cava numa sala `safe`' });
    }
    for (const [id, obj] of Object.entries(area.objects)) {
      if (!obj.raw) continue;
      const cooked = objects.get(objectRef(area.id, obj.raw));
      used.add(objectRef(area.id, obj.raw));
      if (!cooked) problems.push({ level: 'error', where: `${area.id} › objects.${id}`, message: `o objeto "${obj.raw}", em que ele vira ao cozinhar, não existe` });
      else if (cooked.raw) problems.push({ level: 'error', where: `${area.id} › objects.${id}`, message: `"${obj.raw}" também está cru: cozinhar tem de dar comida pronta` });
      if (obj.type !== 'food') problems.push({ level: 'error', where: `${area.id} › objects.${id}`, message: 'só comida (`type: food`) pode ser crua (`raw`)' });
    }
    for (const [id, mob] of Object.entries(area.mobs)) {
      const where = `${area.id} › mobs.${id}`;
      const called = Object.values(area.mobs).some((m) => m.boss?.summon?.mob === id);
      if (!placedMobs.has(id) && !called) problems.push({ level: 'warning', where, message: 'nenhum reset coloca esta criatura no mundo' });
      if (mob.gives) {
        const key = objectRef(area.id, mob.gives.item);
        used.add(key);
        if (!objects.has(key)) problems.push({ level: 'error', where, message: `o objeto "${mob.gives.item}" que ele dá não existe` });
      }
      for (const entry of mob.loot) {
        const key = objectRef(area.id, entry.item);
        used.add(key);
        if (!objects.has(key)) problems.push({ level: 'error', where, message: `o objeto "${entry.item}" do espólio não existe` });
      }
      if (mob.meat) {
        const key = objectRef(area.id, mob.meat);
        used.add(key);
        if (!objects.has(key)) problems.push({ level: 'error', where, message: `a carne "${mob.meat}" não existe` });
        if (mob.flags.includes('nocorpse')) problems.push({ level: 'warning', where, message: 'tem `meat`, mas não deixa corpo para fatiar' });
      }
      if (mob.gold && mob.gold[0] > mob.gold[1]) problems.push({ level: 'error', where, message: 'em `gold`, o primeiro número é o menor' });
      for (const attack of mob.attacks) {
        for (const e of attack.effects) {
          if (!['damage', 'heal', 'affect', 'daze'].includes(e.type)) problems.push({ level: 'error', where, message: `o golpe "${attack.name}" usa o efeito ${e.type}, que criatura não tem como usar` });
          else if (e.type === 'damage' && (e.weapon || !e.dice)) problems.push({ level: 'error', where, message: `o golpe "${attack.name}" precisa de dano em dados (dice), sem weapon` });
        }
        if (attack.target === 'self' && attack.effects.some((e) => e.type === 'damage' || e.type === 'daze')) problems.push({ level: 'error', where, message: `o golpe "${attack.name}" é sobre a própria criatura e não pode ferir nem derrubar` });
      }
      if (mob.boss?.summon && !area.mobs[mob.boss.summon.mob]) problems.push({ level: 'error', where, message: `o chefe chama "${mob.boss.summon.mob}", que não existe nesta área` });
      if (mob.flags.includes('npc') && (mob.attacks.length || mob.boss)) problems.push({ level: 'warning', where, message: 'tem golpes ou marca de chefe, mas é npc: ninguém luta com ele' });
    }
    area.shops.forEach((shop, i) => {
      const where = `${area.id} › shops[${i}]`;
      if (!area.mobs[shop.keeper]) problems.push({ level: 'error', where, message: `o dono "${shop.keeper}" não existe nesta área` });
      else if (!area.mobs[shop.keeper]!.flags.includes('npc')) problems.push({ level: 'warning', where, message: `o dono "${shop.keeper}" não tem a marca npc: alguém pode matá-lo` });
      for (const ref of shop.sells) {
        const def = objects.get(objectRef(area.id, ref));
        if (!def) problems.push({ level: 'error', where, message: `o objeto "${ref}" à venda não existe` });
        else if (def.value <= 0) problems.push({ level: 'error', where, message: `o objeto "${ref}" está à venda sem preço (value)` });
      }
    });
    for (const [a, b] of layoutArea(area).overlaps) {
      problems.push({ level: 'warning', where: `${area.id}:${b}`, message: `cai no mesmo ponto do mapa que "${a}"; o minimapa vai desenhar uma sobre a outra` });
    }
  }

  for (const { where, key } of doorKeys) {
    const def = objects.get(key);
    if (!def) problems.push({ level: 'error', where, message: `a chave "${key}" da porta não existe` });
    else if (def.type !== 'key') problems.push({ level: 'error', where, message: `"${key}" abre uma porta, mas não é do tipo key` });
  }

  for (const area of data.areas) {
    for (const [id, mob] of Object.entries(area.mobs)) {
      for (const cls of mob.teaches?.classes ?? []) {
        if (!data.classes[cls]) problems.push({ level: 'error', where: `${area.id} › mobs.${id}`, message: `ensina a classe "${cls}", que não existe` });
      }
      if (mob.teaches && !mob.flags.includes('npc')) problems.push({ level: 'warning', where: `${area.id} › mobs.${id}`, message: 'é mestre, mas não tem a marca npc: alguém pode matá-lo' });
    }
  }
  // Whatever a class has to learn, somebody in the world teaches it to the end, and stands somewhere.
  const standing = new Set(data.areas.flatMap((a) => a.resets.flatMap((r) => ('mob' in r ? [`${a.id}:${r.mob}`] : []))));
  const masters = data.areas.flatMap((a) => Object.entries(a.mobs).flatMap(([id, mob]) => (mob.teaches && mob.teaches.upTo === undefined && standing.has(`${a.id}:${id}`) ? [mob] : [])));
  for (const cls of Object.keys(data.classes)) {
    for (const subject of SUBJECTS) {
      if (!Object.values(data.skills).some((def) => def.classes[cls] !== undefined && subjectOf(def) === subject)) continue;
      const who = masters.filter((mob) => subjectsTaught(mob, cls).includes(subject));
      const what = { skill: 'perícias', spell: 'magias', weapon: 'armas', craft: 'ofícios' }[subject];
      if (!who.length) problems.push({ level: 'error', where: 'mestres', message: `ninguém ensina ${what} à classe "${cls}" até o fim (um morador com \`teaches\` sem \`upTo\`, posto numa sala)` });
      if (who.length > 1) problems.push({ level: 'warning', where: 'mestres', message: `${who.length} mestres ensinam ${what} à classe "${cls}": ${who.map((m) => m.name).join(', ')}` });
    }
  }

  // Quests: everybody and everything a quest names exists, and a chain does not wait for itself.
  const mobs = new Set<string>();
  const questIds = new Set<string>();
  /** Creatures some reset puts in the world, and objects a character can come by: loot, a shop shelf, the floor. */
  const alive = new Set<string>();
  const findable = new Set<string>();
  for (const area of data.areas) {
    for (const id of Object.keys(area.mobs)) mobs.add(`${area.id}:${id}`);
    for (const id of Object.keys(area.quests)) questIds.add(`${area.id}:${id}`);
    for (const reset of area.resets) {
      if ('object' in reset) findable.add(`${area.id}:${reset.object}`);
      else {
        alive.add(`${area.id}:${reset.mob}`);
        for (const entry of area.mobs[reset.mob]?.loot ?? []) findable.add(objectRef(area.id, entry.item));
        const gift = area.mobs[reset.mob]?.gives;
        if (gift) findable.add(objectRef(area.id, gift.item));
      }
    }
    for (const shop of area.shops) for (const r of shop.sells) findable.add(objectRef(area.id, r));
    for (const room of Object.values(area.rooms)) for (const r of [...(room.fish ?? []), ...(room.ore ?? []), ...(room.buried ?? [])]) findable.add(objectRef(area.id, r));
    for (const reset of area.resets) {
      const meat = 'mob' in reset ? area.mobs[reset.mob]?.meat : undefined;
      if (meat) findable.add(objectRef(area.id, meat));
    }
  }
  // Cooking makes findable what the raw thing turns into.
  for (const [key, def] of objects) if (def.raw && findable.has(key)) findable.add(objectRef(key.split(':')[0]!, def.raw));
  for (const area of data.areas) {
    for (const [id, quest] of Object.entries(area.quests)) {
      const where = `${area.id} › quests.${id}`;
      const full = (r: string): string => (r.includes(':') ? r : `${area.id}:${r}`);
      const needMob = (r: string, what: string): void => {
        if (!mobs.has(full(r))) problems.push({ level: 'error', where, message: `${what} "${r}" não existe` });
        else if (!alive.has(full(r))) problems.push({ level: 'error', where, message: `${what} "${r}" não nasce em sala nenhuma: a missão não tem como andar` });
      };
      const handed = new Set<string>();
      const needObject = (r: string, what: string): void => {
        if (!objects.has(full(r))) problems.push({ level: 'error', where, message: `${what} "${r}" não existe` });
      };
      needMob(quest.giver, 'quem dá a missão,');
      if (quest.after && !questIds.has(full(quest.after))) problems.push({ level: 'error', where, message: `a missão anterior "${quest.after}" não existe` });
      if (quest.after && full(quest.after) === `${area.id}:${id}`) problems.push({ level: 'error', where, message: 'a missão espera por ela mesma' });
      quest.steps.forEach((step, i) => {
        const goal = step.goal;
        if ('talk' in goal) needMob(goal.talk, `no passo ${i + 1}, a criatura`);
        else if ('kill' in goal) needMob(goal.kill, `no passo ${i + 1}, a criatura`);
        else if ('deliver' in goal) {
          for (const r of step.gives) handed.add(full(r));
          needObject(goal.deliver, `no passo ${i + 1}, o objeto`);
          needMob(goal.to, `no passo ${i + 1}, quem recebe,`);
          if (objects.has(full(goal.deliver)) && !handed.has(full(goal.deliver)) && !findable.has(full(goal.deliver))) {
            problems.push({ level: 'error', where, message: `no passo ${i + 1}, o objeto "${goal.deliver}" não vem de lugar nenhum: ninguém o entrega, larga ou vende` });
          }
        } else if ('dig' in goal) {
          handed.add(full(goal.finds));
          needObject(goal.finds, `no passo ${i + 1}, o objeto enterrado`);
          if (!rooms.has(full(goal.dig))) problems.push({ level: 'error', where, message: `no passo ${i + 1}, a sala "${goal.dig}" não existe` });
          else if (rooms.get(full(goal.dig))!.area.rooms[full(goal.dig).split(':')[1]!]?.safe) problems.push({ level: 'error', where, message: `no passo ${i + 1}, ninguém cava na sala "${goal.dig}": ela é \`safe\`` });
        } else if (!rooms.has(full(goal.visit))) problems.push({ level: 'error', where, message: `no passo ${i + 1}, a sala "${goal.visit}" não existe` });
        for (const r of step.gives) needObject(r, `no passo ${i + 1}, o objeto entregue`);
      });
      for (const r of quest.reward.items) needObject(r, 'o objeto da recompensa');
    }
  }

  // Socials answer to one word each.
  const socialWords = new Map<string, string>();
  for (const [id, social] of Object.entries(data.socials)) {
    for (const word of [id, ...social.aliases].map(normalize)) {
      const other = socialWords.get(word);
      if (other) problems.push({ level: 'error', where: `socials.yaml › ${id}`, message: `a palavra "${word}" já é do social "${other}"` });
      socialWords.set(word, id);
    }
  }

  // Skills: every class a skill names exists, every object a spell creates exists, and no two skills answer to the same word.
  const skillWords = new Map<string, string>();
  const perClass = new Map<string, number>();
  for (const [id, skill] of Object.entries(data.skills)) {
    const where = `skills.yaml › ${id}`;
    for (const cls of Object.keys(skill.classes)) {
      if (!data.classes[cls]) problems.push({ level: 'error', where, message: `a classe "${cls}" não existe` });
      perClass.set(cls, (perClass.get(cls) ?? 0) + 1);
    }
    if (!Object.keys(skill.classes).length) problems.push({ level: 'error', where, message: 'nenhuma classe aprende esta perícia' });
    for (const word of [skill.name, ...skill.aliases].map(normalize)) {
      const other = skillWords.get(word);
      if (other) problems.push({ level: 'error', where, message: `o nome "${word}" já é da perícia "${other}"` });
      skillWords.set(word, id);
    }
    if (skill.kind === 'passive' && !skill.passive && !skill.weapon) problems.push({ level: 'error', where, message: 'perícia passiva sem o campo `passive` nem `weapon`' });
    for (const cls of Object.keys(skill.caps)) if (skill.classes[cls] === undefined) problems.push({ level: 'error', where, message: `tem teto (caps) para a classe "${cls}", que não aprende isto` });
    if (skill.weapon && skill.kind !== 'passive') problems.push({ level: 'error', where, message: 'proficiência em arma tem de ser `kind: passive`' });
    if (skill.kind !== 'passive' && !skill.craft && !skill.effects.length) problems.push({ level: 'error', where, message: 'perícia sem efeito nenhum' });
    if (skill.craft && (skill.kind !== 'skill' || skill.effects.length)) problems.push({ level: 'error', where, message: 'ofício (`craft`) tem de ser `kind: skill`, sem `effects`: o que ele faz está no motor' });
    if (skill.kind === 'spell' && skill.cost.move) problems.push({ level: 'warning', where, message: 'magia que gasta movimento em vez de mana' });
    for (const effect of skill.effects) {
      if (effect.type === 'damage' && [effect.dice, effect.weapon || undefined, effect.power].filter(Boolean).length !== 1) problems.push({ level: 'error', where, message: 'efeito de dano pede um destes, e só um: `dice`, `weapon` ou `power`' });
      if (effect.type === 'unlock' && skill.target !== 'door') problems.push({ level: 'error', where, message: 'o efeito unlock pede target: door' });
      if ((effect.type === 'steal' || effect.type === 'taunt' || effect.type === 'daze') && skill.target !== 'enemy') {
        problems.push({ level: 'error', where, message: `o efeito ${effect.type} pede target: enemy` });
      }
      if (effect.type === 'rescue' && skill.target !== 'friend') problems.push({ level: 'error', where, message: 'o efeito rescue pede target: friend' });
      if (effect.type !== 'create') continue;
      for (const key of effect.items) {
        if (!objects.has(key)) problems.push({ level: 'error', where, message: `o objeto "${key}" não existe (escreva "área:objeto")` });
      }
    }
  }
  for (const cls of Object.keys(data.classes)) {
    if (!perClass.get(cls)) problems.push({ level: 'warning', where: 'skills.yaml', message: `a classe "${cls}" não tem perícia nenhuma` });
  }

  // Every family of weapons is one proficiency, and every weapon belongs to a family.
  for (const type of WEAPON_TYPES) {
    const owners = Object.entries(data.skills).filter(([, def]) => def.weapon === type);
    if (owners.length !== 1) problems.push({ level: 'error', where: 'skills.yaml', message: `a família de armas "${type}" tem de ter exatamente uma proficiência (\`weapon: ${type}\`); tem ${owners.length}` });
  }
  for (const [key, def] of objects) {
    if (def.weapon && !weaponTypeOf(def)) problems.push({ level: 'error', where: key.replace(':', ' › objects.'), message: 'arma sem família: dê `held` de arma (sword, dagger, mace, staff, spear, hammer) ou `weapon.type`' });
  }
  for (const [cls, keys] of Object.entries(data.tables.creation.kit.byClass)) {
    for (const key of keys) {
      const type = objects.get(key) ? weaponTypeOf(objects.get(key)!) : null;
      const skill = type ? Object.values(data.skills).find((def) => def.weapon === type) : undefined;
      if (type && skill && skill.classes[cls] !== 1) problems.push({ level: 'error', where: 'tables.yaml › creation.kit', message: `a classe "${cls}" nasce com "${key}" e não aprende essa família de armas no nível 1` });
    }
  }

  const kit = data.tables.creation.kit;
  for (const key of [...kit.all, ...Object.values(kit.byClass).flat()]) {
    if (!objects.has(key)) problems.push({ level: 'error', where: 'tables.yaml › creation.kit', message: `o objeto "${key}" não existe (escreva "área:objeto")` });
  }
  for (const cls of Object.keys(kit.byClass)) {
    if (!data.classes[cls]) problems.push({ level: 'error', where: 'tables.yaml › creation.kit', message: `a classe "${cls}" não existe` });
  }
  if (!rooms.has(data.tables.death.room)) {
    problems.push({ level: 'error', where: 'tables.yaml › death.room', message: `a sala "${data.tables.death.room}" não existe` });
  }

  if (!rooms.has(data.tables.death.path)) {
    problems.push({ level: 'error', where: 'tables.yaml › death.path', message: `a sala "${data.tables.death.path}" não existe` });
  }
  for (const area of data.areas) {
    if (area.wake && !area.rooms[area.wake]) problems.push({ level: 'error', where: `${area.id} › wake`, message: `a sala "${area.wake}" não existe` });
  }
  // The dead have to get out: some way from the first room of the walk has to end where characters wake.
  const walk = data.tables.death.path.split(':')[0];
  const last = [...rooms].filter(([, r]) => r.area.id === walk && Object.values(r.exits).some((e) => typeof e === 'object' && e.home));
  if (!last.length) problems.push({ level: 'error', where: 'tables.yaml › death.path', message: 'nenhuma saída deste caminho tem `home: true`: quem morre não teria como voltar' });

  const start = data.tables.creation.startRoom;
  if (!rooms.has(start)) {
    problems.push({ level: 'error', where: 'tables.yaml', message: `a sala inicial "${start}" não existe` });
  } else {
    // Whoever starts and whoever dies: between the two, every room has to be reachable.
    const doors = [start, ...(rooms.has(data.tables.death.path) ? [data.tables.death.path] : [])];
    const seen = new Set(doors);
    const queue = [...doors];
    while (queue.length) {
      const id = queue.pop()!;
      const room = rooms.get(id)!;
      for (const dir of DIRECTIONS) {
        const ref = exitTarget(room.exits[dir]);
        const target = ref ? roomRef(room.area.id, ref) : null;
        if (target && rooms.has(target) && !seen.has(target)) {
          seen.add(target);
          queue.push(target);
        }
      }
    }
    for (const id of rooms.keys()) {
      if (!seen.has(id)) problems.push({ level: 'warning', where: id, message: 'não dá para chegar a esta sala a partir da sala inicial' });
    }
  }

  const documented = new Map<string, string>();
  for (const topic of data.help) {
    for (const cmd of topic.commands) {
      const other = documented.get(cmd);
      if (other) problems.push({ level: 'error', where: `help.yaml › ${topic.id}`, message: `o comando "${cmd}" já está no tema "${other}"` });
      documented.set(cmd, topic.id);
    }
  }
  return problems;
}

/** Reads and validates every data file. Throws DataError when any error-level problem is found. */
export function loadGameData(dataDir: string): { data: GameData; warnings: Problem[] } {
  const problems: Problem[] = [];
  const races = readYaml(path.join(dataDir, 'races.yaml'), racesSchema, problems);
  const classes = readYaml(path.join(dataDir, 'classes.yaml'), classesSchema, problems);
  const tables = readYaml(path.join(dataDir, 'tables.yaml'), tablesSchema, problems);
  const help = readYaml(path.join(dataDir, 'help.yaml'), helpSchema, problems);
  const skills = readYaml(path.join(dataDir, 'skills.yaml'), skillsSchema, problems);
  const socials = readYaml(path.join(dataDir, 'socials.yaml'), socialsSchema, problems);

  const areas: AreaDef[] = [];
  const areasDir = path.join(dataDir, 'areas');
  for (const file of readdirSync(areasDir).filter((f) => f.endsWith('.yaml')).sort()) {
    const area = readYaml(path.join(areasDir, file), areaSchema, problems);
    if (!area) continue;
    if (`${area.id}.yaml` !== file) {
      problems.push({ level: 'error', where: file, message: `o id da área ("${area.id}") tem de ser igual ao nome do arquivo` });
    }
    areas.push(area);
  }

  if (!races || !classes || !tables || !help || !skills || !socials) throw new DataError(problems.filter((p) => p.level === 'error'));
  const data: GameData = { races, classes, skills, tables, help, socials, areas };
  problems.push(...validateData(data));
  const errors = problems.filter((p) => p.level === 'error');
  if (errors.length) throw new DataError(errors);
  return { data, warnings: problems.filter((p) => p.level === 'warning') };
}

export { exitTarget, roomRef } from './refs';
