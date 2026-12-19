import { describe, expect, it } from 'vitest';
import { creationInput, creationMenu, finalAttrs, nameProblem, startCreation } from '../src/account/creation';
import { loadGameData } from '../src/data/loader';
import { DATA_DIR } from './helpers';

const { data } = loadGameData(DATA_DIR);
const deps = { isNameTaken: async (n: string) => n === 'Ocupado', commandWords: ['norte', 'olhar'] };

async function answer(c: ReturnType<typeof startCreation>, ...inputs: string[]) {
  let result;
  for (const input of inputs) result = await creationInput(c, input, data, deps);
  return result!;
}

describe('character names', () => {
  it('accepts letters, including accented ones', () => {
    expect(nameProblem('Thalia', [])).toBeNull();
    expect(nameProblem('Áurea', [])).toBeNull();
  });

  it('refuses digits, spaces, symbols, wrong sizes and reserved words', () => {
    for (const bad of ['Ab', 'Nomecompridodemais', 'Jo4o', 'Ana Maria', '<b>x</b>', 'Admin', 'Grukk', 'Aaab', 'Кириллица']) {
      expect(nameProblem(bad, []), bad).not.toBeNull();
    }
    expect(nameProblem('Norte', ['norte'])).not.toBeNull();
  });
});

describe('creation flow', () => {
  it('walks from name to a finished character', async () => {
    const c = startCreation();
    const result = await answer(c, 'thalia', 'kardun', 'guerreiro', 'recomendado', 'pronto', 'criar');
    expect(result.kind).toBe('done');
    if (result.kind !== 'done') return;
    expect(result.character).toMatchObject({ name: 'Thalia', race: 'kardun', cls: 'warrior' });
    // Base 10 + suggested (str 4, con 3, dex 2, wis 1) + Kardun (str +1, con +2, dex -1, int -1).
    expect(result.character.data.attrs).toEqual({ str: 15, int: 9, wis: 11, dex: 11, con: 15 });
    expect(result.character.data.roomId).toBe(data.tables.creation.startRoom);
  });

  it('refuses a taken name and stays on the name step', async () => {
    const c = startCreation();
    await answer(c, 'ocupado');
    expect(c.step).toBe('name');
    expect(c.error).toContain('Ocupado');
    expect(creationMenu(c, data).error).toContain('Ocupado');
  });

  it('gives the Valdar two extra points', async () => {
    const c = startCreation();
    await answer(c, 'Brena', 'valdar', 'mago', 'recomendado');
    const attrs = finalAttrs(c, data);
    expect(Object.values(attrs).reduce((a, b) => a + b, 0)).toBe(50 + 12);
    expect(attrs.int).toBe(17);
  });

  it('enforces the point budget and the attribute limits', async () => {
    const c = startCreation();
    await answer(c, 'Brena', 'sirel', 'ladrao');
    expect(c.step).toBe('attrs');
    await answer(c, 'pronto');
    expect(c.step).toBe('attrs');
    for (let i = 0; i < 9; i++) await answer(c, '+des');
    expect(c.alloc.dex).toBe(7); // 17 is the ceiling before the race modifier
    await answer(c, '+for', '+for', '+for', '+for');
    expect(c.alloc.str).toBe(3); // only 10 points in total
    expect(c.error).toBeDefined();
    await answer(c, '-int', '-int', '-int');
    expect(c.alloc.int).toBe(-2); // 8 is the floor
    await answer(c, '+con', '+con', 'pronto');
    expect(c.step).toBe('confirm');
  });

  it('goes back one step at a time and cancels from the first', async () => {
    const c = startCreation();
    await answer(c, 'Brena', 'nevari');
    expect(c.step).toBe('class');
    await answer(c, 'voltar');
    expect(c.step).toBe('race');
    await answer(c, 'voltar');
    expect((await answer(c, 'voltar')).kind).toBe('cancel');
  });
});
