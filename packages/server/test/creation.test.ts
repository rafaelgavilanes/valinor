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
    for (const bad of ['Ab', 'Nomecompridodemais', 'Jo4o', 'Ana Maria', '<b>x</b>', 'Admin', 'Ela', 'Aaab', 'Кириллица']) {
      expect(nameProblem(bad, []), bad).not.toBeNull();
    }
    expect(nameProblem('Norte', ['norte'])).not.toBeNull();
  });
});

describe('creation flow', () => {
  it('walks from name to a finished character', async () => {
    const c = startCreation();
    const result = await answer(c, 'thalia', 'ela', 'ana', 'guerreira', 'recomendado', 'pronto', 'criar');
    expect(result.kind).toBe('done');
    if (result.kind !== 'done') return;
    expect(result.character).toMatchObject({ name: 'Thalia', race: 'dwarf', cls: 'warrior' });
    // Base 10 + suggested (str 4, con 3, dex 2, wis 1) + dwarf (str +1, con +2, dex -1, int -1).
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

  it('gives humans two extra points', async () => {
    const c = startCreation();
    await answer(c, 'Brena', 'ela', 'humana', 'mago', 'recomendado');
    const attrs = finalAttrs(c, data);
    expect(Object.values(attrs).reduce((a, b) => a + b, 0)).toBe(50 + 12);
    expect(attrs.int).toBe(17);
  });

  it('enforces the point budget and the attribute limits', async () => {
    const c = startCreation();
    await answer(c, 'Brena', 'ele', 'halfling', 'ladino');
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

  it('offers every race and class, and takes a two-word name with or without the hyphen', async () => {
    for (const [race, cls, title] of [
      ['meio-elfo', 'ladino', 'Brena, Meio-Elfo Ladino'],
      ['meio elfo', 'ranger', 'Brena, Meio-Elfo Ranger'],
      ['anao', 'druida', 'Brena, Anão Druida'],
      ['halfling', 'clerigo', 'Brena, Halfling Clérigo'],
    ] as const) {
      const c = startCreation();
      await answer(c, 'Brena', 'ele', race, cls, 'recomendado', 'pronto');
      expect(creationMenu(c, data).title).toBe(title);
      const done = await answer(c, 'criar');
      expect(done.kind).toBe('done');
      if (done.kind === 'done') expect(done.character.data.inventory.some((i) => i.key.startsWith('school:training-'))).toBe(true);
    }
  });

  it('offers the five races and six classes of a new character, and none of the retired ones', async () => {
    const c = startCreation();
    await answer(c, 'Brena', 'ele');
    expect(creationMenu(c, data).options.map((o) => o.label)).toEqual(['Humano', 'Anão', 'Elfo', 'Halfling', 'Meio-Elfo', 'Voltar']);
    // A retired race is not taken even when typed by name.
    await answer(c, 'gnomo');
    expect(c).toMatchObject({ step: 'race', error: 'Escolha uma das raças da lista.' });
    await answer(c, 'humano');
    expect(creationMenu(c, data).options.map((o) => o.label)).toEqual(['Guerreiro', 'Mago', 'Clérigo', 'Ladino', 'Ranger', 'Druida', 'Voltar']);
    await answer(c, 'paladino');
    expect(c).toMatchObject({ step: 'class', error: 'Escolha uma das classes da lista.' });
    // Whoever already is of a retired race or class keeps everything it had.
    expect(data.races.gnome).toMatchObject({ retired: true, name: 'Gnomo' });
    expect(data.classes.barbarian).toMatchObject({ retired: true, name: 'Bárbaro' });
  });

  it('uses the feminine names for a character addressed as "ela"', async () => {
    const c = startCreation();
    await answer(c, 'Brena', 'ela');
    expect(creationMenu(c, data).options.map((o) => o.label)).toEqual(['Humana', 'Anã', 'Elfa', 'Halfling', 'Meia-Elfa', 'Voltar']);
    await answer(c, 'elfa', 'maga', 'recomendado', 'pronto');
    expect(creationMenu(c, data).title).toBe('Brena, Elfa Maga');
    const done = await answer(c, 'criar');
    expect(done.kind === 'done' && done.character.data.gender).toBe('f');
  });

  it('refuses an answer that is neither ele nor ela', async () => {
    const c = startCreation();
    await answer(c, 'Brena', 'talvez');
    expect(c.step).toBe('gender');
    expect(c.error).toBe('Escolha Masculino ou Feminino.');
  });

  it('goes back one step at a time and cancels from the first', async () => {
    const c = startCreation();
    await answer(c, 'Brena', 'ela', 'elfo');
    expect(c.step).toBe('class');
    await answer(c, 'voltar');
    expect(c.step).toBe('race');
    await answer(c, 'voltar');
    expect(c.step).toBe('gender');
    await answer(c, 'voltar');
    expect((await answer(c, 'voltar')).kind).toBe('cancel');
  });
});
