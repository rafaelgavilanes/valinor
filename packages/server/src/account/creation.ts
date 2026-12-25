import type { MenuMsg, MenuOption } from '@aurinor/shared';
import { starterKit, starterSkills } from '../store/migrate';
import { ATTR_NAME, attrUses, signed } from '../engine/numbers';
import { attrBonus } from '../engine/rules';
import { KIND_NAME } from '../engine/strike';
import { ATTRS, type Attr, type Attrs, type CreatureKind, type GameData } from '../data/schema';
import type { CharData } from '../store/types';
import { capitalize, g, kindName, normalize, type Gender } from '../text/pt';

export type Step = 'name' | 'gender' | 'race' | 'class' | 'attrs' | 'confirm';

export interface Creation {
  step: Step;
  name: string;
  gender: Gender;
  race: string;
  cls: string;
  /** Points added to each attribute on top of the base, before the race modifiers. */
  alloc: Attrs;
  error?: string;
}

export interface NewCharacter {
  name: string;
  race: string;
  cls: string;
  data: CharData;
}

export type CreationResult = { kind: 'continue' } | { kind: 'cancel' } | { kind: 'done'; character: NewCharacter };

const SHORT: Record<Attr, string> = { str: 'for', int: 'int', wis: 'sab', dex: 'des', con: 'con' };

/** Names nobody may take: the world's own characters and words that would confuse commands. */
const RESERVED = [
  'admin', 'administrador', 'deus', 'sistema', 'servidor', 'aurinor', 'valdoren',
  'voce', 'ninguem', 'alguem', 'todos', 'tudo', 'voltar', 'cancelar', 'pronto', 'criar', 'novo', 'sim', 'nao', 'recomendado', 'ele', 'ela',
];

export function startCreation(): Creation {
  return { step: 'name', name: '', gender: 'm', race: '', cls: '', alloc: { str: 0, int: 0, wis: 0, dex: 0, con: 0 } };
}

/** Returns the reason a name is not acceptable, or null when it is fine. */
export function nameProblem(raw: string, commandWords: string[]): string | null {
  const name = raw.trim();
  if (!/^\p{Script=Latin}+$/u.test(name)) return 'O nome só pode ter letras, sem espaço nem número.';
  if (name.length < 3 || name.length > 12) return 'O nome precisa ter de 3 a 12 letras.';
  const key = normalize(name);
  if (/(.)\1\1/.test(key)) return 'Esse nome tem letra repetida demais.';
  if (RESERVED.includes(key) || commandWords.includes(key)) return 'Esse nome é reservado. Escolha outro.';
  return null;
}

export function formatName(raw: string): string {
  const name = raw.trim().toLowerCase();
  return capitalize(name);
}

function totalPoints(c: Creation, data: GameData): number {
  return data.tables.creation.points + (data.races[c.race]?.extraPoints ?? 0);
}

function pointsLeft(c: Creation, data: GameData): number {
  return totalPoints(c, data) - ATTRS.reduce((sum, a) => sum + c.alloc[a], 0);
}

export function finalAttrs(c: Creation, data: GameData): Attrs {
  const base = data.tables.creation.baseAttribute;
  const mods = data.races[c.race]?.mods ?? {};
  return Object.fromEntries(ATTRS.map((a) => [a, base + c.alloc[a] + (mods[a] ?? 0)])) as Attrs;
}

/** The class's suggested split, with any extra racial points going to the main attribute and then constitution. */
function suggest(c: Creation, data: GameData): Attrs {
  const cls = data.classes[c.cls]!;
  const cap = data.tables.creation.maxBeforeRace - data.tables.creation.baseAttribute;
  const alloc: Attrs = { str: 0, int: 0, wis: 0, dex: 0, con: 0 };
  for (const a of ATTRS) alloc[a] = Math.min(cap, cls.suggested[a] ?? 0);
  let left = totalPoints(c, data) - ATTRS.reduce((sum, a) => sum + alloc[a], 0);
  const order: Attr[] = [cls.primary, 'con', ...ATTRS];
  for (const a of order) {
    while (left > 0 && alloc[a] < cap) {
      alloc[a]++;
      left--;
    }
  }
  return alloc;
}

function modsText(mods: Partial<Record<Attr, number>>): string {
  const parts = ATTRS.filter((a) => mods[a]).map((a) => `${ATTR_NAME[a]} ${mods[a]! > 0 ? '+' : '−'}${Math.abs(mods[a]!)}`);
  return parts.length ? parts.join(', ') : 'sem ajuste de atributo';
}

/** The kind of creature a race or a class fights best. */
function foeText(data: GameData, foe: CreatureKind): string {
  return `Bate mais forte em ${KIND_NAME[foe]}: dano +${data.tables.foeBonus}%.`;
}

const BACK: MenuOption = { cmd: 'voltar', label: 'Voltar' };

export function creationMenu(c: Creation, data: GameData): MenuMsg {
  const menu = creationStepMenu(c, data);
  return c.error ? { ...menu, error: c.error } : menu;
}

function creationStepMenu(c: Creation, data: GameData): MenuMsg {
  const lines: string[] = [];
  switch (c.step) {
    case 'name':
      return {
        t: 'menu',
        id: 'create-name',
        title: 'Novo personagem',
        lines: [...lines, 'Por qual nome o mundo vai conhecer você?', 'De 3 a 12 letras, sem espaço nem número.'],
        options: [BACK],
        input: { placeholder: 'Nome do personagem', maxLength: 12 },
      };
    case 'gender':
      return {
        t: 'menu',
        id: 'create-gender',
        title: `Sexo de ${c.name}`,
        lines: [...lines, 'Só muda as palavras do texto: Guerreiro ou Guerreira, cansado ou cansada. Não muda nenhuma regra.'],
        options: [{ cmd: 'masculino', label: 'Masculino' }, { cmd: 'feminino', label: 'Feminino' }, BACK],
      };
    case 'race':
      return {
        t: 'menu',
        id: 'create-race',
        title: `A raça de ${c.name}`,
        lines: [...lines, 'Qualquer raça pode seguir qualquer classe.'],
        options: [
          ...Object.entries(data.races).map(([id, r]) => ({ cmd: id, label: kindName(r, c.gender), hint: `${r.desc} ${capitalize(modsText(r.mods))}. ${r.perk} ${foeText(data, r.foe)}` })),
          BACK,
        ],
      };
    case 'class':
      return {
        t: 'menu',
        id: 'create-class',
        title: `A classe de ${c.name}`,
        lines,
        options: [
          ...Object.entries(data.classes).map(([id, k]) => ({ cmd: id, label: kindName(k, c.gender), hint: `${capitalize(k.role)}. ${k.desc} Atributo principal: ${ATTR_NAME[k.primary]}. ${foeText(data, k.foe)}` })),
          BACK,
        ],
      };
    case 'attrs': {
      const left = pointsLeft(c, data);
      const attrs = finalAttrs(c, data);
      const { maxBeforeRace, minAttribute, baseAttribute } = data.tables.creation;
      return {
        t: 'menu',
        id: 'create-attrs',
        title: 'Atributos',
        lines: [
          ...lines,
          left > 0 ? `Pontos para distribuir: ${left}.` : left === 0 ? 'Todos os pontos foram distribuídos.' : `Você passou ${-left} ponto(s) do limite. Tire de algum atributo.`,
          // One line each: the value, the bonus it is worth and what the bonus goes into for this class.
          ...ATTRS.map((a) => `${SHORT[a].toUpperCase()} · ${ATTR_NAME[a]} ${attrs[a]} (${signed(attrBonus(attrs[a]))}): ${attrUses(data, c.cls, a).slice(0, 2).join(', ')}.${data.classes[c.cls]?.primary === a ? ' É o principal da classe.' : ''}`),
          'O que conta é o bônus entre parênteses: +1 a cada 2 pontos acima de 10. Ele vem no 12, no 14, no 16; valor ímpar rende o mesmo que o par de baixo.',
          'Os valores já incluem o ajuste da raça. Cada atributo vai de 8 a 17 antes desse ajuste.',
        ],
        options: [
          { cmd: 'recomendado', label: 'Usar o recomendado', hint: `Uma boa distribuição para ${g(c.gender, 'um', 'uma')} ${kindName(data.classes[c.cls], c.gender)}.`, primary: left > 0 },
          ...ATTRS.map((a) => ({ cmd: `+${SHORT[a]}`, label: `${SHORT[a].toUpperCase()} +`, disabled: left <= 0 || baseAttribute + c.alloc[a] >= maxBeforeRace })),
          ...ATTRS.map((a) => ({ cmd: `-${SHORT[a]}`, label: `${SHORT[a].toUpperCase()} −`, disabled: baseAttribute + c.alloc[a] <= minAttribute })),
          { cmd: 'pronto', label: 'Pronto', disabled: left !== 0, primary: left === 0 },
          BACK,
        ],
      };
    }
    case 'confirm': {
      const attrs = finalAttrs(c, data);
      return {
        t: 'menu',
        id: 'create-confirm',
        title: `${c.name}, ${kindName(data.races[c.race], c.gender)} ${kindName(data.classes[c.cls], c.gender)}`,
        lines: [...lines, ATTRS.map((a) => `${ATTR_NAME[a]} ${attrs[a]}`).join(' · '), 'O nome, a raça e a classe não mudam depois.'],
        options: [{ cmd: 'criar', label: `Criar ${c.name}`, primary: true }, BACK],
      };
    }
  }
}

function pick<T>(table: Record<string, T & { name: string; nameF: string }>, input: string): string | null {
  // "meio elfo", "meio-elfo" and "meioelfo" are the same answer.
  const plain = (s: string): string => normalize(s).replace(/[\s-]+/g, '');
  const q = plain(input);
  if (!q) return null;
  const names = (id: string): string[] => [plain(table[id]!.name), plain(table[id]!.nameF)];
  return Object.keys(table).find((id) => plain(id) === q || names(id).includes(q)) ?? Object.keys(table).find((id) => names(id).some((n) => n.startsWith(q))) ?? null;
}

const PREVIOUS: Record<Step, Step | null> = { name: null, gender: 'name', race: 'gender', class: 'race', attrs: 'class', confirm: 'attrs' };

/**
 * Advances the creation by one answer. Pure apart from the name lookup, so that tests can drive it.
 * Mutates `c` and reports whether the flow continues, was cancelled or is complete.
 */
export async function creationInput(
  c: Creation,
  input: string,
  data: GameData,
  deps: { isNameTaken(name: string): Promise<boolean>; commandWords: string[] },
): Promise<CreationResult> {
  c.error = undefined;
  const text = input.trim();
  const word = normalize(text);

  if (word === 'voltar' || word === 'cancelar') {
    const prev = PREVIOUS[c.step];
    if (!prev) return { kind: 'cancel' };
    c.step = prev;
    return { kind: 'continue' };
  }

  switch (c.step) {
    case 'name': {
      const problem = nameProblem(text, deps.commandWords);
      if (problem) {
        c.error = problem;
        break;
      }
      const name = formatName(text);
      if (await deps.isNameTaken(name)) {
        c.error = `Já existe alguém chamado ${name}. Escolha outro nome.`;
        break;
      }
      c.name = name;
      c.step = 'gender';
      break;
    }
    case 'gender': {
      if (word === 'ele' || word === 'm' || word === 'masculino') c.gender = 'm';
      else if (word === 'ela' || word === 'f' || word === 'feminino') c.gender = 'f';
      else {
        c.error = 'Escolha Masculino ou Feminino.';
        break;
      }
      c.step = 'race';
      break;
    }
    case 'race': {
      const race = pick(data.races, text);
      if (!race) {
        c.error = 'Escolha uma das raças da lista.';
        break;
      }
      if (race !== c.race) c.alloc = { str: 0, int: 0, wis: 0, dex: 0, con: 0 };
      c.race = race;
      c.step = 'class';
      break;
    }
    case 'class': {
      const cls = pick(data.classes, text);
      if (!cls) {
        c.error = 'Escolha uma das classes da lista.';
        break;
      }
      c.cls = cls;
      c.step = 'attrs';
      break;
    }
    case 'attrs': {
      const { maxBeforeRace, minAttribute, baseAttribute } = data.tables.creation;
      if (word === 'recomendado') {
        c.alloc = suggest(c, data);
        break;
      }
      if (word === 'pronto') {
        if (pointsLeft(c, data) !== 0) c.error = 'Distribua todos os pontos antes de continuar.';
        else c.step = 'confirm';
        break;
      }
      const m = /^([+-])\s*([a-z]+)$/.exec(word);
      const attr = m ? ATTRS.find((a) => SHORT[a] === m[2] || normalize(ATTR_NAME[a]).startsWith(m[2]!)) : undefined;
      if (!m || !attr) {
        c.error = 'Toque nos botões, ou digite algo como +for, -int ou pronto.';
        break;
      }
      if (m[1] === '+') {
        if (pointsLeft(c, data) <= 0) c.error = 'Você não tem mais pontos. Tire de outro atributo primeiro.';
        else if (baseAttribute + c.alloc[attr] >= maxBeforeRace) c.error = `${ATTR_NAME[attr]} já está no máximo.`;
        else c.alloc[attr]++;
      } else if (baseAttribute + c.alloc[attr] <= minAttribute) c.error = `${ATTR_NAME[attr]} já está no mínimo.`;
      else c.alloc[attr]--;
      break;
    }
    case 'confirm': {
      if (word !== 'criar' && word !== 'sim') {
        c.error = 'Toque em Criar para confirmar, ou em Voltar para mudar algo.';
        break;
      }
      const t = data.tables.creation;
      return {
        kind: 'done',
        character: {
          name: c.name,
          race: c.race,
          cls: c.cls,
          data: {
            schemaVersion: 6,
            gender: c.gender,
            attrs: finalAttrs(c, data),
            hp: t.startHp,
            maxHp: t.startHp,
            mana: t.startMana,
            maxMana: t.startMana,
            move: t.startMove,
            maxMove: t.startMove,
            xp: 0,
            gold: t.startGold,
            bank: 0,
            align: 0,
            practices: t.startPractices,
            skills: starterSkills(data, c.cls, finalAttrs(c, data).int),
            roomId: t.startRoom,
            position: 'standing',
            aliases: {},
            prompt: null,
            visited: [],
            createdAt: new Date().toISOString(),
            playedSeconds: 0,
            inventory: starterKit(data.tables, c.cls),
            equipment: {},
            hunger: data.tables.needs.max,
            thirst: data.tables.needs.max,
            wimpy: 0,
            inn: 0,
            corpses: [],
            quests: {},
            kills: 0,
            deaths: 0,
            affects: [],
          },
        },
      };
    }
  }
  return { kind: 'continue' };
}
