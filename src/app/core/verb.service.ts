import { Injectable, computed, signal } from '@angular/core';
import data from '../data/verbs.json';
import { Verb, VerbOverride } from './models';
import { load, save } from './storage';

const KEY = 'bulgarian-trainer.overrides';

/** Verb dictionary plus the user's own edits (stored in the browser). */
@Injectable({ providedIn: 'root' })
export class VerbService {
  private readonly base = data as Verb[];
  readonly overrides = signal<Record<number, VerbOverride>>(load(KEY, {}));

  readonly verbs = computed<Verb[]>(() => {
    const o = this.overrides();
    return this.base.map((v) => (o[v.id] ? { ...v, ...o[v.id] } : v));
  });

  readonly byId = computed(() => new Map(this.verbs().map((v) => [v.id, v])));

  get(id: number): Verb | undefined {
    return this.byId().get(id);
  }

  isEdited(id: number): boolean {
    return !!this.overrides()[id];
  }

  edit(id: number, patch: VerbOverride): void {
    const orig = this.base.find((v) => v.id === id);
    if (!orig) return;
    const clean: VerbOverride = {};
    for (const k of ['az', 'ti', 'ru', 'pf'] as const) {
      const val = patch[k]?.trim();
      if (val !== undefined && val !== (orig[k] ?? '')) clean[k] = val;
    }
    this.overrides.update((o) => {
      const next = { ...o };
      if (Object.keys(clean).length) next[id] = clean;
      else delete next[id];
      return next;
    });
    save(KEY, this.overrides());
  }

  resetEdit(id: number): void {
    this.overrides.update((o) => {
      const next = { ...o };
      delete next[id];
      return next;
    });
    save(KEY, this.overrides());
  }

  /** Full dictionary with edits applied; can replace src/app/data/verbs.json. */
  exportJson(): string {
    return JSON.stringify(this.verbs(), null, 1);
  }
}
