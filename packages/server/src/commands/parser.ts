import { normalize } from '../text/pt';

/** One-character shortcuts that stand for a whole command. */
const PREFIXES: Record<string, string> = {
  '!': 'repetir',
  "'": 'dizer',
  '"': 'dizer',
  '.': 'conversa',
  ';': 'gconversa',
  ':': 'emote',
};

/** Words ignored between a command and its target: "pegar a espada do corpo". */
const STOPWORDS = new Set(['o', 'a', 'os', 'as', 'um', 'uma', 'uns', 'umas', 'de', 'do', 'da', 'dos', 'das', 'no', 'na', 'nos', 'nas', 'em', 'com', 'para', 'pra', 'ao', 'aos']);

export interface Parsed {
  /** Command word, lowercased and without accents. */
  word: string;
  /** Everything after the command word, exactly as typed. */
  rest: string;
}

export function splitCommand(input: string): Parsed | null {
  const text = input.trim();
  if (!text) return null;
  const prefix = PREFIXES[text[0]!];
  if (prefix) return { word: prefix, rest: text.slice(1).trim() };
  const space = text.search(/\s/);
  if (space < 0) return { word: normalize(text), rest: '' };
  return { word: normalize(text.slice(0, space)), rest: text.slice(space + 1).trim() };
}

/** Normalized argument words, without articles and prepositions. */
export function argWords(rest: string): string[] {
  const words = normalize(rest).split(/\s+/).filter(Boolean);
  const kept = words.filter((w) => !STOPWORDS.has(w));
  // "olhar a" keeps its only word: better a wrong guess than an empty target.
  return kept.length ? kept : words;
}

export interface Target {
  /** Which match to pick, starting at 1: "2.lobo" is the second wolf. */
  index: number;
  /** True for "tudo" and "tudo.pele". */
  all: boolean;
  /** Empty when the target is a bare "tudo". */
  keyword: string;
}

export function parseTarget(word: string): Target {
  const w = normalize(word);
  if (w === 'tudo' || w === 'todos') return { index: 1, all: true, keyword: '' };
  const dot = w.indexOf('.');
  if (dot > 0) {
    const head = w.slice(0, dot);
    const keyword = w.slice(dot + 1);
    if (head === 'tudo' || head === 'todos') return { index: 1, all: true, keyword };
    if (/^\d+$/.test(head)) return { index: Math.max(1, Number(head)), all: false, keyword };
  }
  return { index: 1, all: false, keyword: w };
}

/** True when every query word is the beginning of one of the keywords. */
export function matchesKeywords(keywords: string[], query: string[]): boolean {
  const keys = keywords.map(normalize);
  return query.length > 0 && query.every((q) => keys.some((k) => k.startsWith(q)));
}

/** Replaces the first word by the player's alias, once. Aliases do not expand inside aliases. */
export function expandAlias(input: string, aliases: Record<string, string>): string {
  const parsed = splitCommand(input);
  if (!parsed) return input;
  const expansion = Object.hasOwn(aliases, parsed.word) ? aliases[parsed.word] : undefined;
  if (!expansion) return input;
  return parsed.rest ? `${expansion} ${parsed.rest}` : expansion;
}
