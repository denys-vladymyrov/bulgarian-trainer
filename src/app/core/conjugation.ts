import type { Verb } from './models';

export const PRONOUNS = ['аз', 'ти', 'той/тя', 'ние', 'вие', 'те'] as const;

const VOWEL = /[аеиоуъюяѝ]/i;
const MARK = '\u0301';

/** Stressed syllable of the form for PRONOUNS[person], if known. */
export function stressOf(v: Verb, person: number): number | undefined {
  return typeof v.st === 'number' ? v.st : v.st?.[person];
}

/** Puts an acute accent after the stressed vowel. Monosyllables stay unmarked, as in dictionaries. */
export function addStress(word: string, syllable: number | undefined): string {
  if (!syllable) return word;
  const vowels = [...word].flatMap((ch, i) => (VOWEL.test(ch) ? [i] : []));
  if (vowels.length < 2 || syllable > vowels.length) return word;
  const at = vowels[syllable - 1] + 1;
  return word.slice(0, at) + MARK + word.slice(at);
}

/** addStress() for a form already split into stem and ending (see splitEnding). */
export function stressParts(
  [stem, end]: [string, string],
  syllable: number | undefined,
): [string, string] {
  const full = addStress(stem + end, syllable);
  const at = full.indexOf(MARK);
  if (at < 0) return [stem, end];
  return at <= stem.length
    ? [full.slice(0, stem.length + 1), full.slice(stem.length + 1)]
    : [stem, full.slice(stem.length)];
}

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
