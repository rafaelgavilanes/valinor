import { isPlayer, type Being } from '../world/being';

/**
 * How a blow is told, from the lightest graze to the end of the scale: one word for each step of `blowWord`.
 * What cuts or pierces, what bruises, and the teeth and claws of creatures each have their own.
 */
export const BLOWS = {
  blade: ['erra', 'roça', 'risca', 'arranha', 'belisca', 'espeta', 'corta', 'fere', 'lanha', 'talha', 'fura', 'rasga', 'corta fundo', 'perfura', 'retalha', 'trespassa', 'lacera', 'DILACERA', 'MUTILA', 'ESTRIPA', 'DESTROÇA', 'ESQUARTEJA', 'MASSACRA', 'ANIQUILA'],
  blunt: ['erra', 'roça', 'cutuca', 'empurra', 'cotovela', 'acerta de leve', 'acerta', 'soca', 'golpeia', 'machuca', 'sacode', 'castiga', 'surra', 'espanca', 'amassa', 'arrebenta', 'quebra', 'ESMAGA', 'TRITURA', 'DEMOLE', 'DESTROÇA', 'PULVERIZA', 'MASSACRA', 'ANIQUILA'],
  creature: ['erra', 'roça', 'arranha', 'belisca', 'cutuca', 'acerta de leve', 'acerta', 'fere', 'machuca', 'morde', 'castiga', 'rasga', 'maltrata', 'fere fundo', 'arrebenta', 'estraçalha', 'lacera', 'DILACERA', 'MUTILA', 'DEMOLE', 'DESTROÇA', 'DEVASTA', 'MASSACRA', 'ANIQUILA'],
} as const;

/** From this word on, the blow is said with an exclamation mark. */
export const LOUD = 16;

/** The word for a blow of `a`, by the weapon in the hand that gave it. Bare hands bruise, like a club does. */
export function blowVerb(a: Being, step: number, weapon?: 'slash' | 'pierce' | 'blunt'): string {
  return BLOWS[!isPlayer(a) ? 'creature' : weapon && weapon !== 'blunt' ? 'blade' : 'blunt'][step]!;
}
