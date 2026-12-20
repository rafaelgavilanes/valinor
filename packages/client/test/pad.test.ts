import { describe, expect, it } from 'vitest';
import { MAX_STEPS, padSteps, pathSteps } from '../src/pad';

describe('paths written the short way', () => {
  it('walks letter by letter, in Portuguese or in English', () => {
    expect(pathSteps('n n e d s')).toEqual(['norte', 'norte', 'leste', 'baixo', 'sul']);
    expect(pathSteps('N L O C B')).toEqual(['norte', 'leste', 'oeste', 'cima', 'baixo']);
    expect(pathSteps(' w  u ')).toEqual(['oeste', 'cima']);
  });

  it('repeats a step with a number in front', () => {
    expect(pathSteps('3n 2l b')).toEqual(['norte', 'norte', 'norte', 'leste', 'leste', 'baixo']);
    expect(pathSteps('2s')).toEqual(['sul', 'sul']);
    expect(pathSteps('99n')).toHaveLength(MAX_STEPS);
  });

  it('leaves everything else alone', () => {
    for (const text of ['n', 'norte', 'olhar', 'dizer n n', 'n x', '0n 2s', 'e agora', '']) expect(pathSteps(text)).toBeNull();
  });
});

describe('what a button sends', () => {
  it('sends one command, or several separated by semicolons', () => {
    expect(padSteps('olhar')).toEqual({ send: ['olhar'], fill: null });
    expect(padSteps('abrir porta; norte ;; fechar porta')).toEqual({ send: ['abrir porta', 'norte', 'fechar porta'], fill: null });
  });

  it('walks a path, alone or in the middle of a sequence', () => {
    expect(padSteps('n n l b s')).toEqual({ send: ['norte', 'norte', 'leste', 'baixo', 'sul'], fill: null });
    expect(padSteps('levantar; 2n l; beber fonte')).toEqual({ send: ['levantar', 'norte', 'norte', 'leste', 'beber fonte'], fill: null });
    expect(padSteps('n n ')).toEqual({ send: ['norte', 'norte'], fill: null });
  });

  it('leaves the last one in the field when the text ends in a space', () => {
    expect(padSteps('dizer ')).toEqual({ send: [], fill: 'dizer ' });
    expect(padSteps('levantar; dizer ')).toEqual({ send: ['levantar'], fill: 'dizer ' });
  });

  it('never sends more than the limit', () => {
    expect(padSteps(Array(40).fill('olhar').join(';')).send).toHaveLength(MAX_STEPS);
    expect(padSteps('9n 9s').send).toHaveLength(MAX_STEPS);
  });
});
