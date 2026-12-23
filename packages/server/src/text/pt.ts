import type { Direction } from '@aurinor/shared';

/** Lowercases and strips accents, so that "Praça" matches "praca". */
export function normalize(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

/** Grammatical gender of a character. */
export type Gender = 'm' | 'f';

/** Picks the masculine or the feminine form: `g(gender, 'sentado', 'sentada')`. */
export function g(gender: Gender | undefined, masculine: string, feminine: string): string {
  return gender === 'f' ? feminine : masculine;
}

/** Name of a race or class in the character's gender: "Elfa", "Guerreira". */
export function kindName(def: { name: string; nameF: string } | undefined, gender: Gender | undefined, fallback = ''): string {
  return def ? g(gender, def.name, def.nameF) : fallback;
}

export function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Removes control and invisible formatting characters and caps the length. Player text is always plain text. */
export function cleanText(s: string, max: number): string {
  return s
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202f\u2060-\u206f\ufeff]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

/** "a, b e c" */
export function joinList(items: string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} e ${items[items.length - 1]}`;
}

interface DirText {
  name: string;
  /** "para o norte", "para cima" */
  toward: string;
  /** "do norte", "de cima" */
  from: string;
}

export const DIR_TEXT: Record<Direction, DirText> = {
  north: { name: 'norte', toward: 'para o norte', from: 'do norte' },
  south: { name: 'sul', toward: 'para o sul', from: 'do sul' },
  east: { name: 'leste', toward: 'para o leste', from: 'do leste' },
  west: { name: 'oeste', toward: 'para o oeste', from: 'do oeste' },
  up: { name: 'cima', toward: 'para cima', from: 'de cima' },
  down: { name: 'baixo', toward: 'para baixo', from: 'de baixo' },
};

export const OPPOSITE: Record<Direction, Direction> = {
  north: 'south',
  south: 'north',
  east: 'west',
  west: 'east',
  up: 'down',
  down: 'up',
};

const CONTRACT: Record<string, Record<string, string>> = {
  de: { o: 'do', a: 'da', os: 'dos', as: 'das', um: 'de um', uma: 'de uma' },
  em: { o: 'no', a: 'na', os: 'nos', as: 'nas', um: 'em um', uma: 'em uma' },
};

function contract(prep: 'de' | 'em', name: string): string {
  const [first = '', ...rest] = name.split(' ');
  const joined = rest.length ? CONTRACT[prep]![first] : undefined;
  return joined ? `${joined} ${rest.join(' ')}` : `${prep} ${name}`;
}

/** "de" joined to a name that may open with an article: "do corpo", "da mochila", "de uma tocha", "de Ana". */
export function de(name: string): string {
  return contract('de', name);
}

/** "em" joined the same way: "no corpo", "na mochila", "em Ana". */
export function em(name: string): string {
  return contract('em', name);
}

/** "no Templo da Fonte", "na Cabana do Lenhador": the name of a place where somebody is. */
export function inPlace(name: string): string {
  return `${/a$/i.test(name.split(' ')[0]!) ? 'na' : 'no'} ${name}`;
}
