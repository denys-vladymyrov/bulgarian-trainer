/** A single verb from the dictionary (src/app/data/verbs.json). */
export interface Verb {
  id: number;
  /** 1st person singular (dictionary form): спя */
  az: string;
  /** 2nd person singular: спиш */
  ti: string;
  /** Russian translation */
  ru: string;
  /** Perfective pair, if any: заспя */
  pf?: string;
  /** Level: 1 = most frequent, 3 = rare */
  level: 1 | 2 | 3;
  /** Conjugation: '1' (-еш), '2' (-иш), '3' (-аш/-яш), 'irr' = irregular */
  group: '1' | '2' | '3' | 'irr';
  /**
   * Stressed syllable, counted from the start of the word: ка́звам = 1, чета́ = 2.
   * The same for all six present-tense forms; an array (one per person) only where it moves (ям).
   * Missing when no dictionary confirmed it, and dropped when the user edits "аз" or "ти".
   */
  st?: number | number[];
}

/** Progress for one verb (Leitner-system spaced repetition). */
export interface CardState {
  /** Box 1..7. The higher the box, the less often the verb is shown. */
  box: number;
  /** Next review date, YYYY-MM-DD */
  due: string;
  /** Number of times answered */
  seen: number;
  /** Number of mistakes */
  wrong: number;
}

export interface Settings {
  newPerDay: number;
  levels: number[];
  /** Type the forms on the keyboard instead of picking from options */
  typing?: boolean;
}

export interface VerbOverride {
  az?: string;
  ti?: string;
  ru?: string;
  pf?: string;
}

export type VerbStatus = 'new' | 'learning' | 'learned';

export const GROUP_NAMES: Record<Verb['group'], string> = {
  '1': 'I спряжение (ти -еш)',
  '2': 'II спряжение (ти -иш)',
  '3': 'III спряжение (ти -аш / -яш)',
  irr: 'неправильный',
};

export const LEVEL_NAMES: Record<number, string> = {
  1: 'Уровень 1 — базовые',
  2: 'Уровень 2 — бытовые',
  3: 'Уровень 3 — продвинутые',
};
