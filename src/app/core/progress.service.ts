import { Injectable, computed, inject, signal } from '@angular/core';
import { CardState, Settings, Verb, VerbStatus } from './models';
import { load, save } from './storage';
import { addDays, today } from './text';
import { VerbService } from './verb.service';

const KEY = 'bulgarian-trainer.progress';

/** Days until a verb in box N is reviewed again (index = box). */
export const INTERVALS = [0, 1, 3, 7, 14, 30, 60, 120];
export const MAX_BOX = INTERVALS.length - 1;
/** Box from which a verb counts as learned (interval ≥ 7 days). */
export const LEARNED_BOX = 3;

interface Daily {
  date: string;
  newCount: number;
  answered: number;
  correct: number;
}

export interface ProgressState {
  cards: Record<number, CardState>;
  settings: Settings;
  custom: number[];
  daily: Daily;
  streak: { last: string; count: number };
}

const EMPTY: ProgressState = {
  cards: {},
  settings: { newPerDay: 10, levels: [1] },
  custom: [],
  daily: { date: '', newCount: 0, answered: 0, correct: 0 },
  streak: { last: '', count: 0 },
};

export interface QueueItem {
  verb: Verb;
  isNew: boolean;
}

@Injectable({ providedIn: 'root' })
export class ProgressService {
  private readonly verbsSvc = inject(VerbService);
  readonly state = signal<ProgressState>(load(KEY, EMPTY));

  readonly settings = computed(() => this.state().settings);
  readonly custom = computed(() => new Set(this.state().custom));
  readonly daily = computed(() => {
    const d = this.state().daily;
    return d.date === today() ? d : { ...EMPTY.daily, date: today() };
  });
  readonly streak = computed(() => {
    const s = this.state().streak;
    return s.last === today() || s.last === addDays(today(), -1) ? s.count : 0;
  });

  /** Verbs from active levels that are due for review. */
  readonly due = computed(() => {
    const t = today();
    const levels = new Set(this.settings().levels);
    const cards = this.state().cards;
    return this.verbsSvc
      .verbs()
      .filter((v) => levels.has(v.level) && cards[v.id] && cards[v.id].due <= t)
      .sort((a, b) => cards[a.id].due.localeCompare(cards[b.id].due));
  });

  /** New verbs that can still be started today. */
  readonly newToday = computed(() => {
    const left = Math.max(0, this.settings().newPerDay - this.daily().newCount);
    const levels = new Set(this.settings().levels);
    const cards = this.state().cards;
    return this.verbsSvc
      .verbs()
      .filter((v) => levels.has(v.level) && !cards[v.id])
      .sort((a, b) => a.level - b.level || a.id - b.id)
      .slice(0, left);
  });

  readonly hard = computed(() => {
    const cards = this.state().cards;
    return this.verbsSvc
      .verbs()
      .filter((v) => cards[v.id]?.wrong && cards[v.id].box < LEARNED_BOX)
      .sort((a, b) => cards[b.id].wrong - cards[a.id].wrong);
  });

  status(id: number): VerbStatus {
    const c = this.state().cards[id];
    if (!c) return 'new';
    return c.box >= LEARNED_BOX ? 'learned' : 'learning';
  }

  card(id: number): CardState | undefined {
    return this.state().cards[id];
  }

  levelStats(level: number) {
    const verbs = this.verbsSvc.verbs().filter((v) => v.level === level);
    let learned = 0;
    let learning = 0;
    for (const v of verbs) {
      const s = this.status(v.id);
      if (s === 'learned') learned++;
      else if (s === 'learning') learning++;
    }
    return { total: verbs.length, learned, learning };
  }

  todayQueue(): QueueItem[] {
    return [
      ...this.due().map((verb) => ({ verb, isNew: false })),
      ...this.newToday().map((verb) => ({ verb, isNew: true })),
    ];
  }

  /** Record the result for a verb. ok = all steps passed without mistakes. */
  grade(id: number, ok: boolean, wasNew: boolean): void {
    this.update((s) => {
      const t = today();
      const prev = s.cards[id];
      const box = ok ? Math.min(MAX_BOX, (prev?.box ?? 0) + 1) : 1;
      s.cards = {
        ...s.cards,
        [id]: {
          box,
          due: addDays(t, INTERVALS[box]),
          seen: (prev?.seen ?? 0) + 1,
          wrong: (prev?.wrong ?? 0) + (ok ? 0 : 1),
        },
      };
      const d = s.daily.date === t ? { ...s.daily } : { ...EMPTY.daily, date: t };
      d.answered++;
      if (ok) d.correct++;
      if (wasNew && !prev) d.newCount++;
      s.daily = d;
      if (s.streak.last !== t) {
        const cont = s.streak.last === addDays(t, -1);
        s.streak = { last: t, count: cont ? s.streak.count + 1 : 1 };
      }
    });
  }

  setSettings(patch: Partial<Settings>): void {
    this.update((s) => (s.settings = { ...s.settings, ...patch }));
  }

  toggleLevel(level: number): void {
    const cur = this.settings().levels;
    const next = cur.includes(level) ? cur.filter((l) => l !== level) : [...cur, level].sort();
    if (next.length) this.setSettings({ levels: next });
  }

  toggleCustom(id: number): void {
    this.update((s) => {
      const set = new Set(s.custom);
      set.has(id) ? set.delete(id) : set.add(id);
      s.custom = [...set];
    });
  }

  setCustom(ids: number[]): void {
    this.update((s) => (s.custom = [...new Set(ids)]));
  }

  exportJson(): string {
    return JSON.stringify(this.state());
  }

  importJson(json: string): void {
    const parsed = JSON.parse(json) as Partial<ProgressState>;
    if (!parsed || typeof parsed !== 'object' || !parsed.cards) throw new Error('bad file');
    this.state.set({ ...EMPTY, ...parsed });
    save(KEY, this.state());
  }

  reset(): void {
    this.state.set({ ...EMPTY, settings: this.settings() });
    save(KEY, this.state());
  }

  private update(fn: (s: ProgressState) => void): void {
    const next = structuredClone(this.state());
    fn(next);
    this.state.set(next);
    save(KEY, next);
  }
}
