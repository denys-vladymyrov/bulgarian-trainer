import { Verb } from './models';

/** Alternative correct "аз" forms. */
const ALT_AZ: Record<string, string[]> = {
  знам: ['зная'],
  вземам: ['взимам'],
};

/** Normalizes an answer: lowercase, no extra spaces, no pronoun. */
export function normalize(s: string): string {
  return s
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[\u0300\u0301]/g, '')
    .replace(/[.,!?]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(аз|ти)\s+/, '');
}

export function isCorrect(expected: string, answer: string, person: 'az' | 'ti'): boolean {
  const a = normalize(answer);
  if (!a) return false;
  if (a === normalize(expected)) return true;
  return person === 'az' && (ALT_AZ[expected] ?? []).includes(a);
}

/**
 * Splits a form into the stem shared with "аз" and the ending, for highlighting.
 * The stem is "аз" minus its ending: -а/-я (мог|а), or -ам/-ям in group 3 (казв|ам).
 */
export function splitEnding(v: Verb, form: string): [string, string] {
  const max = v.az.length - (v.group === '3' ? 2 : 1);
  let i = 0;
  while (i < form.length && i < max && form[i] === v.az[i]) i++;
  return [form.slice(0, i), form.slice(i)];
}

export function today(): string {
  return dateKey(new Date());
}

export function dateKey(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function addDays(key: string, days: number): string {
  const [y, m, d] = key.split('-').map(Number);
  return dateKey(new Date(y, m - 1, d + days));
}

export function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
