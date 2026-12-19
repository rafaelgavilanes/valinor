import { describe, expect, it } from 'vitest';
import { buildCommands } from '../src/commands';
import { argWords, expandAlias, matchesKeywords, parseTarget, splitCommand } from '../src/commands/parser';
import { loadGameData } from '../src/data/loader';
import { DATA_DIR } from './helpers';

describe('splitCommand', () => {
  it('separates the command word from the rest and ignores accents and case', () => {
    expect(splitCommand('  DIZER   Olá, Mundo!  ')).toEqual({ word: 'dizer', rest: 'Olá, Mundo!' });
    expect(splitCommand('Saídas')).toEqual({ word: 'saidas', rest: '' });
    expect(splitCommand('   ')).toBeNull();
  });

  it('turns the one-character shortcuts into commands', () => {
    expect(splitCommand("'oi pessoal")).toEqual({ word: 'dizer', rest: 'oi pessoal' });
    expect(splitCommand('.alguém aí?')).toEqual({ word: 'conversa', rest: 'alguém aí?' });
    expect(splitCommand(':coça a cabeça')).toEqual({ word: 'emote', rest: 'coça a cabeça' });
  });
});

describe('arguments', () => {
  it('drops articles and prepositions', () => {
    expect(argWords('a Espada do corpo')).toEqual(['espada', 'corpo']);
    expect(argWords('a')).toEqual(['a']);
  });

  it('reads numbered and "all" targets', () => {
    expect(parseTarget('lobo')).toEqual({ index: 1, all: false, keyword: 'lobo' });
    expect(parseTarget('2.lobo')).toEqual({ index: 2, all: false, keyword: 'lobo' });
    expect(parseTarget('tudo')).toEqual({ index: 1, all: true, keyword: '' });
    expect(parseTarget('tudo.pele')).toEqual({ index: 1, all: true, keyword: 'pele' });
  });

  it('matches keywords by the beginning of each word', () => {
    expect(matchesKeywords(['lobo', 'cinzento'], ['lob'])).toBe(true);
    expect(matchesKeywords(['lobo', 'cinzento'], ['cin', 'lobo'])).toBe(true);
    expect(matchesKeywords(['Poção', 'vermelha'], ['pocao'])).toBe(true);
    expect(matchesKeywords(['lobo', 'cinzento'], ['javali'])).toBe(false);
    expect(matchesKeywords(['lobo'], [])).toBe(false);
  });
});

describe('aliases', () => {
  it('replace the first word once and keep what follows', () => {
    const aliases = { oi: 'dizer Olá!', s: 'sussurrar', laco: 'laco laco' };
    expect(expandAlias('oi', aliases)).toBe('dizer Olá!');
    expect(expandAlias('s Berta tudo bem?', aliases)).toBe('sussurrar Berta tudo bem?');
    expect(expandAlias('norte', aliases)).toBe('norte');
    expect(expandAlias('laco', aliases)).toBe('laco laco');
  });

  it('are not fooled by names of object properties', () => {
    expect(expandAlias('constructor x', {})).toBe('constructor x');
  });
});

describe('command table', () => {
  const commands = buildCommands();
  const name = (word: string, admin = false): string | undefined => commands.resolve(word, admin)?.name;

  it('gives the single letters to the directions', () => {
    expect(['n', 's', 'l', 'o', 'c', 'b'].map((w) => name(w))).toEqual(['norte', 'sul', 'leste', 'oeste', 'cima', 'baixo']);
  });

  it('resolves abbreviations in priority order', () => {
    expect(name('ol')).toBe('olhar');
    expect(name('sa')).toBe('saidas');
    expect(name('sai')).toBe('saidas');
    expect(name('sair')).toBe('sair');
    expect(name('q')).toBe('quem');
    expect(name('d')).toBe('dizer');
    expect(name('sus')).toBe('sussurrar');
    expect(name('aj')).toBe('ajuda');
  });

  it('accepts the Diku family words in English', () => {
    expect(name('look')).toBe('olhar');
    expect(name('who')).toBe('quem');
    expect(name('say')).toBe('dizer');
    expect(name('quit')).toBe('sair');
    expect(['north', 'south', 'east', 'west', 'up', 'down'].map((w) => name(w))).toEqual(['norte', 'sul', 'leste', 'oeste', 'cima', 'baixo']);
  });

  it('hides admin commands from players', () => {
    expect(name('convidar')).toBeUndefined();
    expect(name('conv')).toBe('conversa');
    expect(name('convidar', true)).toBe('convidar');
    expect(name('ir')).toBeUndefined();
  });

  it('returns nothing for unknown words', () => {
    expect(name('xyzzy')).toBeUndefined();
    expect(name('')).toBeUndefined();
  });

  it('has a help topic for every command, and no topic for a command that does not exist', () => {
    const { data } = loadGameData(DATA_DIR);
    const documented = new Map(data.help.flatMap((t) => t.commands.map((c) => [c, t] as const)));
    for (const def of commands.all()) {
      const topic = documented.get(def.name);
      expect(topic, `comando sem ajuda: ${def.name}`).toBeDefined();
      expect(topic!.admin, `tema de ${def.name} com permissão errada`).toBe(def.admin === true);
    }
    const names = new Set(commands.all().map((d) => d.name));
    for (const cmd of documented.keys()) expect(names.has(cmd), `ajuda de comando inexistente: ${cmd}`).toBe(true);
  });
});
