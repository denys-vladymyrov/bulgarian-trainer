import { Verb } from './models';

export const PRONOUNS = ['аз', 'ти', 'той/тя', 'ние', 'вие', 'те'] as const;

/** Forms for той, ние, вие, те where the rule below is wrong, by verb id. */
const IRREGULAR_PRESENT: Record<number, string[]> = {
  1: ['е', 'сме', 'сте', 'са'], // съм
  6: ['знае', 'знаем', 'знаете', 'знаят'], // знам
  23: ['яде', 'ядем', 'ядете', 'ядат'], // ям
};

/**
 * Present tense in the order of PRONOUNS, derived from the "аз" and "ти" forms:
 * той = ти without -ш; ние = той + м (III: + ме); вие = той + те; те = аз + т (III: той + т).
 * Returns only [аз, ти] when the "ти" form (e.g. after a user edit) doesn't end in -ш.
 */
export function conjugate(v: Verb): string[] {
  const irregular = IRREGULAR_PRESENT[v.id];
  if (irregular) return [v.az, v.ti, ...irregular];
  if (!v.ti.endsWith('ш')) return [v.az, v.ti];
  const s = v.ti.slice(0, -1);
  return v.group === '3'
    ? [v.az, v.ti, s, s + 'ме', s + 'те', s + 'т']
    : [v.az, v.ti, s, s + 'м', s + 'те', v.az + 'т'];
}
